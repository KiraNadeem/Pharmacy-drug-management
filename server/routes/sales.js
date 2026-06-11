const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);
router.use(requireRoles('manager', 'pharmacist', 'cashier'));

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                sh.history_id,
                sh.sale_date,
                sh.total_amount,
                sh.profit,
                sh.payment_transaction_id,
                'cash' AS payment_method,
                sh.taxable,
                c.name  AS customer_name,
                c.phone AS customer_phone,
                st.name AS served_by,
                p.prescription_id,
                p.status AS prescription_status
            FROM sale_history sh
            LEFT JOIN customer     c  ON sh.customer_id     = c.customer_id
            LEFT JOIN staff        st ON sh.staff_id        = st.staff_id
            LEFT JOIN prescription p  ON sh.prescription_id = p.prescription_id
            ORDER BY sh.sale_date DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Chart route MUST be above /:id
router.get('/chart/daily', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                DATE(sale_date)   AS sale_day,
                SUM(total_amount) AS total_revenue,
                SUM(profit)       AS total_profit,
                COUNT(*)          AS num_sales
            FROM sale_history
            GROUP BY DATE(sale_date)
            ORDER BY sale_day ASC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const saleResult = await pool.query(`
            SELECT sh.*, c.name AS customer_name, st.name AS served_by
            FROM sale_history sh
            LEFT JOIN customer c  ON sh.customer_id = c.customer_id
            LEFT JOIN staff    st ON sh.staff_id    = st.staff_id
            WHERE sh.history_id = $1
        `, [req.params.id]);

        if (saleResult.rows.length === 0) {
            return res.status(404).json({ error: 'Sale not found' });
        }

        const itemsResult = await pool.query(`
            SELECT si.*, d.name AS drug_name, b.batch_no
            FROM sale_item si
            JOIN drug  d ON si.drug_id  = d.drug_id
            LEFT JOIN batch b ON si.batch_id = b.batch_id
            WHERE si.sale_id = $1
        `, [req.params.id]);

        const sale = saleResult.rows[0];
        sale.items = itemsResult.rows;
        res.json(sale);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    const client = await pool.connect();
    try {
        const { customer_id, prescription_id, taxable, items } = req.body;

        if (!items || items.length === 0) {
            return res.status(400).json({ error: 'A sale must have at least one item' });
        }
        // Ensure all drugs exist
        const drugIds = items.map(i => Number(i.drug_id)).filter(x => Number.isFinite(x));
        if (drugIds.length !== items.length) {
            return res.status(400).json({ error: 'Invalid drug_id in items' });
        }
        const found = await client.query(`SELECT drug_id FROM drug WHERE drug_id = ANY($1::int[])`, [drugIds]);
        const foundSet = new Set(found.rows.map(r => r.drug_id));
        const missing = drugIds.filter(id => !foundSet.has(id));
        if (missing.length) {
            return res.status(400).json({ error: `Drug(s) not found: ${missing.join(',')}` });
        }
        // Validate items: positive quantity/unit_price and non-negative discount
        for (const item of items) {
            const qty = Number(item.quantity);
            const up = Number(item.unit_price);
            const disc = Number(item.discount || 0);
            if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(up) || up <= 0 || !Number.isFinite(disc) || disc < 0) {
                return res.status(400).json({ error: 'Sale items require positive quantity and unit price, and non-negative discount' });
            }
            const maxAllowedDiscount = up * qty;
            if (disc > maxAllowedDiscount) {
                return res.status(400).json({ error: `Discount for drug ID ${item.drug_id} exceeds line total` });
            }
        }

        await client.query('BEGIN');

        let total_amount = 0;
        let total_cost   = 0;

        for (const item of items) {
            const qty = Number(item.quantity);
            const up = Number(item.unit_price);
            const disc = Number(item.discount || 0);
            const lineTotal = (up * qty) - disc; // discount treated as per-line amount
            total_amount += lineTotal;

            const drugData = await client.query(
                `SELECT cost_price FROM drug WHERE drug_id=$1`, [item.drug_id]
            );
            if (drugData.rows.length > 0) {
                total_cost += Number(drugData.rows[0].cost_price) * qty;
            }
        }

        const profit = total_amount - total_cost;

        const saleResult = await client.query(
            `INSERT INTO sale_history
                (staff_id, customer_id, prescription_id, total_amount,
                 taxable, quantity, profit, amount)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             RETURNING *`,
            [
                req.user.staff_id,
                customer_id || null,
                prescription_id || null,
                total_amount,
                taxable || false,
                items.reduce((sum, i) => sum + i.quantity, 0),
                profit,
                total_amount
            ]
        );

        const sale_id = saleResult.rows[0].history_id;

        for (const item of items) {
            const stockCheck = await client.query(
                `SELECT quantity FROM inventory WHERE drug_id=$1 FOR UPDATE`, [item.drug_id]
            );

            if (stockCheck.rows.length === 0 || stockCheck.rows[0].quantity < Number(item.quantity)) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    error: `Insufficient stock for drug ID ${item.drug_id}`
                });
            }

            await client.query(
                `INSERT INTO sale_item (sale_id, drug_id, batch_id, quantity, unit_price, discount)
                 VALUES ($1,$2,$3,$4,$5,$6)`,
                 [sale_id, item.drug_id, item.batch_id || null,
                  item.quantity, item.unit_price, item.discount || 0]
            );

            await client.query(
                `UPDATE inventory SET quantity = quantity - $1 WHERE drug_id=$2`,
                [item.quantity, item.drug_id]
            );
        }

        if (prescription_id) {
            await client.query(
                `UPDATE prescription SET status='dispensed' WHERE prescription_id=$1`,
                [prescription_id]
            );
        }

        await client.query('COMMIT');
        res.status(201).json({ message: 'Sale recorded', sale_id });

    } catch (err) {
        await client.query('ROLLBACK');
        console.error('POST /api/sales error:', err.message);
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const items = await client.query(
            `SELECT drug_id, quantity FROM sale_item WHERE sale_id=$1`,
            [req.params.id]
        );

        for (const item of items.rows) {
            await client.query(
                `UPDATE inventory SET quantity = quantity + $1 WHERE drug_id=$2`,
                [item.quantity, item.drug_id]
            );
        }

        const result = await client.query(
            `DELETE FROM sale_history WHERE history_id=$1 RETURNING history_id`,
            [req.params.id]
        );

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Sale not found' });
        }

        await client.query('COMMIT');
        res.json({ message: `Sale ${req.params.id} voided and inventory restored` });

    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

module.exports = router;
