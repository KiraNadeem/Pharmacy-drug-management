const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth } = require('../auth');

router.get('/sales', requireAuth, async (req, res) => {
    const { start, end } = req.query;
    if (!start || !end) return res.status(400).json({ error: 'start and end date are required' });
    try {
        const [salesRes, totalsRes] = await Promise.all([
            pool.query(`
                SELECT sh.history_id, sh.sale_date, sh.total_amount, sh.profit,
                       c.name AS customer_name
                FROM sale_history sh
                LEFT JOIN customer c ON sh.customer_id = c.customer_id
                WHERE DATE(sh.sale_date) BETWEEN $1 AND $2
                ORDER BY sh.sale_date DESC
            `, [start, end]),
            pool.query(`
                SELECT COUNT(*)                        AS total_sales,
                       COALESCE(SUM(total_amount), 0)  AS total_revenue,
                       COALESCE(SUM(profit), 0)        AS total_profit
                FROM sale_history
                WHERE DATE(sale_date) BETWEEN $1 AND $2
            `, [start, end])
        ]);
        res.json({
            sales:         salesRes.rows,
            total_sales:   parseInt(totalsRes.rows[0].total_sales),
            total_revenue: parseFloat(totalsRes.rows[0].total_revenue),
            total_profit:  parseFloat(totalsRes.rows[0].total_profit)
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/inventory', requireAuth, async (req, res) => {
    try {
        const inventoryRes = await pool.query(`
            SELECT d.drug_id, d.name AS drug_name, i.quantity,
                   d.reorder_level, d.cost_price, d.selling_price
            FROM inventory i
            JOIN drug d ON i.drug_id = d.drug_id
            WHERE COALESCE(d.is_active, true) = true
        `);
        const rows       = inventoryRes.rows;
        const lowStock   = rows.filter(i => i.quantity <= i.reorder_level);
        const outOfStock = rows.filter(i => i.quantity === 0);
        const totalValue = rows.reduce((sum, i) => sum + (i.quantity * (i.cost_price || 0)), 0);
        res.json({
            total_drugs:       rows.length,
            low_stock_count:   lowStock.length,
            out_of_stock_count:outOfStock.length,
            total_value:       totalValue,
            low_stock_items:   lowStock.slice(0, 10)
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/profit-loss', requireAuth, async (req, res) => {
    const { start, end } = req.query;
    if (!start || !end) return res.status(400).json({ error: 'start and end date are required' });
    try {
        const result = await pool.query(`
            SELECT COALESCE(SUM(total_amount), 0) AS revenue,
                   COALESCE(SUM(profit), 0)       AS profit
            FROM sale_history
            WHERE DATE(sale_date) BETWEEN $1 AND $2
        `, [start, end]);
        const revenue = parseFloat(result.rows[0].revenue);
        const profit  = parseFloat(result.rows[0].profit);
        const cogs    = revenue - profit;
        res.json({
            total_revenue:  revenue,
            cogs:           cogs,
            gross_profit:   profit,
            margin_percent: revenue > 0 ? ((profit / revenue) * 100).toFixed(2) : '0.00'
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
