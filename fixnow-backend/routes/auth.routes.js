const express = require('express');
const { body } = require('express-validator');
const { validate } = require('../middleware/validator');
const { authenticateToken } = require('../middleware/auth');
const authController = require('../controllers/auth.controller');

const router = express.Router();

router.post(
  '/login',
  validate([
    body('phone').isString().notEmpty(),
    body('otp').isString().notEmpty()
  ]),
  authController.login
);

router.post(
  '/register',
  validate([
    body('name').isString().notEmpty(),
    body('email').isEmail(),
    body('phone').isString().notEmpty()
  ]),
  authController.register
);

router.get('/profile', authenticateToken, authController.profile);

module.exports = router;
