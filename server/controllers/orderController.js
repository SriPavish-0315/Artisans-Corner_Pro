const getStripe = require('../config/stripe');
const Order = require('../models/Order');
const Store = require('../models/Store');
const { calculateTrustedOrderPricing, applyPaidOrderSideEffects } = require('../utils/orderPricing');

// @desc    Create new order
// @route   POST /api/orders
// @access  Private (Buyer)
const createOrder = async (req, res) => {
  try {
    const { orderItems, shippingAddress, paymentMethod } = req.body;

    const pricing = await calculateTrustedOrderPricing(orderItems, req.user?._id);

    const order = new Order({
      buyer: req.user._id,
      orderItems: pricing.validatedItems,
      shippingAddress,
      paymentMethod: paymentMethod || 'Stripe Credit Card',
      itemsPrice: pricing.itemsPrice,
      platformFee: pricing.platformFee,
      sellerEarnings: pricing.sellerEarnings,
      shippingPrice: pricing.shippingPrice,
      taxPrice: pricing.taxPrice,
      totalPrice: pricing.totalPrice,
      orderStatus: 'Pending',
      isPaid: false
    });

    const createdOrder = await order.save();

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      data: createdOrder
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

// @desc    Create Stripe Payment Intent for Order
// @route   POST /api/orders/create-payment-intent
// @access  Private (Buyer)
const createStripePaymentIntent = async (req, res) => {
  try {
    const stripe = getStripe();
    const { currency = 'usd', orderId, items } = req.body;

    let pricing;
    if (orderId) {
      const existingOrder = await Order.findById(orderId);
      if (!existingOrder) {
        return res.status(404).json({ success: false, message: 'Order not found.' });
      }
      if (existingOrder.buyer.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Not authorized to pay for this order.' });
      }
      pricing = {
        totalPrice: existingOrder.totalPrice,
        platformFee: existingOrder.platformFee,
        sellerEarnings: existingOrder.sellerEarnings
      };
    } else {
      pricing = await calculateTrustedOrderPricing(items, req.user?._id);
    }

    const parsedAmountInCents = Math.round(pricing.totalPrice * 100);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: parsedAmountInCents,
      currency: currency.toLowerCase(),
      automatic_payment_methods: { enabled: true },
      metadata: {
        orderId: orderId || 'N/A',
        buyerId: String(req.user._id),
        platformFee: pricing.platformFee.toFixed(2),
        sellerEarnings: pricing.sellerEarnings.toFixed(2),
        userEmail: req.user.email
      }
    });

    return res.status(200).json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: pricing.totalPrice,
      platformFee: pricing.platformFee,
      sellerEarnings: pricing.sellerEarnings
    });

  } catch (error) {
    console.error('Stripe PaymentIntent Creation Error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to create Stripe PaymentIntent. Verify STRIPE_SECRET_KEY.',
      error: error.message
    });
  }
};

// @desc    Verify Stripe Payment Intent & Confirm Order
// @route   POST /api/orders/verify-stripe-payment
// @access  Private (Buyer)
const verifyStripePaymentAndConfirmOrder = async (req, res) => {
  try {
    const stripe = getStripe();
    const { paymentIntentId, orderId } = req.body;

    if (!paymentIntentId || !orderId) {
      return res.status(400).json({
        success: false,
        message: 'PaymentIntent ID and Order ID are required for verification.'
      });
    }

    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found in database for verification.'
      });
    }

    if (order.buyer.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to verify payment for this order.'
      });
    }

    if (order.isPaid) {
      return res.status(200).json({
        success: true,
        message: 'Order was already verified and marked as Paid.',
        data: order
      });
    }

    // Retrieve authentic PaymentIntent directly from Stripe API
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (!intent || intent.status !== 'succeeded') {
      return res.status(400).json({
        success: false,
        message: `Stripe Payment Verification Failed: PaymentIntent status is "${intent?.status || 'unknown'}".`
      });
    }

    if (intent.metadata?.buyerId && intent.metadata.buyerId !== String(order.buyer)) {
      return res.status(403).json({
        success: false,
        message: 'PaymentIntent does not belong to this buyer.'
      });
    }

    const expectedCents = Math.round(order.totalPrice * 100);
    if (intent.amount !== expectedCents) {
      return res.status(400).json({
        success: false,
        message: `Payment amount mismatch: expected ${expectedCents} cents, got ${intent.amount} cents.`
      });
    }

    // Mark Order as Paid
    order.isPaid = true;
    order.paidAt = Date.now();
    order.orderStatus = 'Paid';
    order.paymentResult = {
      id: paymentIntentId,
      status: intent.status,
      update_time: new Date().toISOString(),
      email_address: req.user.email
    };

    const updatedOrder = await order.save();
    await applyPaidOrderSideEffects(order);

    res.json({
      success: true,
      message: 'Stripe Payment verified and order confirmed successfully',
      data: updatedOrder
    });
  } catch (error) {
    console.error('Stripe Payment Verification Error:', error);
    res.status(500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('buyer', 'name email avatar')
      .populate('orderItems.seller', 'name email')
      .populate('orderItems.store', 'storeName logoUrl');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
        data: null
      });
    }

    const isBuyer = order.buyer && order.buyer._id.toString() === req.user._id.toString();
    const isOrderSeller = order.orderItems.some(
      (item) => item.seller && item.seller._id.toString() === req.user._id.toString()
    );
    if (!isBuyer && !isOrderSeller && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this order',
        data: null
      });
    }

    res.json({
      success: true,
      message: 'Order retrieved successfully',
      data: order
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

// @desc    Update order to paid (Verified via Stripe PaymentIntent)
// @route   PUT /api/orders/:id/pay
// @access  Private
const updateOrderToPaid = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
        data: null
      });
    }

    if (order.buyer.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to pay for this order',
        data: null
      });
    }

    if (order.isPaid) {
      return res.json({
        success: true,
        message: 'Order is already paid',
        data: order
      });
    }

    const paymentIntentId = req.body.paymentIntentId || req.body.id;
    if (!paymentIntentId) {
      return res.status(400).json({
        success: false,
        message: 'Stripe paymentIntentId is required to confirm payment',
        data: null
      });
    }

    const stripe = getStripe();
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (!intent || intent.status !== 'succeeded') {
      return res.status(400).json({
        success: false,
        message: 'Stripe PaymentIntent has not succeeded',
        data: null
      });
    }

    const expectedCents = Math.round(order.totalPrice * 100);
    if (intent.amount !== expectedCents) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount does not match order total',
        data: null
      });
    }

    order.isPaid = true;
    order.paidAt = Date.now();
    order.orderStatus = 'Paid';
    order.paymentResult = {
      id: paymentIntentId,
      status: intent.status,
      update_time: new Date().toISOString(),
      email_address: req.user.email
    };

    const updatedOrder = await order.save();
    await applyPaidOrderSideEffects(order);

    res.json({
      success: true,
      message: 'Order marked as paid and stock updated',
      data: updatedOrder
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

// @desc    Update order status (Seller / Admin)
// @route   PUT /api/orders/:id/status
// @access  Private (Seller/Admin)
const updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = ['Pending', 'Paid', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid order status. Allowed values: ${allowedStatuses.join(', ')}`,
        data: null
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
        data: null
      });
    }

    if (req.user.role !== 'admin') {
      const store = await Store.findOne({ owner: req.user._id });
      const ownsOrderItem = order.orderItems.some(
        (item) =>
          (item.seller && item.seller.toString() === req.user._id.toString()) ||
          (store && item.store && item.store.toString() === store._id.toString())
      );
      if (!ownsOrderItem) {
        return res.status(403).json({
          success: false,
          message: 'Not authorized to update this order status',
          data: null
        });
      }
    }

    order.orderStatus = status;
    if (status === 'Delivered') {
      order.deliveredAt = Date.now();
    }

    const updatedOrder = await order.save();

    res.json({
      success: true,
      message: `Order status updated to ${status}`,
      data: updatedOrder
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private (Buyer)
const getMyOrders = async (req, res) => {
  try {
    const orders = await Order.find({ buyer: req.user._id }).sort({ createdAt: -1 });

    res.json({
      success: true,
      message: 'User orders retrieved',
      data: orders
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

// @desc    Get seller orders (orders containing products from seller's store)
// @route   GET /api/orders/sellerorders
// @access  Private (Seller)
const getSellerOrders = async (req, res) => {
  try {
    const store = await Store.findOne({ owner: req.user._id });
    if (!store) {
      return res.status(404).json({
        success: false,
        message: 'Store not found',
        data: null
      });
    }

    const orders = await Order.find({ 'orderItems.store': store._id })
      .populate('buyer', 'name email')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      message: 'Seller orders retrieved',
      data: orders
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
      data: null
    });
  }
};

module.exports = {
  createOrder,
  createStripePaymentIntent,
  verifyStripePaymentAndConfirmOrder,
  getOrderById,
  updateOrderToPaid,
  updateOrderStatus,
  getMyOrders,
  getSellerOrders
};
