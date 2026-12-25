const mongoose = require('mongoose');

const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const primaryURI = process.env.MONGO_URI && process.env.MONGO_URI.trim() !== ''
    ? process.env.MONGO_URI.trim()
    : null;
  const localURI = 'mongodb://127.0.0.1:27017/artisans_corner';

  if (isProduction && !primaryURI) {
    throw new Error('MONGO_URI environment variable is required in production.');
  }

  try {
    const conn = await mongoose.connect(
      primaryURI || localURI,
      {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        serverSelectionTimeoutMS: 5000,
      }
    );
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (primaryErr) {
    console.error(`❌ MongoDB primary connection error: ${primaryErr.message}`);

    if (isProduction) {
      throw primaryErr;
    }

    console.warn('⚠️ Falling back to local MongoDB (127.0.0.1:27017/artisans_corner) for local development...');
    const conn = await mongoose.connect(localURI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`MongoDB Connected (Local Fallback): ${conn.connection.host}`);
  }

  // Auto-seed database if empty
  try {
    const seedDB = require('../seeder');
    await seedDB(true);
  } catch (seedErr) {
    console.log('Seeder check notice:', seedErr.message);
  }
};

module.exports = connectDB;
