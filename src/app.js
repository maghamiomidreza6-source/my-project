const path = require('node:path');
const express = require('express');
const { securityHeadersGuard, payloadSanitizer } = require('./middlewares/inputGuard');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const taskRoutes = require('./routes/taskRoutes');
const securityRoutes = require('./routes/securityRoutes');
const systemRoutes = require('./routes/systemRoutes');
const aiRoutes = require('./routes/aiRoutes');

const app = express();

// Suppress framework signature header
app.disable('x-powered-by');

// Security guards & JSON parser
app.use(securityHeadersGuard);
app.use(express.json({ limit: '64kb' }));
app.use(payloadSanitizer);

// Request tracer & access logger
app.use((req, res, next) => {
  const reqStart = Date.now();
  res.on('finish', () => {
    const elapsed = Date.now() - reqStart;
    console.log(`[HTTP] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${elapsed}ms)`);
  });
  next();
});

// Serve static Workbench Front-End (zero backend secrets exposed)
app.use(express.static(path.join(__dirname, '..', 'public')));

// Public Health & Liveness Probe
app.get('/api/v1/health', (req, res) => {
  return res.status(200).json({
    status: 'HEALTHY',
    service: 'issue-tracker-backend',
    version: '1.0.0',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Mount modular sub-routers
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/tasks', taskRoutes);
app.use('/api/v1/security', securityRoutes);
app.use('/api/v1/system', systemRoutes);
app.use('/api/v1/ai', aiRoutes);

// Catch-all 404 handler
app.use((req, res) => {
  return res.status(404).json({
    success: false,
    error: `Route ${req.method} ${req.originalUrl} not found`
  });
});

// Centralized sanitized error handler
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'Invalid JSON payload'
    });
  }
  const statusCode = err.status || 500;
  const message = statusCode >= 500 ? 'Internal Server Error' : err.message;
  if (statusCode >= 500) {
    console.error('[ERROR]', err);
  }
  return res.status(statusCode).json({
    success: false,
    error: message
  });
});

module.exports = app;
