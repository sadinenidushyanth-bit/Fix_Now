const axios = require('axios');
const { claude } = require('../config');

const askClaude = async (message, metadata = {}) => {
  const payload = {
    model: 'claude-3.5-sonic',
    input: message,
    metadata: {
      userId: metadata.userId,
      role: metadata.role
    }
  };

  const response = await axios.post(
    'https://api.claude.ai/v1/chat/completions',
    payload,
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${claude.apiKey}`
      },
      timeout: 15000
    }
  );

  return {
    reply: response.data?.output?.[0]?.content?.[0]?.text || 'Sorry, I could not process that request.'
  };
};

module.exports = { askClaude };
