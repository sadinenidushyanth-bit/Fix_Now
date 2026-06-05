const admin = require('firebase-admin');
const { db } = require('../config/firebase');

const scheduledTimers = new Map();

const normalizeData = (data = {}) => {
  const normalized = {};
  Object.entries(data).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    normalized[key] = typeof value === 'string' ? value : JSON.stringify(value);
  });
  return normalized;
};

const buildMessagePayload = ({ token, topic, title, body, data = {}, priority = 'high', badgeCount, clickAction, screen }) => {
  const message = {
    notification: { title, body },
    data: normalizeData({ ...data, screen, click_action: clickAction }),
    android: {
      priority: priority.toUpperCase(),
      notification: {
        channelId: 'high_importance',
        clickAction: clickAction || 'FLUTTER_NOTIFICATION_CLICK',
        defaultSound: true
      }
    },
    apns: {
      headers: {
        'apns-priority': priority === 'high' ? '10' : '5',
        'apns-push-type': 'alert'
      },
      payload: {
        aps: {
          alert: { title, body },
          badge: Number.isInteger(badgeCount) ? badgeCount : undefined,
          sound: 'default',
          category: clickAction || 'GENERAL'
        }
      }
    }
  };

  if (topic) {
    message.topic = topic;
  } else if (token) {
    message.token = token;
  }

  return message;
};

const storeNotification = async ({ userId, title, body, data = {}, topic, tokenUsed, badgeCount, clickAction, priority = 'high', permissionStatus = 'unknown', scheduledAt, sentAt = new Date(), delivered = false, response = null }) => {
  try {
    const docRef = await db.collection('notifications').add({
      user_id: userId,
      title,
      body,
      data,
      topic: topic || null,
      token_used: tokenUsed || null,
      click_action: clickAction || null,
      badge_count: badgeCount || null,
      priority,
      permission_status: permissionStatus,
      scheduled_at: scheduledAt || null,
      sent_at: sentAt,
      delivered,
      delivered_at: delivered ? new Date() : null,
      read: false,
      opened_at: null,
      created_at: new Date(),
      updated_at: new Date(),
      response
    });
    return docRef.id;
  } catch (error) {
    console.error('storeNotification error:', error);
    throw new Error('Failed to persist notification');
  }
};

const getUnreadBadgeCount = async (userId) => {
  try {
    if (!userId) throw new Error('Missing userId for badge count lookup');
    const snapshot = await db.collection('notifications').where('user_id', '==', userId).where('read', '==', false).get();
    return snapshot.size;
  } catch (error) {
    console.error('getUnreadBadgeCount error:', error);
    throw new Error('Unable to retrieve unread badge count');
  }
};

const getFcmToken = async (userId) => {
  try {
    if (!userId) throw new Error('Missing userId for token lookup');

    const userDoc = await db.collection('users').doc(userId).get();
    if (userDoc.exists && userDoc.data().fcm_token) return userDoc.data().fcm_token;

    const providerDoc = await db.collection('providers').doc(userId).get();
    if (providerDoc.exists && providerDoc.data().fcm_token) return providerDoc.data().fcm_token;

    return null;
  } catch (error) {
    console.error('getFcmToken error:', error);
    throw new Error('Unable to retrieve FCM token');
  }
};

const markNotificationRead = async (notificationId, userId) => {
  try {
    if (!notificationId || !userId) throw new Error('Missing notificationId or userId');

    const notificationRef = db.collection('notifications').doc(notificationId);
    const notification = await notificationRef.get();
    if (!notification.exists || notification.data().user_id !== userId) {
      const err = new Error('Notification not found or access denied');
      err.statusCode = 403;
      throw err;
    }

    await notificationRef.update({
      read: true,
      opened_at: new Date(),
      updated_at: new Date()
    });
  } catch (error) {
    console.error('markNotificationRead error:', error);
    throw error;
  }
};

const sendFCMNotification = async ({ userId, token, topic, title, body, data = {}, priority = 'high', clickAction, screen, badgeCount, permissionStatus = 'granted' }) => {
  if (!token && !topic) {
    await storeNotification({
      userId,
      title,
      body,
      data,
      topic,
      tokenUsed: null,
      badgeCount,
      clickAction,
      priority,
      permissionStatus: 'missing_token',
      delivered: false,
      response: { error: 'No token or topic for notification' }
    });
    return null;
  }

  const message = buildMessagePayload({ token, topic, title, body, data, priority, badgeCount, clickAction, screen });
  let response = null;
  let delivered = false;

  try {
    response = await admin.messaging().send(message);
    delivered = true;
  } catch (error) {
    console.error('sendFCMNotification error:', error);
    response = { error: error.message };
  }

  try {
    await storeNotification({
      userId,
      title,
      body,
      data,
      topic,
      tokenUsed: token || null,
      badgeCount,
      clickAction,
      priority,
      permissionStatus,
      delivered,
      response
    });
  } catch (storeError) {
    console.error('sendFCMNotification store error:', storeError);
  }

  return response;
};

const sendTopicNotification = async ({ topic, title, body, data = {}, priority = 'high', clickAction, screen, badgeCount }) => {
  try {
    if (!topic) throw new Error('Missing topic for broadcast notification');
    const message = buildMessagePayload({ topic, title, body, data, priority, clickAction, screen, badgeCount });
    const response = await admin.messaging().send(message);
    return response;
  } catch (error) {
    console.error('sendTopicNotification error:', error);
    throw new Error('Failed to send topic notification');
  }
};

const scheduleNotification = async ({ userId, token, topic, title, body, data = {}, priority = 'high', clickAction, screen, scheduleAt }) => {
  try {
    if (!userId || !title || !body) throw new Error('Missing required notification parameters');

    const scheduledAt = scheduleAt instanceof Date ? scheduleAt : new Date(scheduleAt);
    if (Number.isNaN(scheduledAt.getTime())) throw new Error('Invalid scheduleAt date');

    const badgeCount = await getUnreadBadgeCount(userId);

    const scheduleRef = await db.collection('scheduled_notifications').add({
      user_id: userId,
      token: token || null,
      topic: topic || null,
      title,
      body,
      data,
      priority,
      click_action: clickAction || null,
      screen: screen || null,
      badge_count: badgeCount,
      schedule_at: scheduledAt,
      status: 'scheduled',
      created_at: new Date(),
      updated_at: new Date()
    });

    const delay = scheduledAt.getTime() - Date.now();
    if (delay > 0 && delay < 7 * 24 * 60 * 60 * 1000) {
      const timer = setTimeout(async () => {
        try {
          await processScheduledNotification(scheduleRef.id);
        } finally {
          scheduledTimers.delete(scheduleRef.id);
        }
      }, delay);
      scheduledTimers.set(scheduleRef.id, timer);
    }

    return scheduleRef.id;
  } catch (error) {
    console.error('scheduleNotification error:', error);
    throw error;
  }
};

const processScheduledNotification = async (scheduleId) => {
  try {
    if (!scheduleId) throw new Error('Missing scheduleId');

    const scheduleRef = db.collection('scheduled_notifications').doc(scheduleId);
    const scheduleDoc = await scheduleRef.get();
    if (!scheduleDoc.exists) return null;

    const payload = scheduleDoc.data();
    if (payload.status !== 'scheduled') return null;

    const badgeCount = await getUnreadBadgeCount(payload.user_id);
    const response = await sendFCMNotification({
      userId: payload.user_id,
      token: payload.token,
      topic: payload.topic,
      title: payload.title,
      body: payload.body,
      data: payload.data,
      priority: payload.priority,
      clickAction: payload.click_action,
      screen: payload.screen,
      badgeCount
    });

    await scheduleRef.update({
      status: 'sent',
      sent_at: new Date(),
      response,
      updated_at: new Date()
    });
    return response;
  } catch (error) {
    console.error('processScheduledNotification error:', error);
    throw error;
  }
};

const startScheduledNotificationWorker = async () => {
  try {
    const snapshot = await db.collection('scheduled_notifications').where('status', '==', 'scheduled').get();
    snapshot.docs.forEach((doc) => {
      const payload = doc.data();
      const scheduledAt = payload.schedule_at.toDate ? payload.schedule_at.toDate() : new Date(payload.schedule_at);
      const delay = scheduledAt.getTime() - Date.now();
      if (delay > 0 && delay < 7 * 24 * 60 * 60 * 1000) {
        if (!scheduledTimers.has(doc.id)) {
          const timer = setTimeout(async () => {
            try {
              await processScheduledNotification(doc.id);
            } finally {
              scheduledTimers.delete(doc.id);
            }
          }, delay);
          scheduledTimers.set(doc.id, timer);
        }
      }
    });
  } catch (error) {
    console.error('startScheduledNotificationWorker error:', error);
    throw new Error('Failed to initialize scheduled notification worker');
  }
};

const sendBookingConfirmation = async (customerId, bookingData) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = bookingData.customer_fcm_token || await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: 'Booking Confirmed! 🎉',
      body: `Your ${bookingData.service_type} booking is confirmed.\nID: ${bookingData.booking_id}`,
      data: { bookingId: bookingData.booking_id, type: 'booking_confirmation' },
      clickAction: 'BOOKING_DETAILS',
      screen: 'booking_details',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendBookingConfirmation error:', error);
    throw error;
  }
};

const sendProviderAccepted = async (customerId, providerData) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = providerData.customer_fcm_token || await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: 'Provider on the way! 🚗',
      body: `${providerData.provider_name} accepted your request.\nETA: ${providerData.eta} minutes`,
      data: { providerId: providerData.provider_id, bookingId: providerData.booking_id, type: 'provider_accepted' },
      clickAction: 'TRACK_PROVIDER',
      screen: 'booking_tracking',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendProviderAccepted error:', error);
    throw error;
  }
};

const sendProviderArrived = async (customerId) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: 'Provider has arrived! 🔔',
      body: 'Your technician is at your location',
      data: { type: 'provider_arrived' },
      clickAction: 'BOOKING_DETAILS',
      screen: 'booking_details',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendProviderArrived error:', error);
    throw error;
  }
};

const sendPartsApprovalNeeded = async (customerId, partsData) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = partsData.customer_fcm_token || await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: '⚠️ Action Required!',
      body: `Parts needed: ${partsData.part_name} — ₹${partsData.amount}\nTap to approve or decline`,
      data: { bookingId: partsData.booking_id, partId: partsData.part_id, type: 'parts_approval' },
      clickAction: 'PARTS_APPROVAL',
      screen: 'parts_approval',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendPartsApprovalNeeded error:', error);
    throw error;
  }
};

const sendPartsApproved = async (providerId, approved) => {
  try {
    const badgeCount = await getUnreadBadgeCount(providerId) + 1;
    const token = await getFcmToken(providerId);
    return await sendFCMNotification({
      userId: providerId,
      token,
      title: approved ? 'Parts Approved ✅' : 'Parts Declined ❌',
      body: approved ? 'Customer approved. Buy the parts!' : 'Continue without replacement',
      data: { type: approved ? 'parts_approved' : 'parts_declined' },
      clickAction: 'PROVIDER_ORDERS',
      screen: 'provider_orders',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendPartsApproved error:', error);
    throw error;
  }
};

const sendJobCompleted = async (customerId, amount) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: 'Service Completed ✅',
      body: `Total: ₹${amount}. Rate your experience!`,
      data: { amount: amount.toString(), type: 'job_completed' },
      clickAction: 'RATE_SERVICE',
      screen: 'rating',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendJobCompleted error:', error);
    throw error;
  }
};

const sendPaymentReceived = async (providerId, amount) => {
  try {
    const badgeCount = await getUnreadBadgeCount(providerId) + 1;
    const token = await getFcmToken(providerId);
    return await sendFCMNotification({
      userId: providerId,
      token,
      title: 'Payment Received 💰',
      body: `₹${amount} credited to your wallet`,
      data: { amount: amount.toString(), type: 'payment_received' },
      clickAction: 'WALLET',
      screen: 'wallet',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendPaymentReceived error:', error);
    throw error;
  }
};

const sendNewJobRequest = async (providerId, bookingData) => {
  try {
    const badgeCount = await getUnreadBadgeCount(providerId) + 1;
    const token = bookingData.provider_fcm_token || await getFcmToken(providerId);
    return await sendFCMNotification({
      userId: providerId,
      token,
      title: 'New Job Request! 🔧',
      body: `${bookingData.service_type} near ${bookingData.area} — ₹${bookingData.amount}`,
      data: { bookingId: bookingData.booking_id, type: 'new_job_request' },
      clickAction: 'JOB_REQUESTS',
      screen: 'job_requests',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendNewJobRequest error:', error);
    throw error;
  }
};

const sendRefundProcessed = async (customerId, amount) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: 'Refund Processed 💸',
      body: `₹${amount} will credit in 3-5 days`,
      data: { amount: amount.toString(), type: 'refund_processed' },
      clickAction: 'REFUNDS',
      screen: 'refunds',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendRefundProcessed error:', error);
    throw error;
  }
};

const sendOffer = async (customerId, offerData) => {
  try {
    const badgeCount = await getUnreadBadgeCount(customerId) + 1;
    const token = offerData.customer_fcm_token || await getFcmToken(customerId);
    return await sendFCMNotification({
      userId: customerId,
      token,
      title: 'Special Offer! 🎁',
      body: `${offerData.offer_text}`,
      data: { offerId: offerData.offer_id, type: 'special_offer' },
      clickAction: 'OFFERS',
      screen: 'offers',
      badgeCount,
      priority: 'high'
    });
  } catch (error) {
    console.error('sendOffer error:', error);
    throw error;
  }
};

module.exports = {
  sendPushNotification: sendFCMNotification,
  sendFCMNotification,
  sendTopicNotification,
  scheduleNotification,
  processScheduledNotification,
  startScheduledNotificationWorker,
  markNotificationRead,
  getUnreadBadgeCount,
  sendBookingConfirmation,
  sendProviderAccepted,
  sendProviderArrived,
  sendPartsApprovalNeeded,
  sendPartsApproved,
  sendJobCompleted,
  sendPaymentReceived,
  sendNewJobRequest,
  sendRefundProcessed,
  sendOffer
};