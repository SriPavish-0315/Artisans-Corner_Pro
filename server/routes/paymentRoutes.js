const express = require('express');
const router = express.Router();
const { createPaymentIntent, confirmPaymentAndCreateOrder, handleStripeWebhook } = require('../controllers/paymentController');
const { protect } = require('../middleware/authMiddleware');

router.post('/create-payment-intent', protect, createPaymentIntent);
router.post('/confirm-order', protect, confirmPaymentAndCreateOrder);
router.post('/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);

module.exports = router;
