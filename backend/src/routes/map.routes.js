const express = require('express');
const router = express.Router();
const https = require('https');
const { getMapData } = require('../controllers/map.controller');

// ── In-memory geocode cache (TTL: 24 hours) ──────────────────────────────────
const geocodeCache = new Map(); // key: "lat,lng" → { name, expiresAt }
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function getCached(key) {
    const entry = geocodeCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) { geocodeCache.delete(key); return null; }
    return entry.name;
}

function setCache(key, name) {
    geocodeCache.set(key, { name, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Core Nominatim call — shared by both endpoints
function nominatimReverse(lat, lng) {
    return new Promise((resolve) => {
        const key = `${parseFloat(lat).toFixed(5)},${parseFloat(lng).toFixed(5)}`;
        const cached = getCached(key);
        if (cached) return resolve(cached);

        const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=en`;
        const options = {
            headers: {
                'User-Agent': 'GovDMS-DisasterManagement/1.0 (contact@govdms.local)',
                'Accept': 'application/json'
            }
        };

        https.get(url, options, (apiRes) => {
            let data = '';
            apiRes.on('data', chunk => data += chunk);
            apiRes.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    const a = json.address || {};
                    const name = a.city || a.town || a.village || a.county
                        || a.state_district || a.state
                        || json.display_name?.split(',')[0]
                        || `${parseFloat(lat).toFixed(4)}, ${parseFloat(lng).toFixed(4)}`;
                    setCache(key, name);
                    resolve(name);
                } catch {
                    resolve(`${parseFloat(lat).toFixed(4)}, ${parseFloat(lng).toFixed(4)}`);
                }
            });
        }).on('error', () => {
            resolve(`${parseFloat(lat).toFixed(4)}, ${parseFloat(lng).toFixed(4)}`);
        });
    });
}

// Export for use in map.controller.js
module.exports.nominatimReverse = nominatimReverse;

// Public - anyone can see the map
router.get('/data', getMapData);

// ── Single reverse-geocode (GET /api/map/reverse-geocode?lat=&lng=) ──────────
router.get('/reverse-geocode', async (req, res) => {
    const { lat, lng } = req.query;
    if (!lat || !lng) {
        return res.status(400).json({ success: false, message: 'lat and lng are required' });
    }
    const placeName = await nominatimReverse(lat, lng);
    res.json({ success: true, placeName });
});

// ── Batch reverse-geocode (POST /api/map/reverse-geocode-batch) ──────────────
// Body: { coords: [{ lat, lng, id }, ...] }  (max 50 per request)
// Returns: { results: { id: placeName, ... } }
router.post('/reverse-geocode-batch', async (req, res) => {
    const { coords } = req.body;
    if (!Array.isArray(coords) || coords.length === 0) {
        return res.status(400).json({ success: false, message: 'coords array is required' });
    }

    const limited = coords.slice(0, 50);

    // Deduplicate by rounded key so we don't call Nominatim twice for same location
    const keyMap = new Map(); // key → [ids]
    limited.forEach(({ lat, lng, id }) => {
        const key = `${parseFloat(lat).toFixed(5)},${parseFloat(lng).toFixed(5)}`;
        if (!keyMap.has(key)) keyMap.set(key, { lat, lng, ids: [] });
        keyMap.get(key).ids.push(id);
    });

    // Resolve all unique coords — cached ones return instantly, others call Nominatim
    // Nominatim rate limit: 1 req/sec. Stagger non-cached calls by 1100ms each.
    const results = {};
    let delay = 0;

    await Promise.all(
        Array.from(keyMap.entries()).map(([key, { lat, lng, ids }]) => {
            const cached = getCached(key);
            if (cached) {
                ids.forEach(id => { results[id] = cached; });
                return Promise.resolve();
            }
            // Stagger uncached calls
            const wait = delay;
            delay += 1100;
            return new Promise(resolve => setTimeout(resolve, wait))
                .then(() => nominatimReverse(lat, lng))
                .then(name => { ids.forEach(id => { results[id] = name; }); });
        })
    );

    res.json({ success: true, results });
});

module.exports = router;
