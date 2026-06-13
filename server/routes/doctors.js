const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`SELECT * FROM doctor ORDER BY name`);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', requireRoles('manager'), async (req, res) => {
    try {
        const { name, specialization, license_no, phone, clinic_name } = req.body;
        const cleanName = name ? name.trim() : '';
        if (!cleanName) return res.status(400).json({ error: 'Doctor name is required' });
        const result = await pool.query(
            `INSERT INTO doctor (name, specialization, license_no, phone, clinic_name)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [cleanName, specialization?.trim() || null, license_no?.trim() || null,
             phone?.trim() || null, clinic_name?.trim() || null]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'License number already registered' });
        res.status(500).json({ error: err.message });
    }
});

router.put('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const { name, specialization, license_no, phone, clinic_name } = req.body;
        const result = await pool.query(
            `UPDATE doctor SET
                name         = COALESCE(NULLIF($1,''), name),
                specialization = COALESCE(NULLIF($2,''), specialization),
                license_no   = COALESCE(NULLIF($3,''), license_no),
                phone        = COALESCE(NULLIF($4,''), phone),
                clinic_name  = COALESCE(NULLIF($5,''), clinic_name)
             WHERE doctor_id = $6 RETURNING *`,
            [name?.trim(), specialization?.trim(), license_no?.trim(),
             phone?.trim(), clinic_name?.trim(), req.params.id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'Doctor not found' });
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM doctor WHERE doctor_id=$1 RETURNING doctor_id, name`,
            [req.params.id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'Doctor not found' });
        res.json({ message: 'Doctor removed', deleted: result.rows[0] });
    } catch (err) {
        if (err.code === '23503') return res.status(409).json({ error: 'Cannot delete doctor with existing prescriptions' });
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
