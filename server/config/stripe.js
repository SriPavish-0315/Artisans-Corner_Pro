const Stripe = require('stripe');

const getStripe = () => {
  const secretKey = process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim() !== ''
    ? process.env.STRIPE_SECRET_KEY.trim()
    : null;

  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY environment variable is not configured.');
  }

  return Stripe(secretKey);
};

module.exports = getStripe;
