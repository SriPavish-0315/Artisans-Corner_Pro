const getStripe = require('../config/stripe');
const Order = require('../models/Order');
const { calculateTrustedOrderPricing, applyPaidOrderSideEffects } = require('../utils/orderPricing');

// @desc    Create Stripe PaymentIntent
// @route   POST /api/payment/create-payment-intent
// @access  Private
const createPaymentIntent = async (req, res) => {
  try {
    const stripe = getStripe();
    const { currency = 'usd', items } = req.body;

    const pricing = await calculateTrustedOrderPricing(items, req.user?._id);
    const parsedAmount = Math.round(pricing.totalPrice * 100);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: parsedAmount,
      currency: currency.toLowerCase(),
      automatic_payment_methods: { enabled: true },
      metadata: {
        itemCount: pricing.validatedItems.length,
        buyerId: req.user ? String(req.user._id) : 'guest',
        userEmail: req.user ? req.user.email : 'guest@example.com'
      }
    });

    return res.status(200).json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: pricing.totalPrice,
      currency: currency.toUpperCase()
    });
  } catch (error) {
    console.error('Error creating Stripe PaymentIntent:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to initialize Stripe Payment Intent'
    });
  }
};

// @desc    Confirm Stripe Payment & Create Order
// @route   POST /api/payment/confirm-order
// @access  Private
const confirmPaymentAndCreateOrder = async (req, res) => {
  try {
    const stripe = getStripe();
    const { paymentIntentId, items, shippingAddress, paymentMethod = 'Stripe Credit Card' } = req.body;

    if (!paymentIntentId) {
      return res.status(400).json({
        success: false,
        message: 'PaymentIntent ID is required'
      });
    }

    const existingOrder = await Order.findOne({ 'paymentResult.id': paymentIntentId });
    if (existingOrder) {
      if (existingOrder.buyer && req.user && existingOrder.buyer.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Not authorized to access this order' });
      }
      return res.status(200).json({
        success: true,
        message: 'Order already confirmed for this PaymentIntent.',
        data: {
          orderId: existingOrder._id,
          transactionId: paymentIntentId,
          totalAmount: existingOrder.totalPrice,
          status: 'Paid',
          orderStatus: existingOrder.orderStatus
        }
      });
    }

    const pricing = await calculateTrustedOrderPricing(items, req.user?._id);
    const expectedCents = Math.round(pricing.totalPrice * 100);

    const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (!intent || intent.status !== 'succeeded') {
      return res.status(400).json({
        success: false,
        message: 'Stripe PaymentIntent verification failed'
      });
    }

    if (intent.amount !== expectedCents) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount does not match server-calculated order total.'
      });
    }

    if (intent.metadata?.buyerId && req.user && intent.metadata.buyerId !== 'guest' && intent.metadata.buyerId !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'PaymentIntent ownership mismatch.'
      });
    }

    const newOrder = new Order({
      buyer: req.user._id,
      orderItems: pricing.validatedItems,
      itemsPrice: pricing.itemsPrice,
      platformFee: pricing.platformFee,
      sellerEarnings: pricing.sellerEarnings,
      shippingPrice: pricing.shippingPrice,
      taxPrice: pricing.taxPrice,
      totalPrice: pricing.totalPrice,
      shippingAddress: shippingAddress || {},
      isPaid: true,
      paidAt: Date.now(),
      paymentResult: {
        id: paymentIntentId,
        status: intent.status,
        update_time: new Date().toISOString(),
        email_address: req.user.email
      },
      paymentMethod,
      orderStatus: 'Paid'
    });

    await newOrder.save();
    await applyPaidOrderSideEffects(newOrder);

    return res.status(201).json({
      success: true,
      message: 'Payment confirmed and order created successfully!',
      data: {
        orderId: newOrder._id,
        transactionId: paymentIntentId,
        totalAmount: newOrder.totalPrice,
        status: 'Paid',
        orderStatus: 'Paid'
      }
    });
  } catch (error) {
    console.error('Confirm Order error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to process order creation after Stripe payment'
    });
  }
};

// @desc    Stripe Webhook Handler
// @route   POST /api/payment/webhook
// @access  Public (Stripe signature verified)
const handleStripeWebhook = async (req, res) => {
  const stripe = getStripe();
  const sig = req.headers['stripe-signature'];
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  let event;

  try {
    if (process.env.STRIPE_WEBHOOK_SECRET) {
      event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
    } else if (isProduction) {
      return res.status(500).send('STRIPE_WEBHOOK_SECRET is not configured in production.');
    } else {
      event = Buffer.isBuffer(req.body)
        ? JSON.parse(req.body.toString('utf8'))
        : (typeof req.body === 'string' ? JSON.parse(req.body) : req.body);
    }
  } catch (err) {
    console.error(`Webhook Signature Error: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'payment_intent.succeeded') {
    const paymentIntent = event.data.object;
    const orderId = paymentIntent.metadata?.orderId;

    if (orderId && orderId !== 'N/A') {
      try {
        const order = await Order.findById(orderId);
        if (order && !order.isPaid) {
          order.isPaid = true;
          order.paidAt = Date.now();
          order.orderStatus = 'Paid';
          order.paymentResult = {
            id: paymentIntent.id,
            status: paymentIntent.status,
            update_time: new Date().toISOString()
          };
          await order.save();
          await applyPaidOrderSideEffects(order);
        }
      } catch (e) {
        console.error('Webhook Order Processing Error:', e);
      }
    }
  }

  res.json({ received: true });
};

module.exports = {
  createPaymentIntent,
  confirmPaymentAndCreateOrder,
  handleStripeWebhook
};
