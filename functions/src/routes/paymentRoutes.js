const express = require('express');
const { body, validationResult } = require('express-validator');
const Razorpay = require('razorpay');
const { razorpay } = require('../config');

const router = express.Router();
const razorpayClient = new Razorpay({
  key_id: razorpay.keyId,
  key_secret: razorpay.keySecret
});

router.post(
  '/create-order',
  [body('amount').isInt({ min: 100 }), body('currency').isString().isLength({ min: 3, max: 3 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const options = {
        amount: req.body.amount,
        currency: req.body.currency.toUpperCase(),
        receipt: `receipt_${Date.now()}`,
        payment_capture: 1
      };
      const order = await razorpayClient.orders.create(options);
      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
