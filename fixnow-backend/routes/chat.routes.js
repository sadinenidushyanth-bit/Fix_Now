const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validator');
const { authenticateToken } = require('../middleware/auth');
const chatController = require('../controllers/chat.controller');

const router = express.Router();

// All chat routes require authentication
router.use(authenticateToken);

// POST /api/chat/message - Send message to FixBot
router.post(
  '/message',
  validate([
    body('message').isString().trim().notEmpty().withMessage('Message is required'),
    body('session_id').optional().isString()
  ]),
  chatController.sendMessage
);

// POST /api/chat/new-session - Create new chat session
router.post(
  '/new-session',
  chatController.createSession
);

// GET /api/chat/history/:session_id - Get chat history
router.get(
  '/history/:session_id',
  validate([
    param('session_id').isString().notEmpty().withMessage('Session ID is required')
  ]),
  chatController.getHistory
);

module.exports = router;

