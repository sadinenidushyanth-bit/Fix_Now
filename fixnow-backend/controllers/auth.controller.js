const { admin, db } = require('../config/firebase');

const login = async (req, res, next) => {
  try {
    const { phone, otp } = req.body;
    // OTP validation should be handled by Firebase Auth on the client.
    const token = `fake-jwt-token-${phone}`;
    return res.json({ token, message: 'OTP login simulated. Replace with Firebase Auth flow.' });
  } catch (error) {
    next(error);
  }
};

const register = async (req, res, next) => {
  try {
    const { name, email, phone } = req.body;
    const user = {
      name,
      email,
      phone,
      role: 'customer',
      createdAt: new Date()
    };
    const doc = await db.collection('users').add(user);
    return res.status(201).json({ id: doc.id, user });
  } catch (error) {
    next(error);
  }
};

const profile = async (req, res, next) => {
  try {
    const snapshot = await db.collection('users').doc(req.user.uid).get();
    if (!snapshot.exists) return res.status(404).json({ error: 'User not found' });
    return res.json(snapshot.data());
  } catch (error) {
    next(error);
  }
};

module.exports = { login, register, profile };
