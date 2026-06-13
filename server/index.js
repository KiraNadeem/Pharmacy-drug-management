require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();

app.use(express.json());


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
app.use('/api/reports', require('./routes/reports'));
app.use('/api/doctors', require('./routes/doctors'));

// Health check route
app.get('/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Serve main HTML file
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
    console.log(`Server running on port ${PORT}`);
});