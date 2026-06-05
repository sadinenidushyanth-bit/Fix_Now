const { db, admin } = require('../config/firebase');
const {
  generateBookingId,
  generateOTP,
  calculateEstimatedPrice,
  findMatchedProviders,
  notifyProviders,
  notifyUser,
  logStatusChange,
  uploadImage
} = require('../utils/booking.utils');

const createBooking = async (req, res, next) => {
  try {
    const customerId = req.user.uid;
    const { serviceType, address, lat, lng, scheduledTime, description } = req.body;

    const bookingId = generateBookingId();
    const estimatedPrice = calculateEstimatedPrice(serviceType);
    const completionOTP = generateOTP();

    const matchedProviders = await findMatchedProviders(serviceType, { lat, lng });

    const bookingPayload = {
      bookingId,
      customerId,
      serviceType,
      address,
      location: new admin.firestore.GeoPoint(lat, lng),
      scheduledTime: new Date(scheduledTime),
      description: description || '',
      estimatedPrice,
      status: 'pending',
      completionOTP,
      matchedProviders: matchedProviders.map((p) => ({ id: p.id, name: p.name, rating: p.rating, distance: p.distance })),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    await db.collection('bookings').doc(bookingId).set(bookingPayload);
    await logStatusChange(bookingId, 'pending', customerId, { reason: 'new_booking' });

    await notifyProviders(matchedProviders, bookingId, bookingPayload);

    res.status(201).json({
      bookingId,
      estimatedPrice,
      matchedProviders: matchedProviders.slice(0, 5)
    });
  } catch (error) {
    next(error);
  }
};

const acceptBooking = async (req, res, next) => {
  try {
    const { bookingId, providerId } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });
    if (booking.data().status !== 'pending') return res.status(400).json({ error: 'Booking already accepted or cancelled' });

    await db.collection('bookings').doc(bookingId).update({
      providerId,
      status: 'accepted',
      acceptedAt: new Date(),
      updatedAt: new Date()
    });

    await logStatusChange(bookingId, 'accepted', providerId, { provider: providerId });
    await notifyUser(booking.data().customerId, 'Booking Accepted', `Provider has accepted your ${booking.data().serviceType} booking.`, {
      bookingId
    });

    const updatedBooking = await db.collection('bookings').doc(bookingId).get();
    res.json(updatedBooking.data());
  } catch (error) {
    next(error);
  }
};

const arriveAtLocation = async (req, res, next) => {
  try {
    const { bookingId, providerId } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });
    if (booking.data().providerId !== providerId) return res.status(403).json({ error: 'Unauthorized provider' });

    await db.collection('bookings').doc(bookingId).update({
      status: 'arrived',
      arrivedAt: new Date(),
      updatedAt: new Date()
    });

    await logStatusChange(bookingId, 'arrived', providerId, { arrivedAt: new Date() });
    await notifyUser(booking.data().customerId, 'Provider Arrived', 'Your service provider has arrived at your location.', {
      bookingId
    });

    const updatedBooking = await db.collection('bookings').doc(bookingId).get();
    res.json(updatedBooking.data());
  } catch (error) {
    next(error);
  }
};

const requestParts = async (req, res, next) => {
  try {
    const { bookingId, parts } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });

    const totalPartsPrice = parts.reduce((sum, part) => sum + part.price * part.quantity, 0);

    const partsRequestRef = await db.collection('parts_requests').add({
      bookingId,
      providerId: booking.data().providerId,
      customerId: booking.data().customerId,
      parts,
      totalPrice: totalPartsPrice,
      status: 'pending',
      requestedAt: new Date()
    });

    await notifyUser(booking.data().customerId, 'Parts Required', `Provider has requested approval for ₹${totalPartsPrice} in parts.`, {
      bookingId,
      partsRequestId: partsRequestRef.id
    });

    res.status(201).json({ partsRequestId: partsRequestRef.id, totalPrice: totalPartsPrice });
  } catch (error) {
    next(error);
  }
};

const approveParts = async (req, res, next) => {
  try {
    const { bookingId, partsRequestId, approved } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });

    const partsRequest = await db.collection('parts_requests').doc(partsRequestId).get();
    if (!partsRequest.exists) return res.status(404).json({ error: 'Parts request not found' });

    const newStatus = approved ? 'approved' : 'declined';
    await db.collection('parts_requests').doc(partsRequestId).update({
      status: newStatus,
      approvedAt: new Date()
    });

    if (approved) {
      const updatedPrice = booking.data().estimatedPrice + partsRequest.data().totalPrice;
      await db.collection('bookings').doc(bookingId).update({
        estimatedPrice: updatedPrice,
        partsApproved: true
      });
    }

    await notifyUser(booking.data().providerId, `Parts ${newStatus.toUpperCase()}`, `Customer has ${newStatus} the parts request.`, {
      bookingId,
      partsRequestId
    });

    res.json({ partsRequestId, status: newStatus });
  } catch (error) {
    next(error);
  }
};

const uploadReceipt = async (req, res, next) => {
  try {
    const { bookingId, receiptImage } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });

    const receiptUrl = await uploadImage(`${bookingId}-receipt-${Date.now()}.jpg`, receiptImage);

    await db.collection('bookings').doc(bookingId).update({
      receiptUrl,
      receiptUploadedAt: new Date()
    });

    res.json({ receiptUrl, bookingId });
  } catch (error) {
    next(error);
  }
};

const completeBooking = async (req, res, next) => {
  try {
    const { bookingId, completionOtp, workDescription, beforeImage, afterImage } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });
    if (booking.data().completionOTP !== completionOtp) return res.status(400).json({ error: 'Invalid OTP' });

    let beforeImageUrl, afterImageUrl;
    if (beforeImage) beforeImageUrl = await uploadImage(`${bookingId}-before-${Date.now()}.jpg`, beforeImage);
    if (afterImage) afterImageUrl = await uploadImage(`${bookingId}-after-${Date.now()}.jpg`, afterImage);

    const finalPrice = booking.data().estimatedPrice;

    await db.collection('bookings').doc(bookingId).update({
      status: 'completed',
      completedAt: new Date(),
      workDescription: workDescription || '',
      beforeImage: beforeImageUrl || null,
      afterImage: afterImageUrl || null,
      finalPrice,
      updatedAt: new Date()
    });

    await db.collection('transactions').add({
      bookingId,
      customerId: booking.data().customerId,
      providerId: booking.data().providerId,
      amount: finalPrice,
      currency: 'INR',
      status: 'completed',
      createdAt: new Date()
    });

    await logStatusChange(bookingId, 'completed', booking.data().providerId, { completedAt: new Date() });

    await notifyUser(booking.data().customerId, 'Booking Completed', 'Please rate your service experience.', {
      bookingId,
      action: 'rate'
    });

    res.json({ bookingId, status: 'completed', finalPrice });
  } catch (error) {
    next(error);
  }
};

const cancelBooking = async (req, res, next) => {
  try {
    const { bookingId, reason, cancelledBy } = req.body;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });

    const cancellationFee = booking.data().status === 'accepted' ? booking.data().estimatedPrice * 0.1 : 0;
    const refundAmount = booking.data().estimatedPrice - cancellationFee;

    await db.collection('bookings').doc(bookingId).update({
      status: 'cancelled',
      cancelledAt: new Date(),
      cancelledBy,
      cancellationReason: reason,
      cancellationFee,
      refundAmount,
      updatedAt: new Date()
    });

    await logStatusChange(bookingId, 'cancelled', cancelledBy, { reason });

    const otherParty = cancelledBy === booking.data().customerId ? booking.data().providerId : booking.data().customerId;
    await notifyUser(otherParty, 'Booking Cancelled', `The booking has been cancelled. Reason: ${reason}`, {
      bookingId,
      cancellationFee
    });

    res.json({ bookingId, status: 'cancelled', refundAmount });
  } catch (error) {
    next(error);
  }
};

const getBookingDetails = async (req, res, next) => {
  try {
    const { bookingId } = req.params;
    const booking = await db.collection('bookings').doc(bookingId).get();

    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });

    const bookingData = booking.data();
    let provider = null;
    if (bookingData.providerId) {
      const providerDoc = await db.collection('providers').doc(bookingData.providerId).get();
      provider = providerDoc.exists ? providerDoc.data() : null;
    }

    const partsRequests = await db.collection('parts_requests').where('bookingId', '==', bookingId).get();
    const statusLog = await db.collection('bookings').doc(bookingId).collection('statusLog').orderBy('changedAt', 'desc').get();

    res.json({
      booking: bookingData,
      provider,
      parts: partsRequests.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
      timeline: statusLog.docs.map((doc) => doc.data())
    });
  } catch (error) {
    next(error);
  }
};

const getCustomerBookings = async (req, res, next) => {
  try {
    const { customerId } = req.params;
    const { status, page = 1, limit = 10 } = req.query;

    let query = db.collection('bookings').where('customerId', '==', customerId).orderBy('createdAt', 'desc');

    if (status) {
      query = query.where('status', '==', status);
    }

    const snapshot = await query.limit(parseInt(limit)).offset((parseInt(page) - 1) * parseInt(limit)).get();
    const bookings = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    res.json({ bookings, page: parseInt(page), limit: parseInt(limit), total: snapshot.size });
  } catch (error) {
    next(error);
  }
};

const getProviderJobs = async (req, res, next) => {
  try {
    const { providerId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const snapshot = await db
      .collection('bookings')
      .where('providerId', '==', providerId)
      .orderBy('createdAt', 'desc')
      .limit(parseInt(limit))
      .offset((parseInt(page) - 1) * parseInt(limit))
      .get();

    const jobs = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        earnings: data.finalPrice || data.estimatedPrice
      };
    });

    res.json({ jobs, page: parseInt(page), limit: parseInt(limit), total: snapshot.size });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createBooking,
  acceptBooking,
  arriveAtLocation,
  requestParts,
  approveParts,
  uploadReceipt,
  completeBooking,
  cancelBooking,
  getBookingDetails,
  getCustomerBookings,
  getProviderJobs
};
