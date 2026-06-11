require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

app.use(express.json());
app.use(cors());
// Explicitly handle CORS preflight for all routes (use '/*' to avoid path-to-regexp issue)
// Simple request logger for debugging (prints method and path)
app.use((req, res, next) => {
    console.log(new Date().toISOString(), req.method, req.originalUrl);
    next();
});
app.use(express.static(path.join(__dirname, '../public')));

// API Routes - MUST come BEFORE the catch-all route
app.use('/api/staff', require('./routes/staff'));
app.use('/api/drugs', require('./routes/drugs'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/sales', require('./routes/sales'));
app.use('/api/prescriptions', require('./routes/prescriptions'));
app.use('/api/suppliers', require('./routes/suppliers'));
app.use('/api/batches', require('./routes/batches'));
app.use('/api/purchase-orders', require('./routes/purchaseOrders'));
app.use('/api/inbox', require('./routes/inbox'));
app.use('/api/login-log', require('./routes/loginLog'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/companies', require('./routes/companies'));

// Health check route (optional but helpful)
app.get('/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});
// Error handling middleware (should be last)
app.use((err, req, res, next) => {
    console.error('Server error:', err && err.stack ? err.stack : err);
    const resp = { error: 'Internal server error' };
    if (process.env.NODE_ENV === 'development') resp.detail = err && err.message;
    res.status(500).json(resp);
});

// Global handlers to avoid abrupt exits
process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err && err.stack ? err.stack : err);
});

process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection:', reason);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📋 Available endpoints:`);
    console.log(`   - POST http://localhost:${PORT}/api/staff/login`);
    console.log(`   - GET  http://localhost:${PORT}/api/drugs`);
    console.log(`   - GET  http://localhost:${PORT}/api/customers`);
    console.log(`   - GET  http://localhost:${PORT}/api/inventory`);
    console.log(`   - GET  http://localhost:${PORT}/health`);
});