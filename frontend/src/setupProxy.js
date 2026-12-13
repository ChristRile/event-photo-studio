const { createProxyMiddleware } = require('http-proxy-middleware');
module.exports = (app) =>
  app.use(
    createProxyMiddleware('/api', {
      target: process.env.STUDIO_API || 'http://127.0.0.1:8000',
      changeOrigin: true,
    }),
  );
