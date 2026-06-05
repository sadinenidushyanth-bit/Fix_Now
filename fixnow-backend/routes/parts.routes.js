const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validator');
const partsController = require('../controllers/parts.controller');

const router = express.Router();

router.get(
  '/catalog',
  validate([query('category').isString().optional()]),
  partsController.getCatalog
);

router.post(
  '/catalog',
  validate([
    body('name').isString().notEmpty(),
    body('category').isString().notEmpty(),
    body('min_price').isFloat({ gt: 0 }),
    body('max_price').isFloat({ gt: 0 }),
    body('unit').isString().notEmpty(),
    body('description').isString().optional()
  ]),
  partsController.addToCatalog
);

router.post(
  '/request',
  validate([
    body('bookingId').isString().notEmpty(),
    body('providerId').isString().notEmpty(),
    body('parts').isArray({ min: 1 }),
    body('parts.*.part_name').isString().notEmpty(),
    body('parts.*.quantity').isInt({ min: 1 }),
    body('parts.*.price').isFloat({ gt: 0 }),
    body('parts.*.shop_name').isString().optional(),
    body('parts.*.notes').isString().optional()
  ]),
  partsController.requestParts
);

router.post(
  '/approve',
  validate([
    body('partsRequestId').isString().notEmpty(),
    body('customerId').isString().notEmpty(),
    body('approved').isBoolean()
  ]),
  partsController.approveParts
);

router.post(
  '/upload-receipt',
  validate([
    body('partsRequestId').isString().notEmpty(),
    body('receiptImage').isString().notEmpty()
  ]),
  partsController.uploadReceipt
);

router.get(
  '/history/:customerId',
  validate([
    param('customerId').isString().notEmpty(),
    query('startDate').isISO8601().optional(),
    query('endDate').isISO8601().optional()
  ]),
  partsController.getCustomerHistory
);

router.get(
  '/admin/flagged',
  partsController.getFlaggedRequests
);

module.exports = router;
