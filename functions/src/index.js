const functions = require('firebase-functions');
const app = require('./app');

exports.api = functions.runWith({
  memory: '1GB',
  timeoutSeconds: 120
}).https.onRequest(app);

exports.socketIo = functions.runWith({
  memory: '1GB',
  timeoutSeconds: 120
}).https.onRequest(app);
