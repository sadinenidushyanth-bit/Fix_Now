const express = require('express');
const { query, body, param } = require('express-validator');
const { validate } = require('../middleware/validator');
const { authenticateToken } = require('../middleware/auth');
const adminController = require('../controllers/admin.controller');

const router = express.Router();

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

router.use(authenticateToken);
router.use(requireAdmin);

router.get('/dashboard', adminController.getDashboard);

router.get('/customers', validate([query('search').optional().isString(), query('sort_by').optional().isIn(['date', 'bookings', 'name']), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getCustomers);

router.get('/providers', validate([query('filter').optional().isIn(['verified', 'unverified', 'suspended', 'all']), query('service_type').optional().isString(), query('sort_by').optional().isIn(['rating', 'jobs', 'date', 'earnings']), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getProviders);
router.post('/providers/:provider_id/verify', validate([param('provider_id').isString(), body('notes').optional().isString()]), adminController.verifyProvider);
router.post('/providers/:provider_id/suspend', validate([param('provider_id').isString(), body('reason').isString().notEmpty()]), adminController.suspendProvider);
router.post('/providers/:provider_id/activate', validate([param('provider_id').isString()]), adminController.activateProvider);

router.get('/bookings', validate([query('status').optional().isIn(['pending', 'accepted', 'arrived', 'completed', 'cancelled']), query('service_type').optional().isString(), query('date_from').optional().isISO8601(), query('date_to').optional().isISO8601(), query('search').optional().isString(), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getBookings);
router.get('/bookings/:booking_id', validate([param('booking_id').isString()]), adminController.getBookingDetails);
router.post('/bookings/:booking_id/intervene', validate([param('booking_id').isString(), body('action').isIn(['cancel', 'reassign_provider', 'adjust_price', 'issue_refund']), body('reason').isString().notEmpty(), body('details').optional().isObject()]), adminController.interveneBooking);

router.get('/parts/catalog', validate([query('category').optional().isString(), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getPartsCatalog);
router.post('/parts/catalog', validate([body('part_name').isString().trim().notEmpty(), body('category').isString().trim().notEmpty(), body('min_price').isFloat({ min: 0 }), body('max_price').isFloat({ min: 0 }), body('unit').isString(), body('description').optional().isString()]), adminController.addOrUpdatePart);
router.delete('/parts/catalog/:part_id', validate([param('part_id').isString()]), adminController.deletePart);
router.get('/parts/flagged', adminController.getFlaggedParts);
router.post('/parts/flagged/:flagged_id/action', validate([param('flagged_id').isString(), body('action').isIn(['approve', 'reject', 'warn_provider', 'suspend_provider']), body('reason').isString().notEmpty()]), adminController.actionOnFlaggedPart);

router.get('/revenue', validate([query('period').optional().isIn(['day', 'week', 'month', 'year', 'custom']), query('from_date').optional().isISO8601(), query('to_date').optional().isISO8601()]), adminController.getRevenue);
router.get('/provider-payouts', validate([query('status').optional().isIn(['pending', 'approved', 'paid', 'failed']), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getProviderPayouts);
router.post('/provider-payouts/approve-bulk', validate([body('payout_ids').isArray({ min: 1 }), body('payout_ids.*').isString()]), adminController.approveBulkPayouts);
router.post('/provider-payouts/:payout_id/approve', validate([param('payout_id').isString()]), adminController.approvePayout);

router.get('/complaints', validate([query('status').optional().isIn(['open', 'in_progress', 'resolved', 'rejected']), query('priority').optional().isIn(['low', 'medium', 'high', 'urgent']), query('sort_by').optional().isIn(['date', 'priority', 'status']), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getComplaints);
router.post('/complaints/:complaint_id/assign', validate([param('complaint_id').isString(), body('agent_id').isString().notEmpty()]), adminController.assignComplaint);
router.post('/complaints/:complaint_id/resolve', validate([param('complaint_id').isString(), body('resolution').isString().notEmpty(), body('refund_amount').optional().isFloat({ min: 0 }), body('action_taken').optional().isString()]), adminController.resolveComplaint);

router.get('/settings', adminController.getSettings);
router.post('/settings', validate([body('commission_rate').optional().isFloat({ min: 0, max: 100 }), body('surge_pricing_config').optional().isObject(), body('service_hours').optional().isObject(), body('referral_bonus').optional().isObject(), body('parts_markup_limit').optional().isFloat({ min: 0, max: 100 })]), adminController.updateSettings);

router.get('/analytics/service-distribution', adminController.getServiceDistribution);
router.get('/analytics/revenue-trend', validate([query('period').isIn(['week', 'month', 'year'])]), adminController.getRevenueTrend);
router.get('/analytics/provider-performance', validate([query('service_type').optional().isString(), query('limit').optional().isInt({ min: 1, max: 100 })]), adminController.getProviderPerformance);

module.exports = router;
