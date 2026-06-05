const express = require('express');
const { admin } = require('../middleware/auth');

const router = express.Router();

const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin role required' });
  }
  next();
};

router.use(requireAdmin);

router.get('/dashboard-stats', async (req, res, next) => {
  try {
    const customers = await admin.firestore().collection('customers').get();
    const providers = await admin.firestore().collection('serviceProviders').get();
    const bookings = await admin.firestore().collection('bookings').get();

    res.json({
      customers: customers.size,
      providers: providers.size,
      bookings: bookings.size
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
