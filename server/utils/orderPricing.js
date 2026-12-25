const mongoose = require('mongoose');
const Product = require('../models/Product');
const Store = require('../models/Store');

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Resolves cart/order items against MongoDB Product documents and computes
 * trusted server-side pricing, shipping, tax, platform fee, and seller earnings.
 */
const calculateTrustedOrderPricing = async (items, fallbackBuyerId = null) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(400, 'No order items provided.');
  }

  let itemsPrice = 0;
  const validatedItems = [];

  for (const item of items) {
    const quantity = parseInt(item.quantity, 10) || 1;
    if (quantity < 1) {
      throw createHttpError(400, 'Item quantity must be at least 1.');
    }

    const prodId = item.product || item._id;
    let product = null;

    if (prodId && mongoose.Types.ObjectId.isValid(prodId)) {
      product = await Product.findById(prodId);
    } else if (item.name) {
      product = await Product.findOne({ name: item.name.trim() });
    }

    if (!product) {
      throw createHttpError(404, `Product not found in database: "${item.name || prodId || 'Unknown'}".`);
    }

    if (product.stock < quantity) {
      throw createHttpError(400, `Insufficient stock for "${product.name}". Available: ${product.stock}.`);
    }

    const effectivePrice =
      product.discountPrice > 0 && product.discountPrice < product.price
        ? product.discountPrice
        : product.price;

    itemsPrice += effectivePrice * quantity;

    validatedItems.push({
      product: product._id,
      name: product.name,
      quantity,
      price: effectivePrice,
      image: product.thumbnail || (product.images && product.images[0]) || '',
      seller: product.seller || fallbackBuyerId,
      store: product.store
    });
  }

  const platformFee = Number((itemsPrice * 0.05).toFixed(2));
  const sellerEarnings = Number((itemsPrice * 0.95).toFixed(2));
  const shippingPrice = itemsPrice > 100 ? 0 : 10;
  const taxPrice = Number((itemsPrice * 0.08).toFixed(2));
  const totalPrice = Number((itemsPrice + shippingPrice + taxPrice).toFixed(2));

  return {
    validatedItems,
    itemsPrice: Number(itemsPrice.toFixed(2)),
    platformFee,
    sellerEarnings,
    shippingPrice,
    taxPrice,
    totalPrice
  };
};

/**
 * Deducts inventory and credits store revenue/earnings once an order is paid.
 */
const applyPaidOrderSideEffects = async (order) => {
  for (const item of order.orderItems) {
    if (item.product && mongoose.Types.ObjectId.isValid(item.product)) {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { stock: -item.quantity }
      });
    }

    const itemGross = item.price * item.quantity;
    const itemFee = itemGross * 0.05;
    const itemEarning = itemGross * 0.95;

    if (item.store && mongoose.Types.ObjectId.isValid(item.store)) {
      await Store.findByIdAndUpdate(item.store, {
        $inc: {
          totalSales: item.quantity,
          totalRevenue: itemGross,
          totalEarnings: itemEarning,
          platformCommissionPaid: itemFee
        }
      });
    }
  }
};

module.exports = {
  calculateTrustedOrderPricing,
  applyPaidOrderSideEffects
};
