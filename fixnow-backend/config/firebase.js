const admin = require('firebase-admin');

let db;
let auth;
let storage;

const initializeFirebase = () => {
  if (admin.apps.length) {
    db = admin.firestore();
    auth = admin.auth();
    storage = admin.storage();
    return;
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_JSON environment variable.');
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(serviceAccountJson);
  } catch (error) {
    throw new Error(`Invalid FIREBASE_SERVICE_ACCOUNT_JSON: ${error.message}`);
  }

  try {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || undefined
    });
  } catch (error) {
    throw new Error(`Firebase Admin initialization failed: ${error.message}`);
  }

  db = admin.firestore();
  auth = admin.auth();
  storage = admin.storage();
};

initializeFirebase();

/**
 * Firestore collections and document schema reference for FixNow backend.
 *
 * 1. users — customer profiles
 *    Document ID: uid
 *    Fields:
 *      uid: string, example "uid_customer_123"
 *      name: string, example "Anita Patel"
 *      email: string, example "anita@example.com"
 *      phone: string, example "+919876543210"
 *      role: string, example "customer"
 *      address: object {
 *        line1: string, example "123 Main Street"
 *        line2: string, example "Apt 5B"
 *        city: string, example "Mumbai"
 *        state: string, example "Maharashtra"
 *        postalCode: string, example "400001"
 *        lat: number, example 19.0760
 *        lng: number, example 72.8777
 *      }
 *      fcmToken: string, example "fcm_token_abc123"
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 2. providers — service provider profiles
 *    Document ID: uid
 *    Fields:
 *      uid: string, example "uid_provider_456"
 *      name: string, example "Ramesh Kumar"
 *      email: string, example "ramesh@fixnow.com"
 *      phone: string, example "+918765432109"
 *      serviceType: string, example "electrician"
 *      skills: array<string>, example ["wiring","panel repair"]
 *      rating: number, example 4.8
 *      status: string, example "available"
 *      approved: boolean, example true
 *      location: geopoint, example admin.firestore.GeoPoint(19.0760, 72.8777)
 *      address: object {
 *        line1: string, example "22 Service Lane"
 *        city: string, example "Pune"
 *        state: string, example "Maharashtra"
 *        postalCode: string, example "411001"
 *      }
 *      documents: object {
 *        idProofUrl: string, example "https://..."
 *        licenseUrl: string, example "https://..."
 *      }
 *      availability: object {
 *        weekdays: array<string>, example ["mon","tue","wed"]
 *        startTime: string, example "09:00"
 *        endTime: string, example "18:00"
 *      }
 *      fcmToken: string, example "fcm_token_xyz789"
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 3. bookings — all booking records
 *    Document ID: auto-generated
 *    Fields:
 *      customerId: string, example "uid_customer_123"
 *      providerId: string, example "uid_provider_456"
 *      serviceType: string, example "plumber"
 *      description: string, example "Fix kitchen sink leakage"
 *      address: object {
 *        line1: string, example "12 House Road"
 *        city: string, example "Delhi"
 *        state: string, example "Delhi"
 *        postalCode: string, example "110001"
 *        lat: number, example 28.6139
 *        lng: number, example 77.2090
 *      }
 *      scheduledAt: timestamp, example new Date()
 *      status: string, example "requested"
 *      totalAmount: number, example 4500
 *      paymentStatus: string, example "pending"
 *      providerLocation: geopoint, example admin.firestore.GeoPoint(28.6140, 77.2095)
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 4. parts_catalog — available parts with prices
 *    Document ID: partId
 *    Fields:
 *      partId: string, example "part_001"
 *      name: string, example "Copper Wire 2.5mm"
 *      description: string, example "High quality insulated copper wire"
 *      category: string, example "electrical"
 *      price: number, example 120.0
 *      stock: number, example 100
 *      imageUrl: string, example "https://..."
 *      approved: boolean, example true
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 5. parts_requests — parts approval requests
 *    Document ID: auto-generated
 *    Fields:
 *      bookingId: string, example "booking_789"
 *      providerId: string, example "uid_provider_456"
 *      customerId: string, example "uid_customer_123"
 *      parts: array<object> [
 *        {
 *          partId: string, example "part_001",
 *          name: string, example "Copper Wire 2.5mm",
 *          quantity: number, example 2,
 *          price: number, example 120.0
 *        }
 *      ]
 *      status: string, example "pending"
 *      requestedAt: timestamp, example new Date()
 *      approvedAt: timestamp, example new Date()
 *      notes: string, example "Need these parts before arrival"
 *
 * 6. transactions — payment records
 *    Document ID: transactionId
 *    Fields:
 *      bookingId: string, example "booking_789"
 *      userId: string, example "uid_customer_123"
 *      providerId: string, example "uid_provider_456"
 *      amount: number, example 4500
 *      currency: string, example "INR"
 *      paymentMethod: string, example "razorpay"
 *      razorpayOrderId: string, example "order_ABC123"
 *      razorpayPaymentId: string, example "pay_DEF456"
 *      status: string, example "paid"
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 7. reviews — ratings and reviews
 *    Document ID: auto-generated
 *    Fields:
 *      bookingId: string, example "booking_789"
 *      providerId: string, example "uid_provider_456"
 *      customerId: string, example "uid_customer_123"
 *      rating: number, example 4.9
 *      comment: string, example "Excellent service and fast response"
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 8. notifications — push notification logs
 *    Document ID: auto-generated
 *    Fields:
 *      userId: string, example "uid_customer_123"
 *      title: string, example "Booking confirmed"
 *      body: string, example "Your AC technician is on the way."
 *      data: object, example { bookingId: "booking_789" }
 *      platform: string, example "android"
 *      sentAt: timestamp, example new Date()
 *      delivered: boolean, example true
 *      response: object, example { success: true }
 *
 * 9. chat_sessions — FixBot chat history
 *    Document ID: sessionId
 *    Fields:
 *      userId: string, example "uid_customer_123"
 *      messages: array<object> [
 *        {
 *          sender: string, example "user",
 *          text: string, example "My AC is leaking.",
 *          timestamp: timestamp, example new Date()
 *        },
 *        {
 *          sender: string, example "bot",
 *          text: string, example "Please describe the issue in more detail.",
 *          timestamp: timestamp, example new Date()
 *        }
 *      ]
 *      createdAt: timestamp, example new Date()
 *      updatedAt: timestamp, example new Date()
 *
 * 10. admin_settings — app configuration
 *     Document ID: settingKey
 *     Fields:
 *       key: string, example "standard_service_fee"
 *       value: object, example { amount: 150, currency: "INR" }
 *       description: string, example "Base service charge for every booking"
 *       updatedAt: timestamp, example new Date()
 */

module.exports = { admin, db, auth, storage };
