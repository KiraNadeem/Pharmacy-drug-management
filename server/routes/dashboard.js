const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, canAccessTab } = require('../auth');

router.use(requireAuth);

router.get('/stats', async (req, res) => {
    try {
        const totalDrugs = await pool.query(
            `SELECT COUNT(*) AS count FROM drug`
        );
        const totalCustomers = await pool.query(
            `SELECT COUNT(*) AS count FROM customer`
        );
        const totalStaff = await pool.query(
            `SELECT COUNT(*) AS count FROM staff`
        );
        const salesToday = await pool.query(
            `SELECT COUNT(*) AS count FROM sale_history
             WHERE DATE(sale_date) = CURRENT_DATE`
        );
        const revenueToday = await pool.query(
            `SELECT COALESCE(SUM(total_amount), 0) AS total
             FROM sale_history WHERE DATE(sale_date) = CURRENT_DATE`
        );
        const profitToday = await pool.query(
            `SELECT COALESCE(SUM(profit), 0) AS total
             FROM sale_history WHERE DATE(sale_date) = CURRENT_DATE`
        );
        const lowStock = await pool.query(
            `SELECT COUNT(*) AS count FROM inventory i
             JOIN drug d ON i.drug_id = d.drug_id
             WHERE i.quantity <= d.reorder_level`
        );
        const totalRevenue = await pool.query(
            `SELECT COALESCE(SUM(total_amount), 0) AS total FROM sale_history`
        );
        const totalProfit = await pool.query(
            `SELECT COALESCE(SUM(profit), 0) AS total FROM sale_history`
        );
        const recentSales = await pool.query(
            `SELECT sh.history_id, sh.sale_date, sh.total_amount,
                    c.name AS customer_name, st.name AS served_by
             FROM sale_history sh
             LEFT JOIN customer c  ON sh.customer_id = c.customer_id
             LEFT JOIN staff    st ON sh.staff_id    = st.staff_id
             ORDER BY sh.sale_date DESC LIMIT 5`
        );
        const lowStockDrugs = await pool.query(
            `SELECT d.name, i.quantity, d.reorder_level
             FROM inventory i JOIN drug d ON i.drug_id = d.drug_id
             WHERE i.quantity <= d.reorder_level
             ORDER BY i.quantity ASC`
        );
        const expiringBatches = await pool.query(
            `SELECT b.batch_no, b.date_of_expiry, d.name AS drug_name
             FROM batch b JOIN drug d ON b.drug_id = d.drug_id
             WHERE b.date_of_expiry <= CURRENT_DATE + INTERVAL '30 days'
             AND b.date_of_expiry >= CURRENT_DATE
             ORDER BY b.date_of_expiry ASC`
        );

        const canViewSales = canAccessTab(req.user.role, 'sales');

        res.json({
            total_drugs:      parseInt(totalDrugs.rows[0].count),
            total_customers:  canAccessTab(req.user.role, 'customers') ? parseInt(totalCustomers.rows[0].count) : null,
            total_staff:      req.user.role === 'manager' ? parseInt(totalStaff.rows[0].count) : null,
            sales_today:      canViewSales ? parseInt(salesToday.rows[0].count) : null,
            revenue_today:    canViewSales ? parseFloat(revenueToday.rows[0].total) : null,
            profit_today:     req.user.role === 'manager' ? parseFloat(profitToday.rows[0].total) : null,
            low_stock_count:  parseInt(lowStock.rows[0].count),
            total_revenue:    canViewSales ? parseFloat(totalRevenue.rows[0].total) : null,
            total_profit:     req.user.role === 'manager' ? parseFloat(totalProfit.rows[0].total) : null,
            recent_sales:     canViewSales ? recentSales.rows : [],
            low_stock_drugs:  lowStockDrugs.rows,
            expiring_batches: expiringBatches.rows
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
