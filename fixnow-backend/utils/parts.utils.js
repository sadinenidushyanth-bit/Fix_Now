const { db, storage } = require('../config/firebase');
const { notifyUser } = require('./booking.utils');

const MAX_PRICE_MARKUP = 0.15;
const FLAG_THRESHOLD = 0.1;
const AUTO_DECLINE_TIMEOUT = 15 * 60 * 1000;

const validatePartPrice = async (partName, requestedPrice, category) => {
  try {
    const catalogSnapshot = await db.collection('parts_catalog').where('name', '==', partName).get();

    if (catalogSnapshot.empty) {
      return {
        valid: false,
        reason: 'Part not found in catalog',
        flagged: false
      };
    }

    const catalogPart = catalogSnapshot.docs[0].data();
    const maxAllowed = catalogPart.max_price * (1 + MAX_PRICE_MARKUP);

    if (requestedPrice > maxAllowed) {
      return {
        valid: true,
        flagged: true,
        reason: `Price exceeds catalog max by ${((requestedPrice - catalogPart.max_price) / catalogPart.max_price * 100).toFixed(2)}%`,
        catalogMin: catalogPart.min_price,
        catalogMax: catalogPart.max_price,
        maxAllowed
      };
    }

    return {
      valid: true,
      flagged: false,
      catalogMin: catalogPart.min_price,
      catalogMax: catalogPart.max_price,
      maxAllowed
    };
  } catch (error) {
    console.error('Price validation error:', error);
    return {
      valid: false,
      reason: 'Error validating price',
      flagged: false
    };
  }
};

const validatePartRequest = async (parts) => {
  const validations = await Promise.all(
    parts.map((part) => validatePartPrice(part.part_name, part.price, part.category))
  );

  const flaggedParts = parts.filter((part, index) => validations[index].flagged);
  const invalidParts = validations.filter((v) => !v.valid);

  return {
    allValid: validations.every((v) => v.valid),
    validations,
    flaggedParts,
    invalidParts,
    totalCost: parts.reduce((sum, part) => sum + part.price * part.quantity, 0)
  };
};

const calculateTotalCost = (parts) => {
  return parts.reduce((sum, part) => sum + part.price * part.quantity, 0);
};

const uploadReceiptImage = async (partsRequestId, base64Data) => {
  try {
    const bucket = storage.bucket();
    const fileName = `receipts/${partsRequestId}-${Date.now()}.jpg`;
    const file = bucket.file(fileName);
    const buffer = Buffer.from(base64Data, 'base64');

    await file.save(buffer, {
      metadata: {
        contentType: 'image/jpeg'
      }
    });

    const url = `https://storage.googleapis.com/${bucket.name}/${fileName}`;
    return url;
  } catch (error) {
    console.error('Receipt upload error:', error);
    throw new Error('Failed to upload receipt image');
  }
};

const logPartsAudit = async (partsRequestId, action, details = {}) => {
  try {
    await db.collection('parts_audit_log').add({
      partsRequestId,
      action,
      details,
      timestamp: new Date()
    });
  } catch (error) {
    console.error('Audit log error:', error);
  }
};

const checkForFraud = async (providerId) => {
  try {
    const snapshot = await db
      .collection('parts_requests')
      .where('providerId', '==', providerId)
      .where('flagged', '==', true)
      .orderBy('requestedAt', 'desc')
      .limit(10)
      .get();

    const flaggedCount = snapshot.size;
    const totalOvercharge = snapshot.docs.reduce((sum, doc) => {
      const data = doc.data();
      return sum + ((data.requestedTotal || 0) - (data.approvedTotal || 0));
    }, 0);

    return {
      flaggedCount,
      totalOvercharge,
      suspiciousActivity: flaggedCount >= 3
    };
  } catch (error) {
    console.error('Fraud detection error:', error);
    return { flaggedCount: 0, totalOvercharge: 0, suspiciousActivity: false };
  }
};

const setAutoDeclineTimer = (partsRequestId, customerId) => {
  setTimeout(async () => {
    try {
      const partsRequest = await db.collection('parts_requests').doc(partsRequestId).get();

      if (partsRequest.exists && partsRequest.data().status === 'pending') {
        await db.collection('parts_requests').doc(partsRequestId).update({
          status: 'auto_declined',
          declinedAt: new Date(),
          reason: 'No response from customer within 15 minutes'
        });

        await logPartsAudit(partsRequestId, 'auto_declined', {
          reason: 'timeout'
        });

        await notifyUser(customerId, 'Parts Request Expired', 'Your parts request has expired and was automatically declined.', {
          partsRequestId
        });

        console.log(`Parts request ${partsRequestId} auto-declined due to timeout`);
      }
    } catch (error) {
      console.error('Auto-decline error:', error);
    }
  }, AUTO_DECLINE_TIMEOUT);
};

const extractReceiptAmount = async (receiptImageUrl) => {
  console.log('Receipt image uploaded:', receiptImageUrl);
  return null;
};

module.exports = {
  validatePartPrice,
  validatePartRequest,
  calculateTotalCost,
  uploadReceiptImage,
  logPartsAudit,
  checkForFraud,
  setAutoDeclineTimer,
  extractReceiptAmount,
  MAX_PRICE_MARKUP,
  FLAG_THRESHOLD
};
