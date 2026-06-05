const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validator');
const bookingController = require('../controllers/booking.controller');

const router = express.Router();

router.post(
  '/create',
  validate([
    body('serviceType').isString().notEmpty(),
    body('address').isString().notEmpty(),
    body('lat').isFloat(),
    body('lng').isFloat(),
    body('scheduledTime').isISO8601(),
    body('description').isString().optional()
  ]),
  bookingController.createBooking
);

router.post(
  '/accept',
  validate([
    body('bookingId').isString().notEmpty(),
    body('providerId').isString().notEmpty()
  ]),
  bookingController.acceptBooking
);

router.post(
  '/arrive',
  validate([
    body('bookingId').isString().notEmpty(),
    body('providerId').isString().notEmpty()
  ]),
  bookingController.arriveAtLocation
);

router.post(
  '/parts-request',
  validate([
    body('bookingId').isString().notEmpty(),
    body('parts').isArray(),
    body('parts.*.part_name').isString().notEmpty(),
    body('parts.*.quantity').isInt({ min: 1 }),
    body('parts.*.price').isFloat({ gt: 0 }),
    body('parts.*.shop_name').isString().optional()
  ]),
  bookingController.requestParts
);

router.post(
  '/parts-approve',
  validate([
    body('bookingId').isString().notEmpty(),
    body('partsRequestId').isString().notEmpty(),
    body('approved').isBoolean()
  ]),
  bookingController.approveParts
);

router.post(
  '/upload-receipt',
  validate([
    body('bookingId').isString().notEmpty(),
    body('receiptImage').isString().notEmpty()
  ]),
  bookingController.uploadReceipt
);

router.post(
  '/complete',
  validate([
    body('bookingId').isString().notEmpty(),
    body('completionOtp').isString().length(6),
    body('workDescription').isString().optional(),
    body('beforeImage').isString().optional(),
    body('afterImage').isString().optional()
  ]),
  bookingController.completeBooking
);

router.post(
  '/cancel',
  validate([
    body('bookingId').isString().notEmpty(),
    body('reason').isString().notEmpty(),
    body('cancelledBy').isString().notEmpty()
  ]),
  bookingController.cancelBooking
);

router.get(
  '/:bookingId',
  validate([param('bookingId').isString().notEmpty()]),
  bookingController.getBookingDetails
);

router.get(
  '/customer/:customerId',
  validate([
    param('customerId').isString().notEmpty(),
    query('status').isString().optional(),
    query('page').isInt({ min: 1 }).optional(),
    query('limit').isInt({ min: 1, max: 100 }).optional()
  ]),
  bookingController.getCustomerBookings
);

router.get(
  '/provider/:providerId',
  validate([
    param('providerId').isString().notEmpty(),
    query('page').isInt({ min: 1 }).optional(),
    query('limit').isInt({ min: 1, max: 100 }).optional()
  ]),
  bookingController.getProviderJobs
);

module.exports = router;
