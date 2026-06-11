const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);

router.get('/:staff_id', async (req, res) => {
    try {
        if (req.user.role !== 'manager' && Number(req.params.staff_id) !== Number(req.user.staff_id)) {
            return res.status(403).json({ error: 'You can only view your own login log' });
        }
        const result = await pool.query(`
            SELECT
                l.*,
                s.name AS staff_name,
                s.role
            FROM login_log l
            JOIN staff s ON l.staff_id = s.staff_id
            WHERE l.staff_id = $1
            ORDER BY l.login_time DESC
        `, [req.params.staff_id]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                l.*,
                s.name AS staff_name,
                s.role
            FROM login_log l
            JOIN staff s ON l.staff_id = s.staff_id
            ORDER BY l.login_time DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.patch('/:log_id/logout', async (req, res) => {
    try {
        const result = await pool.query(
            `UPDATE login_log SET logout_time=NOW()
             WHERE log_id=$1 RETURNING *`,
            [req.params.log_id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Log not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM login_log WHERE log_id=$1 RETURNING log_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Log not found' });
        }
        res.json({ message: 'Log deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
