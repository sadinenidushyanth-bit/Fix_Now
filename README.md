# FixNow Backend

Backend for FixNow: on-demand home services platform.

## Tech Stack
- Node.js + Express.js
- Firebase Firestore
- Firebase Auth (OTP login)
- Socket.io for real-time tracking
- Razorpay for payments
- Firebase Cloud Messaging (FCM)
- Claude AI API for chatbot
- Firebase Cloud Functions hosting

## Structure
- `functions/` - Firebase Cloud Functions source
- `functions/src/` - application source code
- `firebase.json` - Firebase project config

## Setup
1. Install dependencies:
   ```bash
   cd functions
   npm install
   ```
2. Configure environment variables in `functions/.env`.
3. Deploy:
   ```bash
   firebase deploy --only functions
   ```

## Notes
- Use Firebase Auth on the mobile app for OTP login.
- Verify every request using Firebase ID Tokens.
- Store only minimal service and booking data in Firestore.
- Use server-side validation for all API inputs.
