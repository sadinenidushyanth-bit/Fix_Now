const axios = require('axios');

const getDistanceMatrix = async ({ origin, destination }) => {
  const response = await axios.get('https://maps.googleapis.com/maps/api/distancematrix/json', {
    params: {
      origins: origin,
      destinations: destination,
      key: process.env.GOOGLE_MAPS_API_KEY,
      mode: 'driving'
    }
  });
  return response.data;
};

module.exports = { getDistanceMatrix };
