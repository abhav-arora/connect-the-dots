require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const healthRouter   = require('./routes/health');
const metadataRouter = require('./routes/metadata');
const filesRouter    = require('./routes/files');

const app  = express();
const PORT = process.env.PORT || 5000;

// ── Middleware ───────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Trust Traefik's X-Forwarded-* headers
app.set('trust proxy', 1);

// ── Routes ───────────────────────────────────────────────────────
app.use('/api', healthRouter);
app.use('/api', metadataRouter);
app.use('/api', filesRouter);

// ── Global error handler ─────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

// ── MongoDB — tuned for high concurrency ─────────────────────────
const MONGO_URI = process.env.MONGO_URI || 'mongodb://mongo:27017/ctd';

mongoose
  .connect(MONGO_URI, {
    maxPoolSize: 50,          // up to 50 concurrent DB connections per replica
    minPoolSize: 5,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  })
  .then(() => {
    console.log(`[${process.env.HOSTNAME}] Connected to MongoDB`);
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[${process.env.HOSTNAME}] Backend API running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });
