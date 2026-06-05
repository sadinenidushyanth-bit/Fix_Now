# FixNow Backend

FixNow is an on-demand home services backend built with Node.js, Express, Firebase, Socket.io, and Razorpay.
This service powers customer, provider, and admin experiences for booking, real-time tracking, parts approvals, AI chat, payments, and notifications.

## Features

- Express.js REST API with JWT authentication
- Firebase Firestore for data storage and Firebase Admin SDK integration
- Socket.io real-time booking tracking and provider location updates
- Firebase Cloud Messaging (FCM) notification service
- Razorpay payment order creation and signature verification
- Parts approval workflow with customer/provider interaction
- FixBot AI chatbot integration
- Admin dashboard APIs for metrics, provider review, payouts, complaints, settings, and analytics
- Security middleware: Helmet, CORS, logging, rate limiting, validation

## Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd Fix_Now/fixnow-backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file from `.env.example` and fill in the required values.

## Environment Variables

Copy `.env.example` to `.env` and configure the values for your project.

Required environment variables:

- `PORT` - Express server port
- `NODE_ENV` - `development` or `production`
- `FIREBASE_SERVICE_ACCOUNT_JSON` - Firebase Admin JSON payload as a string
- `FIREBASE_STORAGE_BUCKET` - Firebase storage bucket URL
- `GOOGLE_MAPS_API_KEY` - Google Maps API key for distance and ETA calculations
- `RAZORPAY_KEY_ID` - Razorpay API key ID
- `RAZORPAY_KEY_SECRET` - Razorpay API key secret
- `CLAUDE_API_KEY` - Claude AI API key for FixBot
- `FCM_SERVER_KEY` - Firebase Cloud Messaging server key
- `JWT_SECRET` - JWT secret used for socket and REST authentication
- `MSG91_API_KEY` - MSG91 API key for SMS OTP delivery
- `MSG91_SENDER_ID` - MSG91 SMS sender ID
- `MSG91_ROUTE` - MSG91 route configuration
- `CORS_ALLOWED_ORIGINS` - Comma-separated origins for API CORS
- `FRONTEND_URL` - Primary frontend URL for allowed origin configuration
- `SOCKET_IO_PATH` - Socket.io path (default: `/socket.io`)
- `SOCKET_IO_CORS_ORIGINS` - Comma-separated permitted socket origins
- `SOCKET_IO_PING_INTERVAL` - Socket.io ping interval in ms
- `SOCKET_IO_PING_TIMEOUT` - Socket.io ping timeout in ms
- `SOCKET_IO_MAX_HTTP_BUFFER_SIZE` - Socket.io max payload buffer size

## API Summary

### Authentication
- `POST /api/auth/send-otp` — Send OTP to customer phone
- `POST /api/auth/verify-otp` — Verify OTP and issue JWT
- `GET /api/auth/profile` — Fetch authenticated user profile

### Bookings
- `POST /api/bookings` — Create new booking
- `GET /api/bookings` — List bookings
- `GET /api/bookings/:bookingId` — Booking details
- `POST /api/bookings/:bookingId/accept` — Provider accepts booking
- `POST /api/bookings/:bookingId/complete` — Complete booking with OTP
- `POST /api/bookings/:bookingId/cancel` — Cancel booking

### Parts
- `GET /api/parts/catalog` — Get parts catalog
- `POST /api/parts/catalog` — Add new part (admin)
- `POST /api/parts/request` — Provider requests parts
- `POST /api/parts/approve` — Customer approves or declines parts
- `POST /api/parts/upload-receipt` — Upload part receipt
- `GET /api/parts/history/:customerId` — Customer part request history
- `GET /api/parts/admin/flagged` — Review flagged parts (admin)

### Payments
- `POST /api/payments/order` — Create Razorpay order
- `POST /api/payments/verify` — Verify Razorpay payment signature
- `POST /api/payments/refund` — Request a refund

### Chat / FixBot
- `POST /api/chat/message` — Send message to FixBot
- `POST /api/chat/new-session` — Create new chat session
- `GET /api/chat/history/:session_id` — Get chat history

### Admin
- `GET /api/admin/dashboard` — Admin overview metrics
- `GET /api/admin/customers` — Customer search/list
- `GET /api/admin/providers` — Provider listing/filtering
- `POST /api/admin/providers/:provider_id/verify` — Verify provider
- `POST /api/admin/providers/:provider_id/suspend` — Suspend provider
- `POST /api/admin/providers/:provider_id/activate` — Activate provider
- `GET /api/admin/bookings` — Booking list
- `GET /api/admin/bookings/:booking_id` — Booking details
- `POST /api/admin/bookings/:booking_id/intervene` — Admin booking action
- `GET /api/admin/parts/catalog` — Admin parts catalog
- `POST /api/admin/parts/catalog` — Add/update part
- `DELETE /api/admin/parts/catalog/:part_id` — Delete part
- `GET /api/admin/parts/flagged` — Flagged parts review
- `POST /api/admin/parts/flagged/:flagged_id/action` — Action on flagged part
- `GET /api/admin/revenue` — Revenue analytics
- `GET /api/admin/provider-payouts` — Payout list
- `POST /api/admin/provider-payouts/approve-bulk` — Approve payouts in bulk
- `POST /api/admin/provider-payouts/:payout_id/approve` — Approve payout
- `GET /api/admin/complaints` — Complaint management
- `POST /api/admin/complaints/:complaint_id/assign` — Assign complaint
- `POST /api/admin/complaints/:complaint_id/resolve` — Resolve complaint
- `GET /api/admin/settings` — Get admin settings
- `POST /api/admin/settings` — Update admin settings
- `GET /api/admin/analytics/service-distribution` — Service distribution data
- `GET /api/admin/analytics/revenue-trend` — Revenue trend data
- `GET /api/admin/analytics/provider-performance` — Provider performance analytics

## Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the backend:
   ```bash
   npm run dev
   ```

3. Open the health check:
   ```bash
   curl http://localhost:4000/health
   ```

## Deploying to Firebase Functions

This backend is built as an Express app. To deploy it to Firebase Functions, you can:

1. Export the Express app from `index.js` or a dedicated function file.
2. Create a Firebase Function that wraps the Express app:
   ```js
   const functions = require('firebase-functions');
   const { app } = require('./index');
   exports.api = functions.https.onRequest(app);
   ```
3. Ensure your Firebase project is configured with the correct service account, environment variables, and Firestore settings.
4. Deploy using:
   ```bash
   firebase deploy --only functions
   ```

> Note: For production deployments, Firebase Cloud Run or another container platform may be preferable for complete control over Socket.io and long-lived connections.
