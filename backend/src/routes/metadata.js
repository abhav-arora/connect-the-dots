const express  = require('express');
const mongoose = require('mongoose');
const redis    = require('redis');
const router   = express.Router();

// ── Redis client (lazy — won't crash if Redis is temporarily down) ─
let redisClient = null;

async function getRedis() {
    if (redisClient && redisClient.isOpen) return redisClient;
    try {
        redisClient = redis.createClient({ url: process.env.REDIS_URL || 'redis://redis:6379' });
        redisClient.on('error', () => { /* swallow — graceful degradation */ });
        await redisClient.connect();
    } catch {
        redisClient = null;
    }
    return redisClient;
}

const CACHE_KEY = 'metadata:all';
const CACHE_TTL = 30; // seconds

// ── Mongoose schema ───────────────────────────────────────────────
const metadataSchema = new mongoose.Schema(
    {
        title:       { type: String, required: true },
        description: { type: String, required: true },
        filePath:    { type: String, required: true },
    },
    { timestamps: true }
);

// Index for sorted queries on the hottest read path
metadataSchema.index({ createdAt: -1 });

const Metadata = mongoose.model('Metadata', metadataSchema);

// ── POST /api/metadata ────────────────────────────────────────────
router.post('/metadata', async (req, res, next) => {
    try {
        const { title, description, filePath } = req.body;
        if (!title || !description || !filePath) {
            return res.status(400).json({ error: 'title, description, and filePath are required' });
        }
        const doc = await Metadata.create({ title, description, filePath });

        // Invalidate cache on write so next GET is fresh
        const rc = await getRedis();
        if (rc) await rc.del(CACHE_KEY).catch(() => {});

        res.status(201).json(doc);
    } catch (err) {
        next(err);
    }
});

// ── GET /api/metadata ─────────────────────────────────────────────
router.get('/metadata', async (req, res, next) => {
    try {
        // Layer 1: Redis cache
        const rc = await getRedis();
        if (rc) {
            const cached = await rc.get(CACHE_KEY).catch(() => null);
            if (cached) {
                res.setHeader('X-Cache', 'HIT');
                return res.json(JSON.parse(cached));
            }
        }

        // Layer 2: MongoDB
        // Critical Fix: Add limit(50) to avoid fetching the entire database!
        const docs = await Metadata.find().sort({ createdAt: -1 }).limit(50).lean();

        // Store in cache
        if (rc) await rc.setEx(CACHE_KEY, CACHE_TTL, JSON.stringify(docs)).catch(() => {});

        res.setHeader('X-Cache', 'MISS');
        res.json(docs);
    } catch (err) {
        next(err);
    }
});

module.exports = router;
