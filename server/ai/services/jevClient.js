const axios = require('axios');
const jevConfig = require('../config/jevConfig');
const { DECISION_SPECS } = require('../schemas/decisionSchemas');

let lastStats = null;

function getLastStats() {
    return lastStats;
}

function resetLastStats() {
    lastStats = null;
}

async function scoreDecisions(userMessage, appContext = {}) {
    const startMs = performance.now();
    lastStats = null;
    try {
        const state = {
            app: 'AeroCast',
            user_message: String(userMessage || '').trim()
        };

        const response = await axios.post(`${jevConfig.baseURL}/decide_many`, {
            state,
            questions: DECISION_SPECS
        }, {
            timeout: jevConfig.timeoutMs,
            headers: { 'Content-Type': 'application/json' }
        });

        const wallMs = performance.now() - startMs;
        const headers = response.headers || {};
        const timeMs = Number(headers['x-jev-time-ms']) || wallMs;
        const tokens = Number(headers['x-jev-tokens']) || 0;
        const tokPerSec = Number(headers['x-jev-tok-s']) || (tokens > 0 && timeMs > 0 ? (tokens / (timeMs / 1000)) : 0);

        lastStats = {
            timeMs,
            wallMs,
            tokens,
            tokPerSec
        };

        return response.data;
    } catch (err) {
        console.warn('[JevClient] Service unavailable or timeout:', err.message);
        return null;
    }
}

module.exports = { scoreDecisions, getLastStats, resetLastStats };
