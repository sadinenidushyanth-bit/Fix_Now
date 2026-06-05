const axios = require('axios');
const { fcm } = require('../config');

const sendPushNotification = async ({ token, title, body, data = {} }) => {
  if (!token) throw new Error('FCM token is required');

  const payload = {
    to: token,
    notification: { title, body },
    data
  };

  await axios.post('https://fcm.googleapis.com/fcm/send', payload, {
    headers: {
      Authorization: `key=${fcm.serverKey}`,
      'Content-Type': 'application/json'
    },
    timeout: 10000
  });
};

module.exports = { sendPushNotification };
