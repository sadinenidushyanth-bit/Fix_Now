const razorpay = require('../config/razorpay');
const { db } = require('../config/firebase');

const createOrder = async (req, res, next) => {
  try {
    const options = {
      amount: req.body.amount,
      currency: req.body.currency.toUpperCase(),
      receipt: `receipt_${Date.now()}`,
      payment_capture: 1
    };
    const order = await razorpay.orders.create(options);
    res.status(201).json(order);
  } catch (error) {
    next(error);
  }
};

const verifyPayment = async (req, res, next) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
    const generatedSignature = require('crypto')
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    if (generatedSignature !== razorpaySignature) {
      return res.status(400).json({ error: 'Invalid payment signature' });
    }

    await db.collection('transactions').add({
      bookingId: req.body.bookingId || null,
      userId: req.user.uid,
      amount: req.body.amount || 0,
      currency: req.body.currency || 'INR',
      paymentId: razorpayPaymentId,
      status: 'paid',
      createdAt: new Date()
    });

    res.json({ message: 'Payment verified successfully' });
  } catch (error) {
    next(error);
  }
};

module.exports = { createOrder, verifyPayment };
