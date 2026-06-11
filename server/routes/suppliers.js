const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);
router.use(requireRoles('manager', 'technician'));

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT s.*, c.name AS company_name, c.license_no
            FROM supplier s
            JOIN company c ON s.company_id = c.company_id
            ORDER BY s.supplier_id
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT s.*, c.name AS company_name, c.license_no
            FROM supplier s
            JOIN company c ON s.company_id = c.company_id
            WHERE s.supplier_id = $1
        `, [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Supplier not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    const client = await pool.connect();
    try {
        const { company_id, company_name, contact_person, phone, email, bank_details, license_number } = req.body;
        const cleanCompanyName = company_name ? company_name.trim() : null;
        const cleanLicense = license_number ? license_number.trim().toLowerCase() : null;
        const cleanContact = contact_person ? contact_person.trim() : null;
        const cleanPhone = phone ? phone.trim() : null;
        const cleanEmail = email ? email.trim().toLowerCase() : null;
        const cleanBank = bank_details ? bank_details.trim() : null;

        if (!company_id && (!cleanCompanyName || cleanCompanyName === '')) {
            return res.status(400).json({ error: 'company_name is required' });
        }
        if (cleanPhone) {
            if (/[^\d\s\-\(\)\+]/.test(cleanPhone)) {
                return res.status(400).json({ error: 'Phone number can only contain digits, dashes, spaces, parentheses and +' });
            }
            const digitsOnly = cleanPhone.replace(/\D/g, '');
            if (!digitsOnly || digitsOnly.length < 7 || digitsOnly.length > 15) {
                return res.status(400).json({ error: 'Phone number must contain between 7 and 15 digits' });
            }
        }
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            await client.query('ROLLBACK');
            client.release();
            return res.status(400).json({ error: 'Invalid email format' });
        }

        await client.query('BEGIN');
        let resolvedCompanyId = company_id;

        if (!resolvedCompanyId) {
            const existingCompany = await client.query(
                `SELECT company_id FROM company
                 WHERE LOWER(TRIM(name)) = $1
                    OR (license_no IS NOT NULL AND LOWER(TRIM(license_no)) = $2)
                 LIMIT 1`,
                [cleanCompanyName.toLowerCase(), cleanLicense]
            );
            if (existingCompany.rows.length > 0) {
                resolvedCompanyId = existingCompany.rows[0].company_id;
            } else {
                const company = await client.query(
                    `INSERT INTO company (name, license_no)
                     VALUES ($1,$2)
                     RETURNING company_id`,
                    [cleanCompanyName, license_number || null]
                );
                resolvedCompanyId = company.rows[0].company_id;
            }
        }

        const duplicateSupplier = await client.query(
            `SELECT supplier_id FROM supplier
             WHERE company_id = $1
               AND LOWER(TRIM(contact_person)) = $2
               AND COALESCE(LOWER(TRIM(phone)), '') = COALESCE($3, '')
               AND COALESCE(LOWER(TRIM(email)), '') = COALESCE($4, '')
             LIMIT 1`,
            [resolvedCompanyId, cleanContact ? cleanContact.toLowerCase() : '', cleanPhone ? cleanPhone.toLowerCase() : '', cleanEmail || '']
        );
        if (duplicateSupplier.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'A supplier with similar details already exists for this company' });
        }

        const result = await client.query(
            `INSERT INTO supplier (company_id, contact_person, phone, email, bank_details)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [resolvedCompanyId, cleanContact || cleanCompanyName, cleanPhone || null, cleanEmail || null, bank_details || null]
        );
        await client.query('COMMIT');
        res.status(201).json(result.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

router.put('/:id', async (req, res) => {
    try {
        const { contact_person, phone, email, bank_details } = req.body;
        const result = await pool.query(
            `UPDATE supplier
             SET contact_person = COALESCE($1, contact_person),
                 phone = COALESCE($2, phone),
                 email = COALESCE($3, email),
                 bank_details = COALESCE($4, bank_details)
             WHERE supplier_id = $5 RETURNING *`,
            [contact_person, phone, email, bank_details, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Supplier not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM supplier WHERE supplier_id=$1 RETURNING supplier_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Supplier not found' });
        }
        res.json({ message: 'Supplier deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
