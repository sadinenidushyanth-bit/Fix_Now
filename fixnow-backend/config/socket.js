const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { db, admin } = require('./firebase');
const { getDistanceMatrix } = require('../services/location.service');

// Basic helpers for validation
const isString = (v) => typeof v === 'string' && v.trim().length > 0;
const isValidLat = (n) => typeof n === 'number' && isFinite(n) && n >= -90 && n <= 90;
const isValidLng = (n) => typeof n === 'number' && isFinite(n) && n >= -180 && n <= 180;

// authenticate: prefer Firebase ID tokens when enabled, fallback to JWT secret
const authenticateSocket = async (socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;

  if (!token) return next(new Error('Authentication token required'));

  try {
    if (process.env.SOCKET_USE_FIREBASE === 'true') {
      const decoded = await admin.auth().verifyIdToken(token);
      socket.user = { uid: decoded.uid, role: decoded.role || 'user', firebase: true };
      return next();
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    socket.user = { uid: decoded.uid, role: decoded.role || 'user', firebase: false };
    return next();
  } catch (err) {
    console.error('Socket authentication failed:', err && err.message ? err.message : err);
    return next(new Error('Invalid authentication token'));
  }
};

/**
 * Helper to calculate ETA using Google Distance Matrix and emit to the room.
 */
const calculateAndEmitETA = async (socket, room, origin, destination, bookingId) => {
  try {
    const result = await getDistanceMatrix({ origin: `${origin.lat},${origin.lng}`, destination });

    if (result?.rows?.[0]?.elements?.[0]) {
      const element = result.rows[0].elements[0];
      const distance = element.distance?.text;
      const duration = element.duration?.text;
      const durationValue = element.duration?.value;

      const eta = new Date(Date.now() + durationValue * 1000);

      socket.to(room).emit('booking:eta-update', { bookingId, distance, duration, eta, timestamp: new Date() });

      await db.collection('tracking').doc(bookingId).update({ distance, duration, eta });
      console.info(`ETA calculated for booking ${bookingId}: ${distance}, ${duration}`);
    }
  } catch (error) {
    console.error('ETA calculation error:', error && error.message ? error.message : error);
  }
};

const initSocket = (server) => {
  const allowedOrigins = (process.env.SOCKET_IO_CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

  const io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        // If no origin (native clients), allow if explicitly enabled
        if (!origin && process.env.SOCKET_ALLOW_NO_ORIGIN === 'true') return callback(null, true);
        if (allowedOrigins.length === 0 || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return callback(null, true);
        console.warn('Blocked socket origin:', origin);
        return callback(new Error('Origin not allowed by CORS'));
      },
      methods: ['GET', 'POST'],
      credentials: false
    },
    path: process.env.SOCKET_IO_PATH || '/socket.io',
    pingInterval: parseInt(process.env.SOCKET_IO_PING_INTERVAL || '25000', 10),
    pingTimeout: parseInt(process.env.SOCKET_IO_PING_TIMEOUT || '60000', 10),
    maxHttpBufferSize: parseInt(process.env.SOCKET_IO_MAX_HTTP_BUFFER_SIZE || '1048576', 10),
    transports: ['websocket'],
    allowRequest: (req, callback) => callback(null, true)
  });

  // Optional Redis adapter for horizontal scaling
  if (process.env.REDIS_URL) {
    try {
      // require only when needed
      // eslint-disable-next-line global-require
      const { createAdapter } = require('@socket.io/redis-adapter');
      const { createClient } = require('redis');
      const pubClient = createClient({ url: process.env.REDIS_URL });
      const subClient = pubClient.duplicate();
      Promise.all([pubClient.connect(), subClient.connect()])
        .then(() => io.adapter(createAdapter(pubClient, subClient)))
        .catch((err) => console.error('Redis adapter connect error:', err));
    } catch (err) {
      console.warn('Redis adapter not configured (missing package?):', err && err.message);
    }
  }

  io.use(authenticateSocket);

  // Simple in-memory rate limiting per socket (production should use shared store)
  const socketLimits = new Map();
  const RATE_WINDOW_MS = parseInt(process.env.SOCKET_RATE_WINDOW_MS || '60000', 10); // 1 minute
  const MAX_EVENTS_PER_WINDOW = parseInt(process.env.SOCKET_MAX_EVENTS_PER_WINDOW || '120', 10);

  io.use((socket, next) => {
    // per-packet middleware to count messages
    socket.use((packet, nextPacket) => {
      try {
        const now = Date.now();
        const key = socket.id;
        let state = socketLimits.get(key);
        if (!state || now > state.resetAt) {
          state = { count: 0, resetAt: now + RATE_WINDOW_MS };
        }
        state.count += 1;
        socketLimits.set(key, state);

        if (state.count > MAX_EVENTS_PER_WINDOW) {
          console.warn(`Rate limit exceeded for socket ${socket.id}`);
          socket.emit('error', { code: 'rate_limit', message: 'Rate limit exceeded' });
          return socket.disconnect(true);
        }

        // basic packet size check
        const payload = packet[1];
        if (payload && JSON.stringify(payload).length > (parseInt(process.env.SOCKET_MAX_PAYLOAD_SIZE || '10000', 10))) {
          console.warn(`Payload too large from ${socket.id}`);
          return socket.disconnect(true);
        }

        return nextPacket();
      } catch (err) {
        return nextPacket(err);
      }
    });

    return next();
  });

  const providerLocations = {};
  const customerTracking = {};

  io.on('connection', (socket) => {
    const safeUserId = socket.user && socket.user.uid ? socket.user.uid : 'unknown';
    console.info(`Socket connected: ${socket.id} (User: ${safeUserId})`);

    socket.emit('connected', { message: 'Connected to FixNow tracking server' });

    socket.on('provider:online', async (data) => {
      try {
        const providerId = isString(data && data.providerId) ? data.providerId : null;
        const lat = Number(data && data.lat);
        const lng = Number(data && data.lng);

        if (!providerId || !isValidLat(lat) || !isValidLng(lng)) {
          return socket.emit('error', { message: 'Invalid provider online payload' });
        }

        providerLocations[providerId] = {
          lat,
          lng,
          socketId: socket.id,
          lastUpdate: new Date()
        };

        await db.collection('providers').doc(providerId).update({
          status: 'available',
          location: new admin.firestore.GeoPoint(lat, lng),
          onlineAt: new Date()
        });

        socket.emit('provider:online-confirmed', { status: 'online' });
        console.info(`Provider ${providerId} is now online`);
      } catch (error) {
        console.error('Provider online error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to mark as online' });
      }
    });

    socket.on('provider:offline', async (data) => {
      try {
        const providerId = isString(data && data.providerId) ? data.providerId : null;
        if (!providerId) return socket.emit('error', { message: 'Invalid provider offline payload' });

        if (providerLocations[providerId]) delete providerLocations[providerId];

        await db.collection('providers').doc(providerId).update({ status: 'offline', offlineAt: new Date() });

        socket.emit('provider:offline-confirmed', { status: 'offline' });
        console.info(`Provider ${providerId} is now offline`);
      } catch (error) {
        console.error('Provider offline error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to mark as offline' });
      }
    });

    socket.on('provider:location-update', async (data) => {
      try {
        const providerId = isString(data && data.providerId) ? data.providerId : null;
        const bookingId = isString(data && data.bookingId) ? data.bookingId : null;
        const lat = Number(data && data.lat);
        const lng = Number(data && data.lng);

        if (!providerId || !bookingId || !isValidLat(lat) || !isValidLng(lng)) {
          return socket.emit('error', { message: 'Missing or invalid required fields' });
        }

        providerLocations[providerId] = { lat, lng, socketId: socket.id, lastUpdate: new Date(), bookingId };

        await db.collection('tracking').doc(bookingId).set(
          { providerId, location: new admin.firestore.GeoPoint(lat, lng), updatedAt: new Date() },
          { merge: true }
        );

        const bookingRoom = `booking:${bookingId}`;
        socket.to(bookingRoom).emit('provider:location', { providerId, bookingId, lat, lng, timestamp: new Date() });

        const bookingSnap = await db.collection('bookings').doc(bookingId).get();
        if (bookingSnap.exists && bookingSnap.data().address) {
          const destination = bookingSnap.data().address;
          calculateAndEmitETA(socket, bookingRoom, { lat, lng }, destination, bookingId);
        }
      } catch (error) {
        console.error('Location update error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to update location' });
      }
    });

    socket.on('customer:track-booking', async (data) => {
      try {
        const customerId = isString(data && data.customerId) ? data.customerId : null;
        const bookingId = isString(data && data.bookingId) ? data.bookingId : null;
        if (!customerId || !bookingId) return socket.emit('error', { message: 'Invalid tracking payload' });

        const bookingRoom = `booking:${bookingId}`;
        socket.join(bookingRoom);

        if (!customerTracking[bookingId]) customerTracking[bookingId] = new Set();
        customerTracking[bookingId].add(customerId);

        const tracking = await db.collection('tracking').doc(bookingId).get();
        if (tracking.exists) {
          const trackingData = tracking.data();
          // firestore GeoPoint fields are stored as objects
          const geo = trackingData.location || {};
          socket.emit('provider:location', {
            providerId: trackingData.providerId,
            bookingId,
            lat: geo._latitude || geo.latitude,
            lng: geo._longitude || geo.longitude,
            timestamp: trackingData.updatedAt
          });
        }

        socket.emit('customer:tracking-started', { bookingId, message: 'You are now tracking the provider' });
        console.info(`Customer ${customerId} started tracking booking ${bookingId}`);
      } catch (error) {
        console.error('Tracking start error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to start tracking' });
      }
    });

    socket.on('customer:cancel-tracking', (data) => {
      try {
        const customerId = isString(data && data.customerId) ? data.customerId : null;
        const bookingId = isString(data && data.bookingId) ? data.bookingId : null;
        if (!customerId || !bookingId) return socket.emit('error', { message: 'Invalid cancel payload' });

        const bookingRoom = `booking:${bookingId}`;
        socket.leave(bookingRoom);

        if (customerTracking[bookingId]) {
          customerTracking[bookingId].delete(customerId);
          if (customerTracking[bookingId].size === 0) delete customerTracking[bookingId];
        }

        socket.emit('customer:tracking-stopped', { bookingId, message: 'Tracking stopped' });
        console.info(`Customer ${customerId} stopped tracking booking ${bookingId}`);
      } catch (error) {
        console.error('Tracking stop error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to stop tracking' });
      }
    });

    socket.on('booking:status-change', async (data) => {
      try {
        const bookingId = isString(data && data.bookingId) ? data.bookingId : null;
        const status = isString(data && data.status) ? data.status : null;
        if (!bookingId || !status) return socket.emit('error', { message: 'Invalid status change payload' });

        const bookingRoom = `booking:${bookingId}`;
        io.to(bookingRoom).emit('booking:status-changed', { bookingId, status, timestamp: new Date() });
        console.info(`Booking ${bookingId} status changed to ${status}`);
      } catch (error) {
        console.error('Status change error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to emit status change' });
      }
    });

    socket.on('parts:approval-request', async (data) => {
      try {
        const bookingId = isString(data && data.bookingId) ? data.bookingId : null;
        const partsRequestId = isString(data && data.partsRequestId) ? data.partsRequestId : null;
        const totalPrice = Number(data && data.totalPrice);
        if (!bookingId || !partsRequestId || Number.isNaN(totalPrice)) return socket.emit('error', { message: 'Invalid parts request payload' });

        // broadcast to interested clients in the booking room
        const bookingRoom = `booking:${bookingId}`;
        io.to(bookingRoom).emit('parts:approval-needed', { bookingId, partsRequestId, totalPrice, message: 'Provider has requested parts approval', timestamp: new Date() });
        console.info(`Parts approval request sent for booking ${bookingId}`);
      } catch (error) {
        console.error('Parts approval error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to send approval request' });
      }
    });

    socket.on('booking:provider-arrived', async (data) => {
      try {
        const bookingId = isString(data && data.bookingId) ? data.bookingId : null;
        const providerId = isString(data && data.providerId) ? data.providerId : null;
        if (!bookingId || !providerId) return socket.emit('error', { message: 'Invalid provider arrived payload' });

        const bookingRoom = `booking:${bookingId}`;
        io.to(bookingRoom).emit('booking:provider-arrived', { bookingId, providerId, message: 'Your service provider has arrived', timestamp: new Date() });
        console.info(`Provider ${providerId} arrived for booking ${bookingId}`);
      } catch (error) {
        console.error('Provider arrival error:', error && error.message ? error.message : error);
        socket.emit('error', { message: 'Failed to emit arrival notification' });
      }
    });

    socket.on('disconnect', async () => {
      try {
        const providerId = socket.user && socket.user.uid ? socket.user.uid : null;

        for (const [pId, location] of Object.entries(providerLocations)) {
          if (location.socketId === socket.id) {
            await db.collection('providers').doc(pId).update({ status: 'offline', offlineAt: new Date() });
            delete providerLocations[pId];
          }
        }

        console.info(`Socket disconnected: ${socket.id} (User: ${providerId})`);
      } catch (error) {
        console.error('Disconnect cleanup error:', error && error.message ? error.message : error);
      }
    });
  });

  const calculateAndEmitETA = async (socket, room, origin, destination, bookingId) => {
    try {
      const result = await getDistanceMatrix({ origin: `${origin.lat},${origin.lng}`, destination });

      if (result?.rows?.[0]?.elements?.[0]) {
        const element = result.rows[0].elements[0];
        const distance = element.distance?.text;
        const duration = element.duration?.text;
        const durationValue = element.duration?.value;

        const eta = new Date(Date.now() + durationValue * 1000);

        socket.to(room).emit('booking:eta-update', { bookingId, distance, duration, eta, timestamp: new Date() });

        await db.collection('tracking').doc(bookingId).update({ distance, duration, eta });
        console.info(`ETA calculated for booking ${bookingId}: ${distance}, ${duration}`);
      }
    } catch (error) {
      console.error('ETA calculation error:', error && error.message ? error.message : error);
    }
  };

  return io;
};

module.exports = { initSocket };
