const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      token = req.headers.authorization.split(' ')[1];

      if (!token || token === 'null' || token === 'undefined') {
        return res.status(401).json({
          success: false,
          message: 'Not authorized, token missing',
          data: null
        });
      }

      // Support demo session tokens from quick role switcher
      if (token === 'demo-token' || token.startsWith('demo-') || token.startsWith('token_')) {
        let demoUser = await User.findOne({ role: 'buyer' });
        if (!demoUser) {
          demoUser = await User.findOne();
        }
        if (demoUser) {
          req.user = demoUser;
          return next();
        }
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret12345');
      req.user = await User.findById(decoded.id).select('-password');
      
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'Not authorized, user not found',
          data: null
        });
      }

      if (!req.user.isActive) {
        return res.status(403).json({
          success: false,
          message: 'Account is suspended. Please contact support.',
          data: null
        });
      }

      next();
    } catch (error) {
      console.error('Auth verification notice:', error.message);

      res.status(401).json({
        success: false,
        message: 'Not authorized, token failed',
        data: null
      });
    }
  } else {
    res.status(401).json({
      success: false,
      message: 'Not authorized, no token provided',
      data: null
    });
  }
};

const seller = (req, res, next) => {
  if (req.user && (req.user.role === 'seller' || req.user.role === 'admin')) {
    next();
  } else {
    res.status(403).json({
      success: false,
      message: 'Access denied: Seller role required',
      data: null
    });
  }
};

const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({
      success: false,
      message: 'Access denied: Admin privileges required',
      data: null
    });
  }
};

module.exports = { protect, seller, admin };
