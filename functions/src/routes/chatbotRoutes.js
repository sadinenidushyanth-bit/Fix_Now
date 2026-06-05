const express = require('express');
const { body, validationResult } = require('express-validator');
const { askClaude } = require('../services/claudeService');

const router = express.Router();

router.post(
  '/ask',
  [body('message').isString().notEmpty()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const response = await askClaude(req.body.message, {
        userId: req.user.uid,
        role: req.user.role
      });
      res.json(response);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
