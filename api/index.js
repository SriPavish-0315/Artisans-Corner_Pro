const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '../server/.env') });

const connectDB = require('../server/config/db');
const corsOptions = require('../server/config/corsOptions');
const { handleStripeWebhook } = require('../server/controllers/paymentController');
const authRoutes = require('../server/routes/authRoutes');
const storeRoutes = require('../server/routes/storeRoutes');
const productRoutes = require('../server/routes/productRoutes');
const orderRoutes = require('../server/routes/orderRoutes');
const reviewRoutes = require('../server/routes/reviewRoutes');
const adminRoutes = require('../server/routes/adminRoutes');
const paymentRoutes = require('../server/routes/paymentRoutes');
const uploadRoutes = require('../server/routes/uploadRoutes');

const app = express();

let dbConnectionPromise = null;
const ensureDbConnected = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState === 1) {
      return next();
    }
    if (!dbConnectionPromise) {
      dbConnectionPromise = connectDB();
    }
    await dbConnectionPromise;
    next();
  } catch (err) {
    dbConnectionPromise = null;
    res.status(503).json({ success: false, message: 'Database unavailable.' });
  }
};

app.use(cors(corsOptions));

// Health endpoint reports service & DB status without failing when DB is unreachable
app.get('/api/health', async (req, res) => {
  let dbState = mongoose.connection.readyState;
  if (dbState !== 1) {
    try {
      if (!dbConnectionPromise) {
        dbConnectionPromise = connectDB();
      }
      await dbConnectionPromise;
      dbState = mongoose.connection.readyState;
    } catch (err) {
      dbConnectionPromise = null;
    }
  }
  const dbConnected = dbState === 1;
  res.status(dbConnected ? 200 : 503).json({
    status: dbConnected ? 'UP' : 'DEGRADED',
    database: dbConnected ? 'connected' : 'disconnected',
    timestamp: new Date(),
    service: "Artisan's Corner Vercel Serverless API"
  });
});

// Stripe Webhook requires raw request body before express.json()
app.post('/api/payment/webhook', ensureDbConnected, express.raw({ type: 'application/json' }), handleStripeWebhook);

app.use(express.json());
app.use('/api', ensureDbConnected);

app.use('/api/auth', authRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/upload', uploadRoutes);

module.exports = app;
