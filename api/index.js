const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../server/.env') });

const connectDB = require('../server/config/db');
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
    if (!dbConnectionPromise) {
      dbConnectionPromise = connectDB();
    }
    await dbConnectionPromise;
    next();
  } catch (err) {
    dbConnectionPromise = null;
    res.status(500).json({ success: false, message: 'Database connection failed.' });
  }
};

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use('/api', ensureDbConnected);

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'UP', timestamp: new Date(), service: "Artisan's Corner Vercel Serverless API" });
});

app.use('/api/auth', authRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/upload', uploadRoutes);

module.exports = app;
