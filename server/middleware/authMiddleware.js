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

      const jwtSecret = process.env.JWT_SECRET && process.env.JWT_SECRET.trim() !== ''
        ? process.env.JWT_SECRET.trim()
        : null;

      if (!jwtSecret) {
        console.error('JWT_SECRET environment variable is not configured.');
        return res.status(500).json({
          success: false,
          message: 'Authentication service is not configured.',
          data: null
        });
      }

      const decoded = jwt.verify(token, jwtSecret);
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
