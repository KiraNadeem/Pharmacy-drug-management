const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const { requireAuth, requireRoles } = require('../auth');

router.use(requireAuth);

router.get('/:staff_id', async (req, res) => {
    try {
        if (req.user.role !== 'manager' && Number(req.params.staff_id) !== Number(req.user.staff_id)) {
            return res.status(403).json({ error: 'You can only view your own inbox' });
        }
        const result = await pool.query(`
            SELECT
                m.*,
                s.name AS sender_name
            FROM inbox m
            JOIN staff s ON m.sender_id = s.staff_id
            WHERE m.receiver_id = $1
            ORDER BY m.sent_at DESC
        `, [req.params.staff_id]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', async (req, res) => {
    try {
        const { sender_id, receiver_id, message_text, type } = req.body;
        if (!receiver_id || !message_text) {
            return res.status(400).json({ error: 'receiver_id and message_text are required' });
        }
        const result = await pool.query(
            `INSERT INTO inbox (sender_id, receiver_id, message_text, type)
             VALUES ($1,$2,$3,$4) RETURNING *`,
            [req.user.staff_id, receiver_id, message_text, type || 'general']
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.patch('/:id/read', async (req, res) => {
    try {
        const msg = await pool.query(
            `SELECT receiver_id FROM inbox WHERE message_id=$1`, [req.params.id]
        );
        if (msg.rows.length === 0) {
            return res.status(404).json({ error: 'Message not found' });
        }
        if (req.user.role !== 'manager' && Number(msg.rows[0].receiver_id) !== Number(req.user.staff_id)) {
            return res.status(403).json({ error: 'You can only mark your own messages as read' });
        }
        const result = await pool.query(
            `UPDATE inbox SET is_read=true WHERE message_id=$1 RETURNING *`,
            [req.params.id]
        );
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', requireRoles('manager'), async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM inbox WHERE message_id=$1 RETURNING message_id`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Message not found' });
        }
        res.json({ message: 'Message deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
