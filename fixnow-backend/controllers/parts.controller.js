const { db } = require('../config/firebase');
const { notifyUser } = require('../utils/booking.utils');
const {
  validatePartPrice,
  validatePartRequest,
  calculateTotalCost,
  uploadReceiptImage,
  logPartsAudit,
  checkForFraud,
  setAutoDeclineTimer,
  MAX_PRICE_MARKUP,
  FLAG_THRESHOLD
} = require('../utils/parts.utils');

const getCatalog = async (req, res, next) => {
  try {
    const { category } = req.query;
    let query = db.collection('parts_catalog');

    if (category) {
      query = query.where('category', '==', category);
    }

    const snapshot = await query.orderBy('category').get();
    const parts = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data()
    }));

    res.json({ total: parts.length, parts });
  } catch (error) {
    next(error);
  }
};

const addToCatalog = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const { name, category, min_price, max_price, unit, description } = req.body;

    if (min_price > max_price) {
      return res.status(400).json({ error: 'min_price cannot be greater than max_price' });
    }

    const catalogPart = {
      name,
      category,
      min_price,
      max_price,
      unit,
      description: description || '',
      createdAt: new Date()
    };

    const docRef = await db.collection('parts_catalog').add(catalogPart);

    await logPartsAudit(docRef.id, 'part_added_to_catalog', {
      name,
      category,
      min_price,
      max_price
    });

    res.status(201).json({ id: docRef.id, part: catalogPart });
  } catch (error) {
    next(error);
  }
};

const requestParts = async (req, res, next) => {
  try {
    const { bookingId, providerId, parts } = req.body;

    const booking = await db.collection('bookings').doc(bookingId).get();
    if (!booking.exists) return res.status(404).json({ error: 'Booking not found' });

    const validation = await validatePartRequest(parts);
    if (!validation.allValid) {
      return res.status(400).json({ error: 'Invalid parts in request', invalid: validation.invalidParts });
    }

    const totalCost = calculateTotalCost(parts);
    const flagged = validation.flaggedParts.length > 0;

    const partsRequestRef = await db.collection('parts_requests').add({
      bookingId,
      providerId,
      customerId: booking.data().customerId,
      parts,
      requestedTotal: totalCost,
      flagged,
      status: 'pending',
      requestedAt: new Date(),
      updatedAt: new Date()
    });

    await logPartsAudit(partsRequestRef.id, 'parts_requested', {
      providerId,
      bookingId,
      totalCost,
      flagged,
      flaggedCount: validation.flaggedParts.length
    });

    setAutoDeclineTimer(partsRequestRef.id, booking.data().customerId);

    const fraudCheck = await checkForFraud(providerId);

    const message = flagged
      ? `Action Required: Parts approval needed (₹${totalCost}) - Some prices are above catalog range`
      : `Action Required: Parts approval needed (₹${totalCost})`;

    await notifyUser(booking.data().customerId, 'Parts Approval Needed', message, {
      bookingId,
      partsRequestId: partsRequestRef.id,
      urgent: true,
      flagged
    });

    if (fraudCheck.suspiciousActivity) {
      const adminSnapshot = await db.collection('users').where('role', '==', 'admin').get();
      adminSnapshot.forEach(async (adminDoc) => {
        await notifyUser(adminDoc.id, 'Fraud Alert', `Provider ${providerId} has suspicious activity (${fraudCheck.flaggedCount} flagged requests).`, {
          providerId,
          flaggedCount: fraudCheck.flaggedCount
        });
      });
    }

    res.status(201).json({
      partsRequestId: partsRequestRef.id,
      totalCost,
      flagged,
      flaggedCount: validation.flaggedParts.length,
      expiresIn: '15 minutes'
    });
  } catch (error) {
    next(error);
  }
};

const approveParts = async (req, res, next) => {
  try {
    const { partsRequestId, customerId, approved } = req.body;

    const partsRequest = await db.collection('parts_requests').doc(partsRequestId).get();
    if (!partsRequest.exists) return res.status(404).json({ error: 'Parts request not found' });

    const partsRequestData = partsRequest.data();
    if (partsRequestData.status !== 'pending') {
      return res.status(400).json({ error: 'Parts request has already been processed' });
    }

    const newStatus = approved ? 'approved' : 'declined';

    await db.collection('parts_requests').doc(partsRequestId).update({
      status: newStatus,
      approvedTotal: approved ? partsRequestData.requestedTotal : 0,
      approvedAt: new Date(),
      updatedAt: new Date()
    });

    await logPartsAudit(partsRequestId, `parts_${newStatus}`, {
      customerId,
      approvedTotal: approved ? partsRequestData.requestedTotal : 0
    });

    if (approved) {
      const booking = await db.collection('bookings').doc(partsRequestData.bookingId).get();
      const newTotal = (booking.data().estimatedPrice || 0) + partsRequestData.requestedTotal;

      await db.collection('bookings').doc(partsRequestData.bookingId).update({
        estimatedPrice: newTotal,
        partsApproved: true,
        partsRequestId,
        updatedAt: new Date()
      });
    }

    await notifyUser(partsRequestData.providerId, `Parts Request ${newStatus.toUpperCase()}`, `Customer has ${newStatus} the parts request for ₹${partsRequestData.requestedTotal}.`, {
      partsRequestId,
      bookingId: partsRequestData.bookingId
    });

    res.json({
      partsRequestId,
      status: newStatus,
      approvedTotal: approved ? partsRequestData.requestedTotal : 0
    });
  } catch (error) {
    next(error);
  }
};

const uploadReceipt = async (req, res, next) => {
  try {
    const { partsRequestId, receiptImage } = req.body;

    const partsRequest = await db.collection('parts_requests').doc(partsRequestId).get();
    if (!partsRequest.exists) return res.status(404).json({ error: 'Parts request not found' });

    const partsRequestData = partsRequest.data();
    if (partsRequestData.status !== 'approved') {
      return res.status(400).json({ error: 'Parts request must be approved before uploading receipt' });
    }

    const receiptUrl = await uploadReceiptImage(partsRequestId, receiptImage);

    const approvedTotal = partsRequestData.approvedTotal || partsRequestData.requestedTotal;
    const difference = Math.abs(approvedTotal - (approvedTotal * 0.1));
    const flagForReview = difference > approvedTotal * FLAG_THRESHOLD;

    await db.collection('parts_requests').doc(partsRequestId).update({
      receiptUrl,
      receiptUploadedAt: new Date(),
      flagForReview,
      status: 'receipt_uploaded'
    });

    await logPartsAudit(partsRequestId, 'receipt_uploaded', {
      receiptUrl,
      flagForReview
    });

    if (flagForReview) {
      const adminSnapshot = await db.collection('users').where('role', '==', 'admin').get();
      adminSnapshot.forEach(async (adminDoc) => {
        await notifyUser(adminDoc.id, 'Receipt Review Required', `Parts request ${partsRequestId} has a suspicious receipt amount.`, {
          partsRequestId,
          action: 'review'
        });
      });
    }

    await notifyUser(partsRequestData.customerId, 'Receipt Uploaded', 'Provider has uploaded the receipt for your approval.', {
      partsRequestId,
      receiptUrl
    });

    res.json({
      partsRequestId,
      receiptUrl,
      flagForReview
    });
  } catch (error) {
    next(error);
  }
};

const getCustomerHistory = async (req, res, next) => {
  try {
    const { customerId } = req.params;
    const { startDate, endDate } = req.query;

    let query = db.collection('parts_requests').where('customerId', '==', customerId).orderBy('requestedAt', 'desc');

    if (startDate || endDate) {
      if (startDate) {
        query = query.where('requestedAt', '>=', new Date(startDate));
      }
      if (endDate) {
        query = query.where('requestedAt', '<=', new Date(endDate));
      }
    }

    const snapshot = await query.get();
    const history = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        approvedTotal: data.approvedTotal || data.requestedTotal
      };
    });

    const totalSpent = history.reduce((sum, item) => sum + (item.approvedTotal || 0), 0);

    res.json({
      total: history.length,
      totalSpent,
      history
    });
  } catch (error) {
    next(error);
  }
};

const getFlaggedRequests = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const snapshot = await db
      .collection('parts_requests')
      .where('flagged', '==', true)
      .orderBy('requestedAt', 'desc')
      .get();

    const flagged = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data()
    }));

    res.json({
      total: flagged.length,
      flagged
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCatalog,
  addToCatalog,
  requestParts,
  approveParts,
  uploadReceipt,
  getCustomerHistory,
  getFlaggedRequests
};
