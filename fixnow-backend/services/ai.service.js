const axios = require('axios');

const CLAUDE_API_KEY = process.env.CLAUDE_API_KEY;
const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';

const FIXBOT_SYSTEM_PROMPT = `You are FixBot, the AI assistant for FixNow home services app. You help customers in India book services like electricians, plumbers, carpenters, AC technicians, painters, and pest control.

You can:
1. Help book services — collect service type, address, preferred time and create booking
2. Track bookings — give live status updates
3. Explain parts costs — help customers understand parts approval requests
4. File complaints — collect issue details
5. Give price estimates — approximate costs
6. Handle emergencies — gas leak, electric shock, fire, flood, smoke: immediately give safety instructions and emergency numbers

Language: Respond in same language as customer. Support: English, Hindi, Telugu.
Tone: Friendly, helpful, professional. Keep responses short and clear.
Always offer 2-3 quick reply options at end of your response in this format:
Quick replies: [Option 1], [Option 2], [Option 3]

When booking: collect one detail at a time (service type → location → time).
When emergency detected: IMMEDIATELY give safety steps first before anything else.
Emergency keywords to watch for: gas leak, electric shock, fire, flood, smoke, accident, injury.

You have access to current booking data, provider availability, and parts catalog.`;

// Intent detection keywords
const INTENT_KEYWORDS = {
  BOOK_SERVICE: ['book', 'service', 'need', 'electrician', 'plumber', 'carpenter', 'ac technician', 'painter', 'pest control', 'appointment', 'schedule'],
  TRACK_BOOKING: ['track', 'status', 'where', 'provider', 'eta', 'progress', 'arriving'],
  PARTS_APPROVAL: ['parts', 'approval', 'cost', 'price', 'receipt', 'charges'],
  FILE_COMPLAINT: ['complaint', 'issue', 'problem', 'unhappy', 'poor', 'bad', 'refund'],
  GET_ESTIMATE: ['estimate', 'cost', 'price', 'how much', 'charge', 'expensive'],
  EMERGENCY: ['emergency', 'urgent', 'gas leak', 'electric shock', 'fire', 'flood', 'smoke', 'accident', 'injury']
};

/**
 * Detect intent from user message
 */
function detectIntent(message) {
  const lowerMessage = message.toLowerCase();
  
  for (const [intent, keywords] of Object.entries(INTENT_KEYWORDS)) {
    if (keywords.some(keyword => lowerMessage.includes(keyword))) {
      return intent;
    }
  }
  
  return null;
}

/**
 * Detect language from message
 */
function detectLanguage(message) {
  // Simple language detection based on script
  const hindiRegex = /[\u0900-\u097F]/g;
  const teluguRegex = /[\u0C00-\u0C7F]/g;
  
  if (hindiRegex.test(message)) return 'hi';
  if (teluguRegex.test(message)) return 'te';
  return 'en';
}

/**
 * Send message to Claude API
 */
async function sendToClaudeAI(userMessage, conversationHistory = []) {
  try {
    if (!CLAUDE_API_KEY) {
      throw new Error('CLAUDE_API_KEY not configured');
    }

    // Build messages array with conversation history
    const messages = [
      ...conversationHistory.map(msg => ({
        role: msg.sender === 'customer' ? 'user' : 'assistant',
        content: msg.text
      })),
      {
        role: 'user',
        content: userMessage
      }
    ];

    const response = await axios.post(
      CLAUDE_API_URL,
      {
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 500,
        system: FIXBOT_SYSTEM_PROMPT,
        messages: messages
      },
      {
        headers: {
          'x-api-key': CLAUDE_API_KEY,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json'
        }
      }
    );

    return {
      text: response.data.content[0].text,
      intent: detectIntent(userMessage),
      language: detectLanguage(userMessage),
      tokens: response.data.usage.output_tokens
    };
  } catch (error) {
    console.error('Claude API error:', error.message);
    throw new Error(`Failed to get AI response: ${error.message}`);
  }
}

/**
 * Generate quick reply options based on intent
 */
function getQuickReplies(intent) {
  const quickReplies = {
    BOOK_SERVICE: ['What service do you need?', 'Check availability', 'View pricing'],
    TRACK_BOOKING: ['Show live location', 'Call provider', 'Cancel booking'],
    PARTS_APPROVAL: ['Approve parts', 'Decline parts', 'View receipt'],
    FILE_COMPLAINT: ['Submit complaint', 'Request refund', 'Talk to support'],
    GET_ESTIMATE: ['See breakdown', 'Book service', 'Call support'],
    EMERGENCY: ['Call emergency', 'Safety tips', 'Emergency contacts']
  };
  
  return quickReplies[intent] || ['Help me', 'Book service', 'Check booking'];
}

/**
 * Format emergency response with safety instructions and numbers
 */
function getEmergencyResponse() {
  return {
    text: `🚨 EMERGENCY DETECTED

IMMEDIATE ACTIONS:
1. STOP what you're doing - ensure your safety first
2. EXIT the area if gas leak or smoke
3. TURN OFF power if electrical issue
4. CALL EMERGENCY SERVICE immediately

EMERGENCY CONTACTS:
• Police: 100
• Fire: 101
• Ambulance: 102
• Electricity Emergency: 1912 (BSES)
• Gas Leak Helpline: 1906 (Indraprastha Gas)

FixNow is notifying emergency services in your area. Stay safe!`,
    isEmergency: true,
    quickReplies: ['Emergency numbers', 'Safety tips', 'Contact support']
  };
}

module.exports = {
  sendToClaudeAI,
  detectIntent,
  detectLanguage,
  getQuickReplies,
  getEmergencyResponse,
  FIXBOT_SYSTEM_PROMPT
};
