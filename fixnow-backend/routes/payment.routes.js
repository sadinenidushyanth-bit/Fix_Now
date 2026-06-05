const express = require('express');
const { body } = require('express-validator');
const { validate } = require('../middleware/validator');
const paymentController = require('../controllers/payment.controller');

const router = express.Router();

router.post(
  '/create-order',
  validate([
    body('amount').isInt({ min: 100 }),
    body('currency').isString().isLength({ min: 3, max: 3 })
  ]),
  paymentController.createOrder
);

router.post('/verify', validate([body('razorpayPaymentId').isString().notEmpty(), body('razorpayOrderId').isString().notEmpty(), body('razorpaySignature').isString().notEmpty()]), paymentController.verifyPayment);

module.exports = router;
