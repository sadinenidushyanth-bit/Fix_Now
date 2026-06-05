const express = require('express');
const { body, validationResult } = require('express-validator');
const { admin } = require('../middleware/auth');

const router = express.Router();

router.get('/profile', async (req, res, next) => {
  try {
    const snapshot = await admin.firestore().collection('customers').doc(req.user.uid).get();
    if (!snapshot.exists) return res.status(404).json({ error: 'Customer profile not found' });
    res.json(snapshot.data());
  } catch (error) {
    next(error);
  }
});

router.post(
  '/book-service',
  [
    body('providerId').isString().notEmpty(),
    body('serviceType').isString().notEmpty(),
    body('address').isString().notEmpty(),
    body('scheduledAt').isISO8601()
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const bookingRef = admin.firestore().collection('bookings').doc();
      const booking = {
        id: bookingRef.id,
        customerId: req.user.uid,
        providerId: req.body.providerId,
        serviceType: req.body.serviceType,
        address: req.body.address,
        scheduledAt: new Date(req.body.scheduledAt),
        status: 'requested',
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      };

      await bookingRef.set(booking);
      res.status(201).json({ booking });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
