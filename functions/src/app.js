const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { json, urlencoded } = require('express');
const { verifyFirebaseToken } = require('./middleware/auth');
const { requestLogger, rateLimiter } = require('./middleware/security');
const { errorHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/authRoutes');
const customerRoutes = require('./routes/customerRoutes');
const providerRoutes = require('./routes/providerRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const chatbotRoutes = require('./routes/chatbotRoutes');
const trackingRoutes = require('./routes/trackingRoutes');

const app = express();

app.use(helmet());
app.use(cors({ origin: true }));
app.use(json({ limit: '1mb' }));
app.use(urlencoded({ extended: false }));
app.use(requestLogger);
app.use(rateLimiter);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'fixnow-backend' });
});

app.use('/v1/auth', verifyFirebaseToken, authRoutes);
app.use('/v1/customers', verifyFirebaseToken, customerRoutes);
app.use('/v1/providers', verifyFirebaseToken, providerRoutes);
app.use('/v1/admin', verifyFirebaseToken, adminRoutes);
app.use('/v1/payments', verifyFirebaseToken, paymentRoutes);
app.use('/v1/chatbot', verifyFirebaseToken, chatbotRoutes);
app.use('/v1/tracking', verifyFirebaseToken, trackingRoutes);

app.use(errorHandler);

module.exports = app;
