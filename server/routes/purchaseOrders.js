const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);
router.use(requireRoles('manager', 'technician'));

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                po.*,
                s.contact_person AS supplier_name,
                st.name          AS ordered_by
            FROM purchase_order po
            JOIN supplier s  ON po.supplier_id = s.supplier_id
            JOIN staff    st ON po.staff_id    = st.staff_id
            ORDER BY po.order_date DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const orderResult = await pool.query(`
            SELECT
                po.*,
                s.contact_person AS supplier_name,
                st.name          AS ordered_by
            FROM purchase_order po
            JOIN supplier s  ON po.supplier_id = s.supplier_id
            JOIN staff    st ON po.staff_id    = st.staff_id
            WHERE po.order_id = $1
        `, [req.params.id]);

        if (orderResult.rows.length === 0) {
            return res.status(404).json({ error: 'Purchase order not found' });
        }

        const itemsResult = await pool.query(`
            SELECT pi.*, d.name AS drug_name
            FROM purchase_item pi
            JOIN drug d ON pi.drug_id = d.drug_id
            WHERE pi.order_id = $1
        `, [req.params.id]);

        const order = orderResult.rows[0];
        order.items = itemsResult.rows;
        res.json(order);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    const client = await pool.connect();
    try {
        const { supplier_id, items } = req.body;

        if (!supplier_id) {
            return res.status(400).json({ error: 'supplier_id is required' });
        }
        // Ensure supplier exists
        const sup = await pool.query(`SELECT supplier_id FROM supplier WHERE supplier_id=$1`, [supplier_id]);
        if (sup.rows.length === 0) {
            return res.status(400).json({ error: 'Supplier not found' });
        }
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'A purchase order must have at least one item' });
        }
        const signatures = new Set();
        for (const item of items) {
            if (!item.drug_id || Number(item.quantity) <= 0 || Number(item.unit_price) < 0) {
                return res.status(400).json({ error: 'Purchase items require valid drug_id, positive quantity, and non-negative unit_price' });
            }
            const signature = `${item.drug_id}|${item.quantity}|${item.unit_price}|${item.batch_no || ''}|${item.expiry_date || ''}`;
            if (signatures.has(signature)) {
                return res.status(409).json({ error: 'Duplicate purchase item detected in order' });
            }
            signatures.add(signature);
        }

        await client.query('BEGIN');

        const orderResult = await client.query(
            `INSERT INTO purchase_order (supplier_id, staff_id)
             VALUES ($1,$2) RETURNING *`,
            [supplier_id, req.user.staff_id]
        );
        const order_id = orderResult.rows[0].order_id;

        for (const item of items) {
            const rawExpiry = item.expiry_date;
            const expiryDate = rawExpiry ? (typeof rawExpiry === 'string' ? rawExpiry.trim() : String(rawExpiry)) : null;
            await client.query(
                `INSERT INTO purchase_item
                    (order_id, drug_id, quantity, unit_price, expiry_date, batch_no)
                 VALUES ($1,$2,$3,$4,$5,$6)`,
                [order_id, item.drug_id, item.quantity,
                 item.unit_price, expiryDate, item.batch_no]
            );

        }

        await client.query('COMMIT');
        res.status(201).json({ message: 'Purchase order created', order_id });

    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

router.put('/:id/status', async (req, res) => {
    const client = await pool.connect();
    try {
        const { delivery_status, payment_status } = req.body;
        const validDelivery = ['pending', 'shipped', 'delivered', 'cancelled'];
        const validPayment = ['pending', 'paid', 'cancelled'];

        if (delivery_status && !validDelivery.includes(delivery_status)) {
            return res.status(400).json({ error: 'Invalid delivery status' });
        }
        if (payment_status && !validPayment.includes(payment_status)) {
            return res.status(400).json({ error: 'Invalid payment status' });
        }

        await client.query('BEGIN');

        const current = await client.query(
            `SELECT * FROM purchase_order WHERE order_id=$1 FOR UPDATE`,
            [req.params.id]
        );
        if (current.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Purchase order not found' });
        }

        const wasDelivered = current.rows[0].delivery_status === 'delivered';
        const nextDelivery = delivery_status || current.rows[0].delivery_status;

        const result = await client.query(
            `UPDATE purchase_order
             SET delivery_status=COALESCE($1, delivery_status),
                 payment_status=COALESCE($2, payment_status)
             WHERE order_id=$3 RETURNING *`,
            [delivery_status, payment_status, req.params.id]
        );

        if (!wasDelivered && nextDelivery === 'delivered') {
            const items = await client.query(
                `SELECT * FROM purchase_item WHERE order_id=$1`,
                [req.params.id]
            );

            for (const item of items.rows) {
                // Lock inventory row and update or insert if missing
                const inv = await client.query(
                    `SELECT quantity FROM inventory WHERE drug_id=$1 FOR UPDATE`,
                    [item.drug_id]
                );
                if (inv.rows.length === 0) {
                    await client.query(
                        `INSERT INTO inventory (drug_id, quantity, location_shelf) VALUES ($1,$2,$3)`,
                        [item.drug_id, item.quantity, 'Unassigned']
                    );
                } else {
                    await client.query(
                        `UPDATE inventory SET quantity = quantity + $1 WHERE drug_id=$2`,
                        [item.quantity, item.drug_id]
                    );
                }

                if (item.batch_no && item.expiry_date) {
                    const exists = await client.query(
                        `SELECT 1 FROM batch WHERE drug_id=$1 AND batch_no=$2 LIMIT 1`,
                        [item.drug_id, item.batch_no]
                    );
                    if (exists.rows.length === 0) {
                        const rawExpiry = item.expiry_date;
                        let expiryDate = null;
                        if (rawExpiry) {
                            if (typeof rawExpiry === 'string') {
                                expiryDate = rawExpiry.trim();
                            } else if (rawExpiry instanceof Date) {
                                expiryDate = rawExpiry.toISOString().split('T')[0];
                            } else {
                                const d = new Date(rawExpiry);
                                expiryDate = isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
                            }
                        }
                        await client.query(
                            `INSERT INTO batch (drug_id, batch_no, qty_opening, date_of_expiry, product_name, unit_cost)
                             VALUES ($1,$2,$3,$4,$5,$6)`,
                            [item.drug_id, item.batch_no, item.quantity, expiryDate, null, item.unit_price]
                        );
                    }
                }
            }
        }

        await client.query('COMMIT');
        res.json(result.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM purchase_order WHERE order_id=$1 RETURNING order_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Purchase order not found' });
        }
        res.json({ message: 'Purchase order deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
