const express = require('express');
const router = express.Router();
const pool = require('../db');
const bcrypt = require('bcrypt');
const { createToken, normalizeRole, requireAuth, requireRoles } = require('../auth');

const VALID_ROLES = ['manager', 'pharmacist', 'technician', 'cashier', 'doctor'];

router.get('/me', requireAuth, async (req, res) => {
    res.json({ staff: req.user });
});

router.get('/doctors', requireAuth, requireRoles('manager', 'pharmacist', 'doctor'), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT staff_id, name FROM staff WHERE role = 'doctor' ORDER BY name`
        );
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/', requireAuth, requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT staff_id, name, role, phone, email, dob, address FROM staff ORDER BY name`
        );
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// These named routes MUST be above /:id
router.get('/check-email', async (req, res) => {
    try {
        const { email } = req.query;
        if (!email) {
            return res.status(400).json({ error: 'Email is required' });
        }
        const result = await pool.query(
            `SELECT staff_id, name FROM staff WHERE email = $1`, [email]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Email not found' });
        }
        res.json({ exists: true, user: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/login', async (req, res) => {
    try {
        console.log('POST /api/staff/login body:', req.body);
        const { email, password } = req.body;
        if (!email || !password) {
            console.log('Login validation failed: missing email or password');
            return res.status(400).json({ error: 'Email and password required' });
        }
        const result = await pool.query(
            `SELECT * FROM staff WHERE email = $1`, [email]
        );
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        const staff = result.rows[0];
        const isValid = await bcrypt.compare(password, staff.password_hash);
        if (!isValid) {
            console.log('Login failed: invalid credentials for', email);
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        await pool.query(
            `INSERT INTO login_log (staff_id) VALUES ($1)`, [staff.staff_id]
        );
        const payload = {
            message: 'Login successful',
            token: createToken(staff),
            staff: {
                staff_id: staff.staff_id,
                name: staff.name,
                role: normalizeRole(staff.role),
                email: staff.email
            }
        };
        console.log('Login success for', email);
        res.json(payload);
    } catch (err) {
        console.error('Login route error:', err && err.stack ? err.stack : err);
        res.status(500).json({ error: 'Server error during login' });
    }
});

router.post('/reset-password', requireAuth, requireRoles('manager'), async (req, res) => {
    try {
        const { email, newPassword } = req.body;
        if (!email || !newPassword) {
            return res.status(400).json({ error: 'Email and new password required' });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }
        const password_hash = await bcrypt.hash(newPassword, 10);
        const result = await pool.query(
            `UPDATE staff SET password_hash = $1 WHERE email = $2 RETURNING staff_id`,
            [password_hash, email]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Staff not found' });
        }
        res.json({ message: 'Password reset successful' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', requireAuth, requireRoles('manager'), async (req, res) => {
    try {
        const { name, role, phone, address, email, dob, password } = req.body;
        const cleanName = name ? name.trim() : '';
        const cleanEmail = email ? email.trim().toLowerCase() : '';
        const cleanPhone = phone ? phone.trim() : null;
        const cleanAddress = address ? address.trim() : null;
        const cleanDob = dob ? dob.trim() : null;
        if (cleanDob) {
            const yearPart = cleanDob.split('-')[0];
            if (yearPart && (yearPart.length > 4 || Number(yearPart) < 1900 || Number(yearPart) > 2200)) {
                return res.status(400).json({ error: 'Invalid date of birth. Year must be between 1900 and 2200 with 4 digits' });
            }
        }
        if (!cleanName) {
            return res.status(400).json({ error: 'Staff name is required and cannot be empty or whitespace only' });
        }
        if (cleanPhone) {
            const digitsOnly = cleanPhone.replace(/\D/g, '');
            if (!digitsOnly || digitsOnly.length < 7 || digitsOnly.length > 15) {
                return res.status(400).json({ error: 'Phone number must contain between 7 and 15 digits' });
            }
        }
        if (!cleanEmail) {
            return res.status(400).json({ error: 'Email is required and cannot be empty or whitespace only' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ error: 'Invalid email format' });
        }
        if (!password || password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }
        const cleanRole = role ? String(role).toLowerCase().trim() : '';
        if (!VALID_ROLES.includes(cleanRole)) {
            return res.status(400).json({ error: 'Invalid staff role. Must be one of: ' + VALID_ROLES.join(', ') });
        }
        const password_hash = await bcrypt.hash(password, 10);
        const result = await pool.query(
            `INSERT INTO staff (name, role, phone, address, email, dob, password_hash)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING staff_id, name, role, email`,
            [name, cleanRole, phone || null, address || null,
             email, dob || null, password_hash]
        );
        res.status(201).json({ message: 'Staff created', staff: result.rows[0] });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ error: 'Email already registered' });
        }
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', requireAuth, requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT staff_id, name, role, phone, email, dob, address
             FROM staff WHERE staff_id = $1`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Staff not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.put('/:id', requireAuth, requireRoles('manager'), async (req, res) => {
    try {
        const { name, role, phone, address, email, dob } = req.body;
        const cleanRole = role ? normalizeRole(role) : null;
        const result = await pool.query(
            `UPDATE staff
             SET name = COALESCE($1, name),
                 role = COALESCE($2, role),
                 phone = COALESCE($3, phone),
                 address = COALESCE($4, address),
                 email = COALESCE($5, email),
                 dob = COALESCE($6, dob)
             WHERE staff_id = $7
             RETURNING staff_id, name, role, email`,
            [name, cleanRole, phone, address, email, dob, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Staff not found' });
        }
        res.json({ message: 'Staff updated', staff: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireAuth, requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM staff WHERE staff_id = $1 RETURNING staff_id, name`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Staff not found' });
        }
        res.json({ message: 'Staff removed', deleted: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
