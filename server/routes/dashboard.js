const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth } = require('../auth');

router.get('/stats', requireAuth, async (req, res) => {
    try {
        const [
            drugsRes,
            customersRes,
            staffRes,
            salesTodayRes,
            totalsRes,
            lowStockCountRes,
            lowStockItemsRes,
            expiringCountRes,
            expiringBatchesRes,
            recentSalesRes,
            weeklyRevenueRes
        ] = await Promise.all([
            pool.query(`SELECT COUNT(*) FROM drug WHERE COALESCE(is_active, true) = true`),
            pool.query(`SELECT COUNT(*) FROM customer`),
            pool.query(`SELECT COUNT(*) FROM staff`),
            pool.query(`
                SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS revenue
                FROM sale_history
                WHERE DATE(sale_date) = CURRENT_DATE
            `),
            pool.query(`
                SELECT COALESCE(SUM(total_amount), 0) AS revenue,
                       COALESCE(SUM(profit), 0)       AS profit
                FROM sale_history
            `),
            pool.query(`
                SELECT COUNT(*) FROM inventory i
                JOIN drug d ON i.drug_id = d.drug_id
                WHERE i.quantity <= d.reorder_level
                  AND COALESCE(d.is_active, true) = true
            `),
            pool.query(`
                SELECT d.name, i.quantity, d.reorder_level
                FROM inventory i
                JOIN drug d ON i.drug_id = d.drug_id
                WHERE i.quantity <= d.reorder_level
                  AND COALESCE(d.is_active, true) = true
                ORDER BY i.quantity ASC
                LIMIT 10
            `),
            pool.query(`
                SELECT COUNT(*) FROM batch
                WHERE date_of_expiry BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '30 days'
                  AND qty_opening > 0
            `),
            pool.query(`
                SELECT b.batch_no, b.date_of_expiry, b.qty_opening, d.name AS drug_name
                FROM batch b
                JOIN drug d ON b.drug_id = d.drug_id
                WHERE b.date_of_expiry BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '30 days'
                  AND b.qty_opening > 0
                ORDER BY b.date_of_expiry ASC
                LIMIT 10
            `),
            pool.query(`
                SELECT sh.history_id, sh.sale_date, sh.total_amount, sh.profit,
                       c.name AS customer_name, st.name AS served_by
                FROM sale_history sh
                LEFT JOIN customer c  ON sh.customer_id = c.customer_id
                LEFT JOIN staff    st ON sh.staff_id    = st.staff_id
                ORDER BY sh.sale_date DESC
                LIMIT 5
            `),
            pool.query(`
                SELECT DATE(sale_date)        AS sale_day,
                       SUM(total_amount)      AS total_revenue,
                       SUM(profit)            AS total_profit,
                       COUNT(*)               AS num_sales
                FROM sale_history
                WHERE sale_date >= CURRENT_DATE - INTERVAL '7 days'
                GROUP BY DATE(sale_date)
                ORDER BY sale_day ASC
            `)
        ]);

        res.json({
            total_drugs:       parseInt(drugsRes.rows[0].count),
            total_customers:   parseInt(customersRes.rows[0].count),
            total_staff:       parseInt(staffRes.rows[0].count),
            sales_today:       parseInt(salesTodayRes.rows[0].count),
            revenue_today:     parseFloat(salesTodayRes.rows[0].revenue),
            total_revenue:     parseFloat(totalsRes.rows[0].revenue),
            total_profit:      parseFloat(totalsRes.rows[0].profit),
            low_stock_count:   parseInt(lowStockCountRes.rows[0].count),
            low_stock_drugs:   lowStockItemsRes.rows,
            expiring_count:    parseInt(expiringCountRes.rows[0].count),
            expiring_batches:  expiringBatchesRes.rows,
            recent_sales:      recentSalesRes.rows,
            weekly_revenue:    weeklyRevenueRes.rows
        });
    } catch (err) {
        console.error('Dashboard stats error:', err);
        res.status(500).json({ error: 'Failed to load dashboard statistics' });
    }
});

module.exports = router;
