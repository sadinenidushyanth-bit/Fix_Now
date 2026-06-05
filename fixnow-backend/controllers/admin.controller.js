const { db } = require('../config/firebase');
const { sendFCMNotification } = require('../services/notification.service');

// DASHBOARD OVERVIEW
const getDashboard = async (req, res, next) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(now.setDate(now.getDate() - now.getDay()));
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const customersSnapshot = await db.collection('users').where('role', '==', 'customer').get();
    const providersSnapshot = await db.collection('providers').where('is_active', '==', true).get();
    const onlineProvidersSnapshot = await db.collection('providers').where('is_online', '==', true).get();

    const todayBookings = await db.collection('bookings').where('created_at', '>=', todayStart).get();
    const weekBookings = await db.collection('bookings').where('created_at', '>=', weekStart).get();
    const monthBookings = await db.collection('bookings').where('created_at', '>=', monthStart).get();

    let todayRevenue = 0, weekRevenue = 0, monthRevenue = 0;
    const completedBookingsToday = todayBookings.docs.filter(doc => doc.data().status === 'completed');
    const completedBookingsWeek = weekBookings.docs.filter(doc => doc.data().status === 'completed');
    const completedBookingsMonth = monthBookings.docs.filter(doc => doc.data().status === 'completed');

    completedBookingsToday.forEach(doc => { todayRevenue += (doc.data().total_amount || 0) * 0.15; });
    completedBookingsWeek.forEach(doc => { weekRevenue += (doc.data().total_amount || 0) * 0.15; });
    completedBookingsMonth.forEach(doc => { monthRevenue += (doc.data().total_amount || 0) * 0.15; });

    const complaintsSnapshot = await db.collection('complaints').where('status', '==', 'open').get();
    const flaggedPartsSnapshot = await db.collection('parts_requests').where('flagged', '==', true).where('reviewed', '==', false).get();

    const serviceDistribution = {};
    monthBookings.docs.forEach(doc => {
      const serviceType = doc.data().service_type;
      serviceDistribution[serviceType] = (serviceDistribution[serviceType] || 0) + 1;
    });

    res.json({
      overview: {
        total_customers: customersSnapshot.size,
        total_providers: providersSnapshot.size,
        online_providers: onlineProvidersSnapshot.size,
        pending_complaints: complaintsSnapshot.size,
        flagged_parts: flaggedPartsSnapshot.size
      },
      bookings: {
        today: todayBookings.size,
        week: weekBookings.size,
        month: monthBookings.size,
        by_service_type: serviceDistribution
      },
      revenue: {
        today: Math.round(todayRevenue * 100) / 100,
        week: Math.round(weekRevenue * 100) / 100,
        month: Math.round(monthRevenue * 100) / 100,
        commission_rate: 15
      },
      timestamp: new Date()
    });
  } catch (error) {
    next(error);
  }
};

// CUSTOMER MANAGEMENT
const getCustomers = async (req, res, next) => {
  try {
    const { search, sort_by = 'date', page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const snapshot = await db.collection('users').where('role', '==', 'customer').get();
    let customers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    if (search) {
      const searchLower = search.toLowerCase();
      customers = customers.filter(c => c.name?.toLowerCase().includes(searchLower) || c.phone?.includes(search) || c.email?.toLowerCase().includes(searchLower));
    }

    if (sort_by === 'bookings') {
      customers.sort((a, b) => (b.total_bookings || 0) - (a.total_bookings || 0));
    } else if (sort_by === 'name') {
      customers.sort((a, b) => a.name?.localeCompare(b.name));
    } else {
      customers.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    const total = customers.length;
    const paginatedCustomers = customers.slice(skip, skip + parseInt(limit));

    res.json({ data: paginatedCustomers, pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
  } catch (error) {
    next(error);
  }
};

// PROVIDER MANAGEMENT
const getProviders = async (req, res, next) => {
  try {
    const { filter = 'all', service_type, sort_by = 'rating', page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let query = db.collection('providers');
    if (filter === 'verified') query = query.where('is_verified', '==', true);
    else if (filter === 'unverified') query = query.where('is_verified', '==', false);
    else if (filter === 'suspended') query = query.where('is_suspended', '==', true);
    if (service_type) query = query.where('service_type', '==', service_type);

    const snapshot = await query.get();
    let providers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    if (sort_by === 'jobs') providers.sort((a, b) => (b.completed_jobs || 0) - (a.completed_jobs || 0));
    else if (sort_by === 'earnings') providers.sort((a, b) => (b.total_earnings || 0) - (a.total_earnings || 0));
    else if (sort_by === 'date') providers.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    else providers.sort((a, b) => (b.rating || 0) - (a.rating || 0));

    const total = providers.length;
    const paginatedProviders = providers.slice(skip, skip + parseInt(limit));

    res.json({ data: paginatedProviders, pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
  } catch (error) {
    next(error);
  }
};

const verifyProvider = async (req, res, next) => {
  try {
    const { provider_id } = req.params;
    const { notes } = req.body;

    const providerDoc = await db.collection('providers').doc(provider_id).get();
    if (!providerDoc.exists) return res.status(404).json({ error: 'Provider not found' });

    await db.collection('providers').doc(provider_id).update({
      is_verified: true,
      verification_date: new Date(),
      verification_notes: notes,
      updated_at: new Date()
    });

    if (providerDoc.data().fcm_token) {
      await sendFCMNotification({
        token: providerDoc.data().fcm_token,
        title: '✅ Account Verified!',
        body: 'Welcome to FixNow! Your account has been verified. Start accepting bookings now.',
        data: { type: 'provider_verified' }
      });
    }

    await db.collection('admin_logs').add({
      admin_id: req.user.uid,
      action: 'provider_verified',
      provider_id: provider_id,
      timestamp: new Date()
    });

    res.json({ message: 'Provider verified successfully' });
  } catch (error) {
    next(error);
  }
};

const suspendProvider = async (req, res, next) => {
  try {
    const { provider_id } = req.params;
    const { reason } = req.body;

    const providerDoc = await db.collection('providers').doc(provider_id).get();
    if (!providerDoc.exists) return res.status(404).json({ error: 'Provider not found' });

    await db.collection('providers').doc(provider_id).update({
      is_suspended: true,
      is_online: false,
      suspension_reason: reason,
      suspension_date: new Date(),
      updated_at: new Date()
    });

    if (providerDoc.data().fcm_token) {
      await sendFCMNotification({
        token: providerDoc.data().fcm_token,
        title: '⛔ Account Suspended',
        body: `Your account has been suspended. Reason: ${reason}. Contact support for more information.`,
        data: { type: 'provider_suspended', reason: reason }
      });
    }

    await db.collection('admin_logs').add({
      admin_id: req.user.uid,
      action: 'provider_suspended',
      provider_id: provider_id,
      reason: reason,
      timestamp: new Date()
    });

    res.json({ message: 'Provider suspended successfully' });
  } catch (error) {
    next(error);
  }
};

const activateProvider = async (req, res, next) => {
  try {
    const { provider_id } = req.params;

    const providerDoc = await db.collection('providers').doc(provider_id).get();
    if (!providerDoc.exists) return res.status(404).json({ error: 'Provider not found' });

    await db.collection('providers').doc(provider_id).update({
      is_suspended: false,
      updated_at: new Date()
    });

    if (providerDoc.data().fcm_token) {
      await sendFCMNotification({
        token: providerDoc.data().fcm_token,
        title: '✅ Account Activated',
        body: 'Your account has been reactivated. Welcome back!',
        data: { type: 'provider_activated' }
      });
    }

    await db.collection('admin_logs').add({
      admin_id: req.user.uid,
      action: 'provider_activated',
      provider_id: provider_id,
      timestamp: new Date()
    });

    res.json({ message: 'Provider activated successfully' });
  } catch (error) {
    next(error);
  }
};

// BOOKING MANAGEMENT
const getBookings = async (req, res, next) => {
  try {
    const { status, service_type, date_from, date_to, search, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let query = db.collection('bookings');
    if (status) query = query.where('status', '==', status);
    if (service_type) query = query.where('service_type', '==', service_type);
    if (date_from) query = query.where('created_at', '>=', new Date(date_from));
    if (date_to) query = query.where('created_at', '<=', new Date(date_to));

    const snapshot = await query.get();
    let bookings = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    if (search) {
      const searchLower = search.toLowerCase();
      bookings = bookings.filter(b => b.id?.includes(search) || b.customer_name?.toLowerCase().includes(searchLower) || b.provider_name?.toLowerCase().includes(searchLower));
    }

    bookings.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const total = bookings.length;
    const paginatedBookings = bookings.slice(skip, skip + parseInt(limit));

    res.json({ data: paginatedBookings, pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
  } catch (error) {
    next(error);
  }
};

const getBookingDetails = async (req, res, next) => {
  try {
    const { booking_id } = req.params;

    const bookingDoc = await db.collection('bookings').doc(booking_id).get();
    if (!bookingDoc.exists) return res.status(404).json({ error: 'Booking not found' });

    const booking = bookingDoc.data();
    const customerDoc = await db.collection('users').doc(booking.customer_id).get();
    const providerDoc = await db.collection('providers').doc(booking.provider_id).get();
    const partsSnapshot = await db.collection('parts_requests').where('booking_id', '==', booking_id).get();
    const parts = partsSnapshot.docs.map(doc => doc.data());

    res.json({
      booking: { id: booking_id, ...booking },
      customer: { id: booking.customer_id, name: customerDoc.data()?.name, phone: customerDoc.data()?.phone, email: customerDoc.data()?.email, rating: customerDoc.data()?.rating },
      provider: { id: booking.provider_id, name: providerDoc.data()?.name, phone: providerDoc.data()?.phone, email: providerDoc.data()?.email, rating: providerDoc.data()?.rating },
      parts: parts
    });
  } catch (error) {
    next(error);
  }
};

const interveneBooking = async (req, res, next) => {
  try {
    const { booking_id } = req.params;
    const { action, reason, details } = req.body;

    const bookingDoc = await db.collection('bookings').doc(booking_id).get();
    if (!bookingDoc.exists) return res.status(404).json({ error: 'Booking not found' });

    const booking = bookingDoc.data();
    const updateData = { updated_at: new Date() };
    let notificationTitle = '';
    let notificationBody = '';

    if (action === 'cancel') {
      updateData.status = 'cancelled';
      updateData.cancellation_reason = reason;
      notificationTitle = '❌ Booking Cancelled';
      notificationBody = `Your booking has been cancelled. Reason: ${reason}`;
    } else if (action === 'reassign_provider') {
      updateData.provider_id = details.new_provider_id;
      updateData.status = 'pending';
      notificationTitle = '🔄 Provider Reassigned';
      notificationBody = 'Your booking has been reassigned to a different provider';
    } else if (action === 'adjust_price') {
      updateData.total_amount = details.new_price;
      notificationTitle = '💰 Price Adjusted';
      notificationBody = `Your booking price has been adjusted to ₹${details.new_price}`;
    } else if (action === 'issue_refund') {
      updateData.refund_amount = details.refund_amount;
      updateData.refund_processed = true;
      notificationTitle = '💵 Refund Issued';
      notificationBody = `Refund of ₹${details.refund_amount} has been processed`;
    }

    await db.collection('bookings').doc(booking_id).update(updateData);

    const customerDoc = await db.collection('users').doc(booking.customer_id).get();
    if (customerDoc.data().fcm_token) {
      await sendFCMNotification({
        token: customerDoc.data().fcm_token,
        title: notificationTitle,
        body: notificationBody,
        data: { type: 'booking_intervention', booking_id: booking_id }
      });
    }

    await db.collection('admin_logs').add({
      admin_id: req.user.uid,
      action: `booking_${action}`,
      booking_id: booking_id,
      reason: reason,
      timestamp: new Date()
    });

    res.json({ message: `Booking ${action} successfully` });
  } catch (error) {
    next(error);
  }
};

// PARTS & PRICING
const getPartsCatalog = async (req, res, next) => {
  try {
    const { category, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let query = db.collection('parts_catalog');
    if (category) query = query.where('category', '==', category);

    const snapshot = await query.get();
    let parts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    const total = parts.length;
    const paginatedParts = parts.slice(skip, skip + parseInt(limit));

    res.json({ data: paginatedParts, pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
  } catch (error) {
    next(error);
  }
};

const addOrUpdatePart = async (req, res, next) => {
  try {
    const { part_name, category, min_price, max_price, unit, description } = req.body;

    const existingPart = await db.collection('parts_catalog').where('part_name', '==', part_name).where('category', '==', category).limit(1).get();

    const partData = {
      part_name,
      category,
      min_price: parseFloat(min_price),
      max_price: parseFloat(max_price),
      unit,
      description,
      updated_at: new Date(),
      updated_by: req.user.uid
    };

    if (existingPart.empty) {
      const docRef = await db.collection('parts_catalog').add({ ...partData, created_at: new Date() });
      res.status(201).json({ id: docRef.id, message: 'Part added successfully' });
    } else {
      const docId = existingPart.docs[0].id;
      await db.collection('parts_catalog').doc(docId).update(partData);
      res.json({ id: docId, message: 'Part updated successfully' });
    }
  } catch (error) {
    next(error);
  }
};

const deletePart = async (req, res, next) => {
  try {
    const { part_id } = req.params;

    const partDoc = await db.collection('parts_catalog').doc(part_id).get();
    if (!partDoc.exists) return res.status(404).json({ error: 'Part not found' });

    await db.collection('parts_catalog').doc(part_id).delete();

    res.json({ message: 'Part deleted successfully' });
  } catch (error) {
    next(error);
  }
};

const getFlaggedParts = async (req, res, next) => {
  try {
    const snapshot = await db.collection('parts_requests').where('flagged', '==', true).where('reviewed', '==', false).orderBy('created_at', 'desc').get();

    const flaggedParts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    res.json({ count: flaggedParts.length, data: flaggedParts });
  } catch (error) {
    next(error);
  }
};

const actionOnFlaggedPart = async (req, res, next) => {
  try {
    const { flagged_id } = req.params;
    const { action, reason } = req.body;

    const flaggedDoc = await db.collection('parts_requests').doc(flagged_id).get();
    if (!flaggedDoc.exists) return res.status(404).json({ error: 'Flagged part not found' });

    const flaggedData = flaggedDoc.data();
    const updateData = {
      reviewed: true,
      reviewed_at: new Date(),
      reviewed_by: req.user.uid,
      review_action: action,
      review_reason: reason
    };

    if (action === 'suspend_provider') {
      const providerFlagsSnapshot = await db.collection('parts_requests').where('provider_id', '==', flaggedData.provider_id).where('flagged', '==', true).get();
      if (providerFlagsSnapshot.size >= 3) {
        await db.collection('providers').doc(flaggedData.provider_id).update({ is_suspended: true, suspension_reason: 'Repeated parts pricing violations' });
      }
    }

    await db.collection('parts_requests').doc(flagged_id).update(updateData);

    res.json({ message: `Action '${action}' taken on flagged part` });
  } catch (error) {
    next(error);
  }
};

// FINANCIAL
const getRevenue = async (req, res, next) => {
  try {
    const { period = 'month', from_date, to_date } = req.query;
    const now = new Date();
    let startDate;

    if (period === 'day') startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    else if (period === 'week') startDate = new Date(now.setDate(now.getDate() - now.getDay()));
    else if (period === 'month') startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (period === 'year') startDate = new Date(now.getFullYear(), 0, 1);
    else if (period === 'custom') startDate = new Date(from_date);

    const snapshot = await db.collection('bookings').where('status', '==', 'completed').where('created_at', '>=', startDate).get();

    let totalRevenue = 0, totalBookings = 0;
    const revenueByServiceType = {};

    snapshot.docs.forEach(doc => {
      const booking = doc.data();
      const commission = (booking.total_amount || 0) * 0.15;
      totalRevenue += commission;
      totalBookings += 1;

      const serviceType = booking.service_type;
      if (!revenueByServiceType[serviceType]) revenueByServiceType[serviceType] = 0;
      revenueByServiceType[serviceType] += commission;
    });

    res.json({
      period,
      start_date: startDate,
      total_revenue: Math.round(totalRevenue * 100) / 100,
      total_bookings: totalBookings,
      average_booking_value: totalBookings > 0 ? Math.round((totalRevenue / totalBookings) * 100) / 100 : 0,
      commission_rate: 15,
      revenue_by_service_type: revenueByServiceType
    });
  } catch (error) {
    next(error);
  }
};

const getProviderPayouts = async (req, res, next) => {
  try {
    const { status = 'pending', page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let query = db.collection('provider_payouts');
    if (status !== 'all') query = query.where('status', '==', status);

    const snapshot = await query.orderBy('created_at', 'desc').get();
    let payouts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    const total = payouts.length;
    const paginatedPayouts = payouts.slice(skip, skip + parseInt(limit));

    res.json({ data: paginatedPayouts, pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
  } catch (error) {
    next(error);
  }
};

const approvePayout = async (req, res, next) => {
  try {
    const { payout_id } = req.params;

    const payoutDoc = await db.collection('provider_payouts').doc(payout_id).get();
    if (!payoutDoc.exists) return res.status(404).json({ error: 'Payout not found' });

    await db.collection('provider_payouts').doc(payout_id).update({
      status: 'approved',
      approved_by: req.user.uid,
      approved_at: new Date()
    });

    res.json({ message: 'Payout approved' });
  } catch (error) {
    next(error);
  }
};

const approveBulkPayouts = async (req, res, next) => {
  try {
    const { payout_ids } = req.body;

    const batch = db.batch();
    payout_ids.forEach(payoutId => {
      const payoutRef = db.collection('provider_payouts').doc(payoutId);
      batch.update(payoutRef, {
        status: 'approved',
        approved_by: req.user.uid,
        approved_at: new Date()
      });
    });

    await batch.commit();

    res.json({ message: `${payout_ids.length} payouts approved` });
  } catch (error) {
    next(error);
  }
};

// COMPLAINTS
const getComplaints = async (req, res, next) => {
  try {
    const { status = 'open', priority, sort_by = 'date', page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let query = db.collection('complaints');
    if (status !== 'all') query = query.where('status', '==', status);
    if (priority) query = query.where('priority', '==', priority);

    const snapshot = await query.get();
    let complaints = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    if (sort_by === 'priority') {
      const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
      complaints.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    } else if (sort_by === 'status') {
      complaints.sort((a, b) => a.status.localeCompare(b.status));
    } else {
      complaints.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    const total = complaints.length;
    const paginatedComplaints = complaints.slice(skip, skip + parseInt(limit));

    res.json({ data: paginatedComplaints, pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) } });
  } catch (error) {
    next(error);
  }
};

const assignComplaint = async (req, res, next) => {
  try {
    const { complaint_id } = req.params;
    const { agent_id } = req.body;

    await db.collection('complaints').doc(complaint_id).update({
      assigned_to: agent_id,
      status: 'in_progress',
      assigned_at: new Date()
    });

    res.json({ message: 'Complaint assigned successfully' });
  } catch (error) {
    next(error);
  }
};

const resolveComplaint = async (req, res, next) => {
  try {
    const { complaint_id } = req.params;
    const { resolution, refund_amount, action_taken } = req.body;

    const complaintDoc = await db.collection('complaints').doc(complaint_id).get();
    if (!complaintDoc.exists) return res.status(404).json({ error: 'Complaint not found' });

    const updateData = {
      status: 'resolved',
      resolution: resolution,
      action_taken: action_taken,
      resolved_at: new Date(),
      resolved_by: req.user.uid
    };

    if (refund_amount && refund_amount > 0) {
      updateData.refund_amount = refund_amount;
      updateData.refund_processed = true;
    }

    await db.collection('complaints').doc(complaint_id).update(updateData);

    res.json({ message: 'Complaint resolved successfully' });
  } catch (error) {
    next(error);
  }
};

// SETTINGS
const getSettings = async (req, res, next) => {
  try {
    const settingsDoc = await db.collection('admin_settings').doc('config').get();
    const settings = settingsDoc.data() || getDefaultSettings();

    res.json(settings);
  } catch (error) {
    next(error);
  }
};

const updateSettings = async (req, res, next) => {
  try {
    const settingsData = req.body;
    settingsData.updated_at = new Date();
    settingsData.updated_by = req.user.uid;

    await db.collection('admin_settings').doc('config').set(settingsData, { merge: true });

    res.json({ message: 'Settings updated successfully', settings: settingsData });
  } catch (error) {
    next(error);
  }
};

function getDefaultSettings() {
  return {
    commission_rate: 15,
    surge_pricing_config: {
      morning: { start_hour: 8, end_hour: 10, multiplier: 1.2 },
      evening: { start_hour: 18, end_hour: 20, multiplier: 1.2 },
      night: { start_hour: 22, end_hour: 23, multiplier: 1.5 },
      sunday: { multiplier: 1.1 }
    },
    service_hours: { start: '06:00', end: '23:00' },
    referral_bonus: { customer: 100, provider: 200 },
    parts_markup_limit: 15
  };
}

// ANALYTICS
const getServiceDistribution = async (req, res, next) => {
  try {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const snapshot = await db.collection('bookings').where('created_at', '>=', monthStart).get();

    const distribution = {};
    snapshot.docs.forEach(doc => {
      const serviceType = doc.data().service_type;
      distribution[serviceType] = (distribution[serviceType] || 0) + 1;
    });

    res.json({ distribution });
  } catch (error) {
    next(error);
  }
};

const getRevenueTrend = async (req, res, next) => {
  try {
    const { period } = req.query;
    const now = new Date();
    const trend = [];

    let daysToCheck = 7;
    if (period === 'month') daysToCheck = 30;
    else if (period === 'year') daysToCheck = 365;

    for (let i = 0; i < daysToCheck; i++) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const snapshot = await db.collection('bookings').where('status', '==', 'completed').where('created_at', '>=', dayStart).where('created_at', '<', dayEnd).get();

      let dayRevenue = 0;
      snapshot.docs.forEach(doc => {
        dayRevenue += (doc.data().total_amount || 0) * 0.15;
      });

      trend.push({
        date: dayStart.toISOString().split('T')[0],
        revenue: Math.round(dayRevenue * 100) / 100
      });
    }

    res.json({ period, trend: trend.reverse() });
  } catch (error) {
    next(error);
  }
};

const getProviderPerformance = async (req, res, next) => {
  try {
    const { service_type, limit = 10 } = req.query;

    let query = db.collection('providers');
    if (service_type) query = query.where('service_type', '==', service_type);

    const snapshot = await query.get();
    let providers = snapshot.docs.map(doc => ({
      id: doc.id,
      name: doc.data().name,
      rating: doc.data().rating,
      completed_jobs: doc.data().completed_jobs,
      earnings: doc.data().total_earnings,
      response_rate: doc.data().acceptance_rate
    }));

    providers.sort((a, b) => (b.rating || 0) - (a.rating || 0));

    res.json({ data: providers.slice(0, parseInt(limit)) });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDashboard,
  getCustomers,
  getProviders,
  verifyProvider,
  suspendProvider,
  activateProvider,
  getBookings,
  getBookingDetails,
  interveneBooking,
  getPartsCatalog,
  addOrUpdatePart,
  deletePart,
  getFlaggedParts,
  actionOnFlaggedPart,
  getRevenue,
  getProviderPayouts,
  approvePayout,
  approveBulkPayouts,
  getComplaints,
  assignComplaint,
  resolveComplaint,
  getSettings,
  updateSettings,
  getServiceDistribution,
  getRevenueTrend,
  getProviderPerformance
};
