const defaultAllowedOrigins = [
  'https://artisans-corner-web.vercel.app',
  'https://artisans-corner-pro.vercel.app',
  'https://artisans-corner-project-d55v.vercel.app'
];

const isLocalDevOrigin = (origin) => {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
};

const getAllowedOrigins = () => {
  const clientUrl = process.env.CLIENT_URL
    ? process.env.CLIENT_URL.trim().replace(/\/+$/, '')
    : null;

  return [...new Set([clientUrl, ...defaultAllowedOrigins].filter(Boolean))];
};

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.replace(/\/+$/, '');
    const allowed = getAllowedOrigins();

    if (allowed.includes(normalizedOrigin)) {
      return callback(null, true);
    }

    if (process.env.NODE_ENV !== 'production' && isLocalDevOrigin(normalizedOrigin)) {
      return callback(null, true);
    }

    return callback(new Error(`Not allowed by CORS: ${origin}`));
  },
  credentials: true
};

module.exports = corsOptions;
