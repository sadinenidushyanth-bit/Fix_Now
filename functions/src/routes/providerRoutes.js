const express = require('express');
const { body, validationResult } = require('express-validator');
const { admin } = require('../middleware/auth');

const router = express.Router();

router.get('/profile', async (req, res, next) => {
  try {
    const snapshot = await admin.firestore().collection('serviceProviders').doc(req.user.uid).get();
    if (!snapshot.exists) return res.status(404).json({ error: 'Provider not found' });
    res.json(snapshot.data());
  } catch (error) {
    next(error);
  }
});

router.post(
  '/update-status',
  [body('status').isIn(['available', 'busy', 'offline'])],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      await admin.firestore().collection('serviceProviders').doc(req.user.uid).update({
        status: req.body.status,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      res.json({ message: 'Status updated' });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
