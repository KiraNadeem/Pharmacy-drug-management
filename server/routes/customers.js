const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);
router.use(requireRoles('manager', 'pharmacist', 'cashier', 'doctor'));

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM customer ORDER BY name`
        );
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM customer WHERE customer_id=$1`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    try {
        const { name, phone, address, email } = req.body;
        const cleanName = name ? name.trim() : '';
        const cleanPhone = phone ? phone.trim() : null;
        const cleanEmail = email ? email.trim().toLowerCase() : null;

        if (!cleanName) {
            return res.status(400).json({ error: 'Customer name is required' });
        }
        if (cleanPhone) {
            // Only allow digits, dashes, spaces, parentheses, plus sign
            if (/[^\d\s\-\(\)\+]/.test(cleanPhone)) {
                return res.status(400).json({ error: 'Phone number can only contain digits, dashes, spaces, parentheses and +' });
            }
            const digitsOnly = cleanPhone.replace(/\D/g, '');
            if (!digitsOnly || digitsOnly.length < 7 || digitsOnly.length > 15) {
                return res.status(400).json({ error: 'Phone number must contain between 7 and 15 digits' });
            }
        }
        if (cleanEmail) {
            const emailExists = await pool.query(
                `SELECT customer_id FROM customer WHERE LOWER(TRIM(email)) = $1`,
                [cleanEmail]
            );
            if (emailExists.rows.length > 0) {
                return res.status(409).json({ error: 'A customer with this email already exists' });
            }
        }

        const duplicateCustomer = await pool.query(
            `SELECT customer_id FROM customer
             WHERE LOWER(TRIM(name)) = $1
               AND COALESCE(NULLIF(TRIM(phone), ''), '') = COALESCE(NULLIF($2, ''), '')`,
            [cleanName.toLowerCase(), cleanPhone]
        );
        if (duplicateCustomer.rows.length > 0) {
            return res.status(409).json({ error: 'A customer with this name and phone already exists' });
        }

        const result = await pool.query(
            `INSERT INTO customer (name, phone, address, email)
             VALUES ($1,$2,$3,$4) RETURNING *`,
            [cleanName, cleanPhone, address || null, cleanEmail]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.put('/:id', async (req, res) => {
    try {
        const { name, phone, address, email } = req.body;
        if (name !== undefined) {
            const cleanName = name.trim();
            if (!cleanName) return res.status(400).json({ error: 'Customer name cannot be empty' });
        }
        if (email !== undefined && email !== null && email.trim()) {
            const cleanEmail = email.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                return res.status(400).json({ error: 'Invalid email format' });
            }
        }
        const result = await pool.query(
            `UPDATE customer
             SET name = COALESCE($1, name),
                 phone = COALESCE($2, phone),
                 address = COALESCE($3, address),
                 email = COALESCE($4, email)
             WHERE customer_id = $5 RETURNING *`,
            [name ? name.trim() : null, phone, address, email ? email.trim().toLowerCase() : null, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM customer WHERE customer_id=$1 RETURNING customer_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        res.json({ message: 'Customer deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
