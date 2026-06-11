const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);
router.use(requireRoles('manager', 'pharmacist', 'technician'));

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT b.*, d.name AS drug_name
            FROM batch b
            JOIN drug d ON b.drug_id = d.drug_id
            ORDER BY b.date_of_expiry ASC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT b.*, d.name AS drug_name
            FROM batch b
            JOIN drug d ON b.drug_id = d.drug_id
            WHERE b.batch_id = $1
        `, [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Batch not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', requireRoles('manager', 'technician'), async (req, res) => {
    try {
        const { drug_id, batch_no, qty_opening, date_of_expiry, product_name, unit_cost } = req.body;
        const cleanBatchNo = batch_no ? batch_no.trim() : '';
        const cleanProductName = product_name ? product_name.trim() : null;
        const qty = Number(qty_opening);
        const cost = unit_cost !== undefined && unit_cost !== null && unit_cost !== '' ? Number(unit_cost) : null;

        if (!drug_id || !cleanBatchNo || qty_opening === undefined || qty_opening === null || qty_opening === '') {
            return res.status(400).json({ error: 'drug_id, batch_no and qty_opening are required' });
        }
        if (!Number.isFinite(qty) || qty < 0) {
            return res.status(400).json({ error: 'qty_opening must be a non-negative number' });
        }
        if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
            return res.status(400).json({ error: 'unit_cost must be a non-negative number' });
        }

        const result = await pool.query(
            `INSERT INTO batch (drug_id, batch_no, qty_opening, date_of_expiry, product_name, unit_cost)
             VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
            [drug_id, cleanBatchNo, qty, date_of_expiry || null, cleanProductName, cost]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.put('/:id', requireRoles('manager', 'technician'), async (req, res) => {
    try {
        const { batch_no, qty_opening, date_of_expiry, product_name, unit_cost } = req.body;
        if (qty_opening !== undefined && qty_opening !== null && qty_opening !== '') {
            const qty = Number(qty_opening);
            if (!Number.isFinite(qty) || qty < 0) {
                return res.status(400).json({ error: 'qty_opening must be a non-negative number' });
            }
        }
        if (unit_cost !== undefined && unit_cost !== null && unit_cost !== '') {
            const cost = Number(unit_cost);
            if (!Number.isFinite(cost) || cost < 0) {
                return res.status(400).json({ error: 'unit_cost must be a non-negative number' });
            }
        }
        const result = await pool.query(
            `UPDATE batch
             SET batch_no = COALESCE($1, batch_no),
                 qty_opening = COALESCE($2, qty_opening),
                 date_of_expiry = COALESCE($3, date_of_expiry),
                 product_name = COALESCE($4, product_name),
                 unit_cost = COALESCE($5, unit_cost)
             WHERE batch_id = $6 RETURNING *`,
            [batch_no, qty_opening, date_of_expiry, product_name, unit_cost, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Batch not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM batch WHERE batch_id=$1 RETURNING batch_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Batch not found' });
        }
        res.json({ message: 'Batch deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
