const express = require('express');
const { body, validationResult } = require('express-validator');
const { admin } = require('../middleware/auth');

const router = express.Router();

router.post(
  '/location-update',
  [body('bookingId').isString().notEmpty(), body('latitude').isFloat(), body('longitude').isFloat()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const { bookingId, latitude, longitude } = req.body;
      await admin.firestore().collection('tracking').doc(bookingId).set(
        {
          bookingId,
          providerId: req.user.uid,
          location: new admin.firestore.GeoPoint(latitude, longitude),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      res.json({ message: 'Location updated' });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
