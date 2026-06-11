const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`SELECT * FROM company ORDER BY name`);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', requireRoles('manager', 'technician'), async (req, res) => {
    try {
        const { name, address, phone, email, license_no } = req.body;
        const cleanName = name ? name.trim() : '';
        const cleanLicense = license_no ? license_no.trim().toLowerCase() : null;
        const cleanEmail = email ? email.trim().toLowerCase() : null;
        const cleanPhone = phone ? phone.trim() : null;
        const cleanAddress = address ? address.trim() : null;

        if (!cleanName) return res.status(400).json({ error: 'Company name is required and cannot be empty' });
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ error: 'Invalid email format' });
        }

        const existingCompany = await pool.query(
            `SELECT company_id FROM company
             WHERE LOWER(TRIM(name)) = $1
                OR (license_no IS NOT NULL AND LOWER(TRIM(license_no)) = $2)`,
            [cleanName.toLowerCase(), cleanLicense]
        );
        if (existingCompany.rows.length > 0) {
            return res.status(409).json({ error: 'A company with this name or license already exists' });
        }

        const result = await pool.query(
            `INSERT INTO company (name, address, phone, email, license_no)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [cleanName, address || null, phone || null, cleanEmail, license_no || null]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;