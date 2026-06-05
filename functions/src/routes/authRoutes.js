const express = require('express');
const { body, validationResult } = require('express-validator');
const { admin } = require('../middleware/auth');

const router = express.Router();

router.post(
  '/register-provider',
  [
    body('serviceType').isString().notEmpty(),
    body('displayName').isString().notEmpty(),
    body('phoneNumber').isString().notEmpty()
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const uid = req.user.uid;
      const { serviceType, displayName, phoneNumber } = req.body;
      const customClaims = { role: 'provider', serviceType };

      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      await admin.auth().setCustomUserClaims(uid, customClaims);
      await admin.firestore().collection('serviceProviders').doc(uid).set({
        uid,
        serviceType,
        displayName,
        phoneNumber,
        status: 'pending',
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });

      res.status(201).json({ message: 'Provider profile created' });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
