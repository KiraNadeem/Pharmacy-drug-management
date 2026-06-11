const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                d.drug_id,
                d.name,
                d.barcode,
                d.type,
                d.dose,
                d.description,
                d.price,
                d.cost_price,
                d.selling_price,
                d.reorder_level,
                COALESCE(i.quantity, 0) AS stock_quantity,
                i.location_shelf,
                CASE
                    WHEN COALESCE(i.quantity, 0) <= d.reorder_level
                    THEN TRUE ELSE FALSE
                END AS needs_reorder
            FROM drug d
            LEFT JOIN inventory i ON d.drug_id = i.drug_id
            WHERE COALESCE(d.is_active, true) = TRUE
            ORDER BY d.name ASC
        `);
        res.json(result.rows);
    } catch (err) {
        console.error('GET /api/drugs error:', err.message);
        res.status(500).json({ error: 'Server error' });
    }
});

// Chart route MUST be above /:id
router.get('/chart/types', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                LOWER(COALESCE(type, 'Unknown')) AS drug_type,
                COUNT(*) AS count
            FROM drug
            WHERE COALESCE(is_active, true) = TRUE
            GROUP BY LOWER(COALESCE(type, 'Unknown'))
            ORDER BY count DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/archived', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                d.drug_id,
                d.name,
                d.barcode,
                d.type,
                d.dose,
                d.description,
                d.price,
                d.cost_price,
                d.selling_price,
                d.reorder_level,
                COALESCE(i.quantity, 0) AS stock_quantity,
                i.location_shelf,
                d.archived_at
            FROM drug d
            LEFT JOIN inventory i ON d.drug_id = i.drug_id
            WHERE COALESCE(d.is_active, true) = FALSE
            ORDER BY d.archived_at DESC, d.name ASC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/:id/restore', requireRoles('manager', 'pharmacist'), async (req, res) => {
    try {
        const result = await pool.query(
            `UPDATE drug
             SET is_active = TRUE,
                 archived_at = NULL
             WHERE drug_id = $1
             RETURNING *`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Drug not found' });
        }
        res.json({ message: 'Drug restored successfully', drug: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const drugResult = await pool.query(
            `SELECT d.*, COALESCE(i.quantity, 0) AS stock_quantity, i.location_shelf
             FROM drug d LEFT JOIN inventory i ON d.drug_id = i.drug_id
             WHERE d.drug_id = $1`,
            [id]
        );
        if (drugResult.rows.length === 0) {
            return res.status(404).json({ error: 'Drug not found' });
        }
        const batchResult = await pool.query(
            `SELECT * FROM batch WHERE drug_id = $1 ORDER BY date_of_expiry ASC`,
            [id]
        );
        const drug = drugResult.rows[0];
        drug.batches = batchResult.rows;
        res.json(drug);
    } catch (err) {
        console.error('GET /api/drugs/:id error:', err.message);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/', requireRoles('manager', 'pharmacist'), async (req, res) => {
    const client = await pool.connect();
    try {
        const {
            name, barcode, type, dose, description,
            price, cost_price, selling_price, reorder_level,
            location_shelf
        } = req.body;

        const cleanName = name ? name.trim() : '';
        const cleanBarcode = barcode ? barcode.trim() : null;
        const cleanType = type ? type.trim() : null;
        let cleanDose = dose ? dose.trim() : null;
        if (cleanDose) {
            // Check if starts with minus sign followed by digit (intended as negative number)
            if (/^-\d/.test(cleanDose)) {
                return res.status(400).json({ error: 'Dose cannot be a negative number' });
            }
        }
        const sellingVal = Number(selling_price);
        const costVal = Number(cost_price || 0);
        const reorderVal = Number(reorder_level || 10);
        const stockVal = Number(req.body.initial_stock || 0);
        const priceVal = price !== undefined && price !== null && price !== '' ? Number(price) : null;

        if (!cleanName || !Number.isFinite(sellingVal) || sellingVal <= 0) {
            return res.status(400).json({ error: 'Valid drug name and positive selling_price are required' });
        }
        if (!Number.isFinite(costVal) || costVal < 0) {
            return res.status(400).json({ error: 'cost_price must be a non-negative number' });
        }
        if (!Number.isFinite(reorderVal) || reorderVal < 0) {
            return res.status(400).json({ error: 'reorder_level must be a non-negative number' });
        }
        if (!Number.isFinite(stockVal) || stockVal < 0) {
            return res.status(400).json({ error: 'initial_stock must be a non-negative number' });
        }
        if (priceVal !== null && (!Number.isFinite(priceVal) || priceVal < 0)) {
            return res.status(400).json({ error: 'price must be a non-negative number' });
        }

        const existingDrug = await client.query(
            `SELECT drug_id FROM drug
             WHERE (barcode IS NOT NULL AND barcode <> '' AND barcode = $1)
                OR (LOWER(TRIM(name)) = $2
                    AND COALESCE(LOWER(TRIM(barcode)), '') = COALESCE($1, '')
                    AND COALESCE(LOWER(TRIM(type)), '') = COALESCE(LOWER(TRIM($3)), '')
                    AND COALESCE(LOWER(TRIM(dose)), '') = COALESCE(LOWER(TRIM($4)), ''))`,
            [cleanBarcode, cleanName.toLowerCase(), cleanType, cleanDose]
        );
        if (existingDrug.rows.length > 0) {
            return res.status(409).json({ error: 'A matching drug already exists' });
        }

        await client.query('BEGIN');

        const drugResult = await client.query(
            `INSERT INTO drug (name, barcode, type, dose, description,
                               price, cost_price, selling_price, reorder_level, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             RETURNING *`,
            [cleanName, cleanBarcode, cleanType, cleanDose, description || null,
             price, cost_price, selling_price, reorder_level || 10, true]
        );

        const newDrug = drugResult.rows[0];

        await client.query(
            `INSERT INTO inventory (drug_id, quantity, location_shelf)
             VALUES ($1, $2, $3)`,
            [newDrug.drug_id, req.body.initial_stock || 0, location_shelf || 'Unassigned']
        );

        await client.query('COMMIT');

        res.status(201).json({
            message: 'Drug added and inventory record created',
            drug: newDrug
        });

    } catch (err) {
        await client.query('ROLLBACK');
        console.error('POST /api/drugs error:', err.message);
        if (err.code === '23505') {
            return res.status(409).json({ error: 'A drug with this barcode already exists' });
        }
        res.status(500).json({ error: 'Server error' });
    } finally {
        client.release();
    }
});

router.put('/:id', requireRoles('manager', 'pharmacist'), async (req, res) => {
    try {
        const { id } = req.params;
        const { name, barcode, type, dose, description,
                price, cost_price, selling_price, reorder_level } = req.body;

        if (selling_price !== undefined && selling_price !== null && selling_price !== '') {
            const s = Number(selling_price);
            if (!Number.isFinite(s) || s < 0) return res.status(400).json({ error: 'selling_price must be a non-negative number' });
        }
        if (cost_price !== undefined && cost_price !== null && cost_price !== '') {
            const c = Number(cost_price);
            if (!Number.isFinite(c) || c < 0) return res.status(400).json({ error: 'cost_price must be a non-negative number' });
        }
        if (reorder_level !== undefined && reorder_level !== null && reorder_level !== '') {
            const r = Number(reorder_level);
            if (!Number.isFinite(r) || r < 0) return res.status(400).json({ error: 'reorder_level must be a non-negative number' });
        }
        if (price !== undefined && price !== null && price !== '') {
            const p = Number(price);
            if (!Number.isFinite(p) || p < 0) return res.status(400).json({ error: 'price must be a non-negative number' });
        }

        const result = await pool.query(
            `UPDATE drug
             SET name=COALESCE($1, name),
                 barcode=COALESCE($2, barcode),
                 type=COALESCE($3, type),
                 dose=COALESCE($4, dose),
                 description=COALESCE($5, description),
                 price=COALESCE($6, price),
                 cost_price=COALESCE($7, cost_price),
                 selling_price=COALESCE($8, selling_price),
                 reorder_level=COALESCE($9, reorder_level)
             WHERE drug_id=$10
             RETURNING *`,
            [name, barcode, type, dose, description,
             price, cost_price, selling_price, reorder_level, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Drug not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('PUT /api/drugs/:id error:', err.message);
        res.status(500).json({ error: 'Server error' });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `UPDATE drug
             SET is_active = FALSE,
                 archived_at = NOW()
             WHERE drug_id=$1
             RETURNING *`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Drug not found' });
        }
        res.json({ message: 'Drug archived successfully', archived: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
