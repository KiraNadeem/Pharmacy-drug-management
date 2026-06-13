const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                i.inventory_id,
                i.drug_id,
                i.quantity,
                i.location_shelf,
                d.name AS drug_name,
                d.type,
                d.dose,
                d.reorder_level,
                CASE
                    WHEN i.quantity <= d.reorder_level
                    THEN true ELSE false
                END AS low_stock
            FROM inventory i
            JOIN drug d ON i.drug_id = d.drug_id
            WHERE COALESCE(d.is_active, true) = TRUE
            ORDER BY low_stock DESC, d.name ASC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Chart route MUST be above /:drug_id otherwise Express
// will think "chart" is a drug_id and hit the wrong route
router.get('/chart/stock', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                d.name AS drug_name,
                i.quantity AS stock_quantity
            FROM inventory i
            JOIN drug d ON i.drug_id = d.drug_id
            WHERE COALESCE(d.is_active, true) = true
            ORDER BY i.quantity DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:drug_id', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT i.*, d.name AS drug_name, d.reorder_level
            FROM inventory i
            JOIN drug d ON i.drug_id = d.drug_id
            WHERE i.drug_id = $1
              AND COALESCE(d.is_active, true) = TRUE
        `, [req.params.drug_id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Inventory record not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.put('/:drug_id', requireRoles('manager', 'pharmacist', 'technician'), async (req, res) => {
    try {
        const { quantity, location_shelf } = req.body;
        if (quantity !== undefined && quantity !== null && quantity !== '') {
            const qty = Number(quantity);
            if (!Number.isFinite(qty) || qty < 0) {
                return res.status(400).json({ error: 'Inventory quantity must be a non-negative number' });
            }
        }
        const cleanShelf = location_shelf !== undefined ? (location_shelf ? String(location_shelf).trim() : null) : undefined;
        const result = await pool.query(
            `UPDATE inventory
             SET quantity = COALESCE($1, quantity),
                 location_shelf = COALESCE($2, location_shelf)
             WHERE drug_id = $3 RETURNING *`,
            [quantity, cleanShelf !== undefined ? cleanShelf : location_shelf, req.params.drug_id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Inventory record not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
