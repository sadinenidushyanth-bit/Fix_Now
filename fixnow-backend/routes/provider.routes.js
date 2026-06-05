const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validator');
const providerController = require('../controllers/provider.controller');

const router = express.Router();

router.get('/', providerController.listProviders);
router.get('/:providerId', validate([param('providerId').isString().notEmpty()]), providerController.getProvider);
router.patch('/:providerId/status', validate([param('providerId').isString().notEmpty(), body('status').isIn(['available', 'busy', 'offline'])]), providerController.updateStatus);

module.exports = router;
