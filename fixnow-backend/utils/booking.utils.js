const { db, storage } = require('../config/firebase');
const { sendPushNotification } = require('../services/notification.service');
const { getDistanceMatrix } = require('../services/location.service');
const { findNearbyProviders } = require('../services/matching.service');

const generateBookingId = () => {
  const timestamp = Date.now();
  return `FN${timestamp}`;
};

const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

const calculateEstimatedPrice = (serviceType) => {
  const basePrices = {
    electrician: 300,
    plumber: 350,
    carpenter: 400,
    ac_technician: 450,
    painter: 280,
    pest_control: 250
  };
  return basePrices[serviceType] || 300;
};

const calculateDistance = async (origin, destination) => {
  try {
    const result = await getDistanceMatrix({ origin, destination });
    if (result?.rows?.[0]?.elements?.[0]?.distance?.value) {
      return result.rows[0].elements[0].distance.value / 1000;
    }
    return 0;
  } catch (error) {
    console.error('Distance calculation error:', error);
    return 0;
  }
};

const findMatchedProviders = async (serviceType, location, radius = 10) => {
  try {
    const allProviders = await findNearbyProviders(serviceType);
    const matched = [];

    for (const provider of allProviders) {
      if (provider.location) {
        const distance = calculateDistance(
          `${location.lat},${location.lng}`,
          `${provider.location._latitude},${provider.location._longitude}`
        );
        if (distance <= radius) {
          matched.push({
            id: provider.id,
            ...provider,
            distance
          });
        }
      }
    }

    return matched.sort((a, b) => a.distance - b.distance);
  } catch (error) {
    console.error('Provider matching error:', error);
    return [];
  }
};

const notifyProviders = async (providers, bookingId, bookingData) => {
  const notifications = [];
  for (const provider of providers) {
    try {
      if (provider.fcmToken) {
        await sendPushNotification({
          token: provider.fcmToken,
          title: 'New Service Request',
          body: `${bookingData.serviceType} booking near you`,
          data: {
            bookingId,
            serviceType: bookingData.serviceType,
            amount: bookingData.estimatedPrice.toString()
          }
        });
        notifications.push({ providerId: provider.id, status: 'sent' });
      }
    } catch (error) {
      console.error(`Notification failed for provider ${provider.id}:`, error);
      notifications.push({ providerId: provider.id, status: 'failed' });
    }
  }
  return notifications;
};

const notifyUser = async (userId, title, body, data = {}) => {
  try {
    const userDoc = await db.collection('users').doc(userId).get();
    if (userDoc.exists && userDoc.data().fcmToken) {
      await sendPushNotification({
        token: userDoc.data().fcmToken,
        title,
        body,
        data
      });
    }
  } catch (error) {
    console.error(`Notification failed for user ${userId}:`, error);
  }
};

const logStatusChange = async (bookingId, newStatus, userId, metadata = {}) => {
  try {
    await db.collection('bookings').doc(bookingId).collection('statusLog').add({
      previousStatus: (await db.collection('bookings').doc(bookingId).get()).data().status,
      newStatus,
      changedBy: userId,
      changedAt: new Date(),
      metadata
    });
  } catch (error) {
    console.error('Status log error:', error);
  }
};

const uploadImage = async (fileName, base64Data) => {
  try {
    const bucket = storage.bucket();
    const file = bucket.file(`bookings/${fileName}`);
    const buffer = Buffer.from(base64Data, 'base64');

    await file.save(buffer, {
      metadata: {
        contentType: 'image/jpeg'
      }
    });

    const url = `https://storage.googleapis.com/${bucket.name}/bookings/${fileName}`;
    return url;
  } catch (error) {
    console.error('Image upload error:', error);
    throw new Error('Failed to upload image');
  }
};

module.exports = {
  generateBookingId,
  generateOTP,
  calculateEstimatedPrice,
  findMatchedProviders,
  notifyProviders,
  notifyUser,
  logStatusChange,
  uploadImage
};
