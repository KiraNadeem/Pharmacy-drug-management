const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);
router.use(requireRoles('manager', 'pharmacist', 'doctor'));

async function resolveDoctor(doctor_id, doctor_name) {
    if (doctor_id) {
        const result = await pool.query(
            `SELECT doctor_id, name FROM doctor WHERE doctor_id = $1`,
            [doctor_id]
        );
        return result.rows.length ? result.rows[0] : null;
    }

    if (!doctor_name || !doctor_name.trim()) return null;
    const result = await pool.query(
        `SELECT doctor_id, name FROM doctor WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [doctor_name.trim()]
    );
    return result.rows.length ? result.rows[0] : null;
}

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                p.*,
                c.name AS customer_name,
                COALESCE(d.name, p.doctor_name) AS doctor_name,
                s.name AS processed_by
            FROM prescription p
            JOIN customer c ON p.customer_id = c.customer_id
            LEFT JOIN staff s ON p.staff_id = s.staff_id
            LEFT JOIN doctor d ON p.doctor_id = d.doctor_id
            ORDER BY p.date DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT p.*, c.name AS customer_name,
                   COALESCE(d.name, p.doctor_name) AS doctor_name,
                   s.name AS processed_by
            FROM prescription p
            JOIN customer c ON p.customer_id = c.customer_id
            LEFT JOIN staff s ON p.staff_id = s.staff_id
            LEFT JOIN doctor d ON p.doctor_id = d.doctor_id
            WHERE p.prescription_id = $1
        `, [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Prescription not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    try {
        const { customer_id, doctor_id, doctor_name, notes, date, status } = req.body;
        if (!customer_id) {
            return res.status(400).json({ error: 'customer_id is required' });
        }
        const cleanDoctorName = doctor_name ? doctor_name.trim() : '';
        if (!doctor_id && !cleanDoctorName) {
            return res.status(400).json({ error: 'doctor selection is required (select a doctor or enter a name)' });
        }
        const cleanNotes = notes ? notes.trim() : null;

        let doctor = null;
        if (doctor_id) {
            const did = parseInt(doctor_id, 10);
            if (!Number.isFinite(did)) return res.status(400).json({ error: 'Invalid doctor_id' });
            const found = await resolveDoctor(did, null);
            if (!found) return res.status(400).json({ error: 'Doctor not found for provided doctor_id' });
            doctor = found;
        } else if (doctor_name) {
            const found = await resolveDoctor(null, doctor_name);
            if (found) doctor = found;
            else doctor = { doctor_id: null, name: doctor_name.trim() };
        }

        // Validate date is not more than 4-digit year
        const finalDate = date ? date.trim() : null;
        if (finalDate && finalDate.length > 0) {
            const yearPart = finalDate.split('-')[0];
            if (yearPart && (yearPart.length > 4 || Number(yearPart) < 1900 || Number(yearPart) > 2200)) {
                return res.status(400).json({ error: 'Invalid date. Year must be between 1900 and 2200 with 4 digits' });
            }
        }
        const result = await pool.query(
            `INSERT INTO prescription (customer_id, doctor_id, doctor_name, staff_id, notes, date, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
            [customer_id, doctor.doctor_id || null, doctor.name || null, req.user.staff_id, cleanNotes, finalDate || new Date(), status || 'pending']
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.put('/:id', async (req, res) => {
    try {
        const { status, notes } = req.body;
        const validStatuses = ['pending', 'dispensed', 'expired'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: 'Invalid prescription status' });
        }
        const result = await pool.query(
            `UPDATE prescription
             SET status=$1, notes=COALESCE($2, notes), staff_id=$3
             WHERE prescription_id=$4 RETURNING *`,
            [status, notes || null, req.user.staff_id, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Prescription not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM prescription WHERE prescription_id=$1 RETURNING prescription_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Prescription not found' });
        }
        res.json({ message: 'Prescription deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
