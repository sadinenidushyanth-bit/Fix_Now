const axios = require('axios');
const { db } = require('../config/firebase');
const { sendFCMNotification } = require('./notification.service');

const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

// Scoring weights (total = 100)
const SCORING_WEIGHTS = {
  distance: 0.40,      // 40%
  rating: 0.25,        // 25%
  availability: 0.20,  // 20%
  experience: 0.10,    // 10%
  responseRate: 0.05   // 5%
};

// Search parameters
const INITIAL_RADIUS_KM = 10;
const EXPANDED_RADIUS_KM = 20;
const TOP_PROVIDERS_TO_NOTIFY = 3;
const FIRST_TIMEOUT_MS = 3 * 60 * 1000;  // 3 minutes
const SECOND_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Get surge pricing multiplier based on time and day
 */
function getSurgePricing() {
  const now = new Date();
  const hours = now.getHours();
  const day = now.getDay();

  let multiplier = 1.0;

  // Day of week
  if (day === 0) multiplier *= 1.1; // Sunday

  // Time of day
  if (hours >= 8 && hours < 10) multiplier *= 1.2;      // Morning 8-10am
  else if (hours >= 18 && hours < 20) multiplier *= 1.2; // Evening 6-8pm
  else if (hours >= 22) multiplier *= 1.5;               // Late night 10pm+

  return Math.max(multiplier, 1.0); // Min 1.0x
}

/**
 * Calculate distance using Google Maps Distance Matrix API
 * Returns distance in kilometers
 */
async function calculateDistance(origin, destination) {
  try {
    const response = await axios.get('https://maps.googleapis.com/maps/api/distancematrix/json', {
      params: {
        origins: `${origin.latitude},${origin.longitude}`,
        destinations: `${destination.latitude},${destination.longitude}`,
        key: GOOGLE_MAPS_API_KEY,
        units: 'metric'
      }
    });

    if (response.data.rows[0].elements[0].status === 'OK') {
      const distanceMeters = response.data.rows[0].elements[0].distance.value;
      return distanceMeters / 1000; // Convert to km
    }
  } catch (error) {
    console.error('Distance calculation error:', error.message);
  }

  return Infinity; // Return infinite distance on error
}

/**
 * Calculate distance score (0-100)
 * Closer = higher score
 * Max distance: 10km
 */
function calculateDistanceScore(distanceKm, maxDistanceKm = 10) {
  if (distanceKm > maxDistanceKm) return 0;
  return 100 * (1 - distanceKm / maxDistanceKm);
}

/**
 * Calculate rating score (0-100)
 * Min rating: 3.5 (0 score if below)
 * Max rating: 5.0 (100 score)
 */
function calculateRatingScore(rating) {
  const MIN_RATING = 3.5;
  const MAX_RATING = 5.0;

  if (rating < MIN_RATING) return 0;
  return ((rating - MIN_RATING) / (MAX_RATING - MIN_RATING)) * 100;
}

/**
 * Calculate availability score (0-100)
 */
function calculateAvailabilityScore(provider, currentBookings) {
  let score = 100; // Starts at max

  // Online status (essential)
  if (!provider.is_online) return 0;

  // Check for overlapping bookings
  if (currentBookings && currentBookings.length > 0) {
    // Penalize for each active booking
    score -= Math.min(currentBookings.length * 10, 50);
  }

  // Check if provider has any breaks scheduled
  if (provider.scheduled_breaks && provider.scheduled_breaks.length > 0) {
    const now = new Date();
    const nextBreak = provider.scheduled_breaks.find(b => new Date(b.start) > now);
    if (nextBreak && (new Date(nextBreak.start) - now) < 30 * 60 * 1000) { // Within 30 min
      score -= 20;
    }
  }

  return Math.max(score, 0);
}

/**
 * Calculate experience score (0-100)
 */
function calculateExperienceScore(yearsOfExperience, completedJobs) {
  // Years: max 20 years (100 points)
  const yearScore = Math.min(yearsOfExperience, 20) / 20 * 50;

  // Jobs: max 500 jobs (100 points)
  const jobScore = Math.min(completedJobs, 500) / 500 * 50;

  return yearScore + jobScore;
}

/**
 * Calculate response rate score (0-100)
 * Response rate = accepted / total requests
 */
function calculateResponseRateScore(acceptanceRate) {
  // Convert percentage to score (0.8 = 80% acceptance = 80 score)
  return Math.min(acceptanceRate * 100, 100);
}

/**
 * Calculate final weighted score for provider
 */
function calculateProviderScore(provider, distances) {
  const distanceScore = calculateDistanceScore(distances[provider.id] || Infinity);
  const ratingScore = calculateRatingScore(provider.rating || 0);
  const availabilityScore = provider.availabilityScore || 0;
  const experienceScore = calculateExperienceScore(
    provider.years_of_experience || 0,
    provider.completed_jobs || 0
  );
  const responseRateScore = calculateResponseRateScore(provider.acceptance_rate || 0.8);

  const finalScore =
    (distanceScore * SCORING_WEIGHTS.distance) +
    (ratingScore * SCORING_WEIGHTS.rating) +
    (availabilityScore * SCORING_WEIGHTS.availability) +
    (experienceScore * SCORING_WEIGHTS.experience) +
    (responseRateScore * SCORING_WEIGHTS.responseRate);

  return Math.round(finalScore);
}

/**
 * Filter eligible providers
 */
async function filterEligibleProviders(providers, customerLocation, radiusKm = INITIAL_RADIUS_KM) {
  const eligible = [];
  const distances = {};

  for (const provider of providers) {
    // Skip offline providers
    if (!provider.is_online) continue;

    // Calculate actual distance
    const distance = await calculateDistance(
      customerLocation,
      {
        latitude: provider.location?.latitude,
        longitude: provider.location?.longitude
      }
    );

    distances[provider.id] = distance;

    // Filter by radius
    if (distance > radiusKm) continue;

    // Filter by rating
    if ((provider.rating || 0) < 3.5) continue;

    eligible.push({ ...provider, distance });
  }

  return { eligible, distances };
}

/**
 * Get current active bookings for provider (to check scheduling conflicts)
 */
async function getProviderActiveBookings(providerId) {
  const now = new Date();
  const snapshot = await db
    .collection('bookings')
    .where('provider_id', '==', providerId)
    .where('status', 'in', ['accepted', 'arrived'])
    .get();

  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
}

/**
 * Main function: Find best providers for booking
 */
async function findBestProviders(bookingData) {
  try {
    const { service_type, customer_location, booking_id } = bookingData;

    // Get all providers for service type
    const snapshot = await db
      .collection('providers')
      .where('service_type', '==', service_type)
      .where('is_active', '==', true)
      .get();

    const allProviders = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    // Filter eligible providers
    const { eligible, distances } = await filterEligibleProviders(
      allProviders,
      customer_location,
      INITIAL_RADIUS_KM
    );

    // Add availability scores
    for (const provider of eligible) {
      const activeBookings = await getProviderActiveBookings(provider.id);
      provider.availabilityScore = calculateAvailabilityScore(provider, activeBookings);
    }

    // Calculate scores for all eligible providers
    const scored = eligible
      .map(provider => ({
        ...provider,
        score: calculateProviderScore(provider, distances)
      }))
      .filter(p => p.score > 0)
      .sort((a, b) => b.score - a.score);

    // Log matching decision
    await logMatchingDecision(booking_id, service_type, {
      total_providers: allProviders.length,
      eligible_providers: eligible.length,
      top_scores: scored.slice(0, 5).map(p => ({
        id: p.id,
        score: p.score,
        distance: distances[p.id],
        rating: p.rating
      })),
      surge_multiplier: getSurgePricing()
    });

    return scored;
  } catch (error) {
    console.error('Provider matching error:', error);
    throw error;
  }
}

/**
 * Send notifications to top providers and handle timeout logic
 */
async function notifyProvidersSequential(bookingData, topProviders) {
  const { booking_id, customer_id, service_type } = bookingData;

  try {
    // Notify top 3 providers simultaneously
    const batch1 = topProviders.slice(0, TOP_PROVIDERS_TO_NOTIFY);
    const notificationPromises = [];

    for (const provider of batch1) {
      const notificationPromises_inner = sendFCMNotification({
        token: provider.fcm_token,
        title: '🚀 New Booking Request',
        body: `${service_type} service needed in your area`,
        data: {
          type: 'booking_request',
          booking_id: booking_id,
          customer_id: customer_id,
          estimated_earnings: bookingData.estimated_price
        }
      });
      notificationPromises.push(notificationPromises_inner);

      // Create notification record
      await db.collection('notifications').add({
        provider_id: provider.id,
        booking_id: booking_id,
        type: 'booking_request',
        status: 'sent',
        timestamp: new Date(),
        expires_at: new Date(Date.now() + FIRST_TIMEOUT_MS)
      });
    }

    await Promise.all(notificationPromises);

    // Set 3-minute timeout
    setTimeout(() => {
      checkAndNotifyNextBatch(bookingData, topProviders, TOP_PROVIDERS_TO_NOTIFY);
    }, FIRST_TIMEOUT_MS);

    // Set 10-minute timeout for radius expansion
    setTimeout(() => {
      expandSearchRadius(bookingData);
    }, SECOND_TIMEOUT_MS);

  } catch (error) {
    console.error('Notification error:', error);
  }
}

/**
 * Check if booking accepted, if not notify next batch
 */
async function checkAndNotifyNextBatch(bookingData, topProviders, startIndex) {
  const { booking_id } = bookingData;

  const bookingDoc = await db.collection('bookings').doc(booking_id).get();
  const booking = bookingDoc.data();

  // If already accepted, stop notifications
  if (booking.status !== 'pending') {
    return;
  }

  // Notify next 2 providers
  const batch2 = topProviders.slice(startIndex, startIndex + 2);

  for (const provider of batch2) {
    await sendFCMNotification({
      token: provider.fcm_token,
      title: '🚀 Booking: Last Call!',
      body: `${bookingData.service_type} service - be the first to respond!`,
      data: {
        type: 'booking_request_escalated',
        booking_id: booking_id,
        priority: 'high'
      }
    });

    await db.collection('notifications').add({
      provider_id: provider.id,
      booking_id: booking_id,
      type: 'booking_request_escalated',
      status: 'sent',
      timestamp: new Date()
    });
  }
}

/**
 * Expand search radius after 10 minutes
 */
async function expandSearchRadius(bookingData) {
  const { booking_id, customer_location } = bookingData;

  const bookingDoc = await db.collection('bookings').doc(booking_id).get();
  const booking = bookingDoc.data();

  // If still pending, search with expanded radius
  if (booking.status === 'pending') {
    const expandedProviders = await findBestProviders({
      ...bookingData,
      search_radius: EXPANDED_RADIUS_KM
    });

    if (expandedProviders.length > 0) {
      await notifyProvidersSequential(bookingData, expandedProviders.slice(0, 5));
    } else {
      // No providers found - notify customer
      await db.collection('bookings').doc(booking_id).update({
        status: 'no_providers_available',
        next_available: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
        updated_at: new Date()
      });

      // Send notification to customer
      const customerDoc = await db.collection('users').doc(booking.customer_id).get();
      if (customerDoc.data().fcm_token) {
        await sendFCMNotification({
          token: customerDoc.data().fcm_token,
          title: 'No Providers Available',
          body: 'No providers available right now. You will be notified when one is available.',
          data: {
            type: 'booking_no_providers',
            booking_id: booking_id,
            next_available: new Date(Date.now() + 60 * 60 * 1000).toISOString()
          }
        });
      }
    }
  }
}

/**
 * Log matching decision for analysis and A/B testing
 */
async function logMatchingDecision(bookingId, serviceType, matchingData) {
  try {
    await db.collection('matching_logs').add({
      booking_id: bookingId,
      service_type: serviceType,
      timestamp: new Date(),
      algorithm_version: '1.0',
      ...matchingData
    });
  } catch (error) {
    console.error('Failed to log matching decision:', error);
  }
}

/**
 * Calculate final booking price with surge pricing
 */
function calculateFinalPrice(basePrice) {
  const surgeFactor = getSurgePricing();
  return Math.round(basePrice * surgeFactor * 100) / 100;
}

/**
 * Cache provider locations in memory for performance
 */
const providerLocationCache = new Map();

async function updateProviderLocationCache() {
  try {
    const snapshot = await db
      .collection('providers')
      .where('is_online', '==', true)
      .get();

    providerLocationCache.clear();

    snapshot.docs.forEach(doc => {
      const provider = doc.data();
      providerLocationCache.set(doc.id, {
        latitude: provider.location?.latitude,
        longitude: provider.location?.longitude,
        rating: provider.rating,
        is_online: provider.is_online
      });
    });

    console.log(`Updated location cache for ${providerLocationCache.size} providers`);
  } catch (error) {
    console.error('Failed to update provider location cache:', error);
  }
}

// Update cache every 30 seconds
setInterval(updateProviderLocationCache, 30000);

module.exports = {
  findBestProviders,
  notifyProvidersSequential,
  calculateFinalPrice,
  getSurgePricing,
  updateProviderLocationCache,
  calculateDistance,
  logMatchingDecision
};
