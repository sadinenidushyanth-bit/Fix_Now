const { db } = require('../config/firebase');
const {
  sendToClaudeAI,
  detectIntent,
  detectLanguage,
  getQuickReplies,
  getEmergencyResponse
} = require('../services/ai.service');
const { sendFCMNotification } = require('../services/notification.service');

const RATE_LIMIT_PER_DAY = 100;

/**
 * Check daily rate limit for user
 */
async function checkRateLimit(customerId) {
  const today = new Date().toISOString().split('T')[0];
  const rateLimitRef = db.collection('chat_rate_limits').doc(`${customerId}_${today}`);
  const doc = await rateLimitRef.get();

  if (doc.exists && doc.data().count >= RATE_LIMIT_PER_DAY) {
    throw new Error('Daily message limit reached (100 messages/day)');
  }

  // Increment counter
  await rateLimitRef.set(
    { count: (doc.data()?.count || 0) + 1, date: today },
    { merge: true }
  );
}

/**
 * POST /api/chat/message
 * Send message to FixBot and get AI response
 */
const sendMessage = async (req, res, next) => {
  try {
    const { message, session_id } = req.body;
    const customerId = req.user.uid;

    // Check rate limit
    await checkRateLimit(customerId);

    let sessionId = session_id;

    // Create session if not provided
    if (!sessionId) {
      const sessionRef = await db.collection('chat_sessions').add({
        customer_id: customerId,
        created_at: new Date(),
        updated_at: new Date(),
        language: detectLanguage(message),
        message_count: 0
      });
      sessionId = sessionRef.id;
    }

    // Load chat history
    const historySnapshot = await db
      .collection('chat_sessions')
      .doc(sessionId)
      .collection('messages')
      .orderBy('timestamp', 'asc')
      .limit(10)
      .get();

    const conversationHistory = historySnapshot.docs.map(doc => ({
      sender: doc.data().sender,
      text: doc.data().text,
      timestamp: doc.data().timestamp
    }));

    // Detect intent and language
    const intent = detectIntent(message);
    const language = detectLanguage(message);

    // Check for emergency
    const emergencyKeywords = ['gas leak', 'electric shock', 'fire', 'flood', 'smoke', 'accident', 'injury', 'emergency', 'urgent'];
    const isEmergency = emergencyKeywords.some(keyword => message.toLowerCase().includes(keyword));

    let aiResponse;

    if (isEmergency) {
      // Emergency response with safety instructions
      aiResponse = getEmergencyResponse();
      
      // Notify admins of emergency
      await db.collection('emergencies').add({
        customer_id: customerId,
        message: message,
        location: req.user.location || 'Unknown',
        timestamp: new Date(),
        status: 'reported'
      });

      // Send emergency notification to admins
      const adminsSnapshot = await db.collection('users').where('role', '==', 'admin').get();
      for (const adminDoc of adminsSnapshot.docs) {
        if (adminDoc.data().fcm_token) {
          await sendFCMNotification({
            token: adminDoc.data().fcm_token,
            title: '🚨 EMERGENCY ALERT',
            body: `Emergency reported by ${req.user.name}`,
            data: {
              type: 'emergency',
              customer_id: customerId
            }
          });
        }
      }
    } else {
      // Regular AI response from Claude
      const response = await sendToClaudeAI(message, conversationHistory);
      aiResponse = {
        text: response.text,
        intent: response.intent,
        language: response.language,
        quickReplies: getQuickReplies(response.intent)
      };
    }

    // Save customer message
    await db
      .collection('chat_sessions')
      .doc(sessionId)
      .collection('messages')
      .add({
        sender: 'customer',
        text: message,
        timestamp: new Date(),
        intent: intent,
        language: language
      });

    // Save bot response
    await db
      .collection('chat_sessions')
      .doc(sessionId)
      .collection('messages')
      .add({
        sender: 'fixbot',
        text: aiResponse.text,
        timestamp: new Date(),
        intent: aiResponse.intent,
        language: aiResponse.language || language,
        isEmergency: aiResponse.isEmergency || false
      });

    // Update session
    await db.collection('chat_sessions').doc(sessionId).update({
      updated_at: new Date(),
      message_count: (conversationHistory.length / 2 || 0) + 1,
      last_intent: intent,
      language: language
    });

    // Send FCM notification to customer if urgent
    if (intent === 'PARTS_APPROVAL' || isEmergency) {
      if (req.user.fcm_token) {
        await sendFCMNotification({
          token: req.user.fcm_token,
          title: 'FixBot Message',
          body: aiResponse.text.substring(0, 100),
          data: {
            type: 'chat_message',
            session_id: sessionId,
            intent: intent
          }
        });
      }
    }

    res.status(201).json({
      session_id: sessionId,
      response: {
        text: aiResponse.text,
        intent: aiResponse.intent || intent,
        language: aiResponse.language || language,
        quick_replies: aiResponse.quickReplies || [],
        is_emergency: aiResponse.isEmergency || false
      },
      timestamp: new Date()
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/chat/new-session
 * Create new chat session
 */
const createSession = async (req, res, next) => {
  try {
    const customerId = req.user.uid;

    const sessionRef = await db.collection('chat_sessions').add({
      customer_id: customerId,
      created_at: new Date(),
      updated_at: new Date(),
      message_count: 0,
      language: 'en'
    });

    res.status(201).json({
      session_id: sessionRef.id,
      created_at: new Date(),
      message: 'Chat session created. Start by typing your question or need.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/chat/history/:session_id
 * Get complete chat history for a session
 */
const getHistory = async (req, res, next) => {
  try {
    const { session_id } = req.params;
    const customerId = req.user.uid;

    // Verify session belongs to customer
    const sessionDoc = await db.collection('chat_sessions').doc(session_id).get();
    if (!sessionDoc.exists || sessionDoc.data().customer_id !== customerId) {
      return res.status(403).json({ error: 'Access denied to this chat session' });
    }

    // Get all messages
    const messagesSnapshot = await db
      .collection('chat_sessions')
      .doc(session_id)
      .collection('messages')
      .orderBy('timestamp', 'asc')
      .get();

    const messages = messagesSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      timestamp: doc.data().timestamp.toDate()
    }));

    // Get session metadata
    const session = sessionDoc.data();

    res.json({
      session_id: session_id,
      customer_id: customerId,
      created_at: session.created_at.toDate(),
      updated_at: session.updated_at.toDate(),
      language: session.language,
      message_count: session.message_count,
      messages: messages
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  sendMessage,
  createSession,
  getHistory
};
