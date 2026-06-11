require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({
    user:     process.env.DB_USER,
    host:     process.env.DB_HOST,
    database: process.env.DB_DATABASE,
    password: process.env.DB_PASSWORD,
    port:     process.env.DB_PORT,
});

pool.connect((err, client, release) => {
    if (err) {
        console.error('Database connection failed:', err.message);
    } else {
        console.log('Connected to PostgreSQL successfully.');
        release();
    }
});

async function ensureSchema() {
    try {
        await pool.query(`ALTER TABLE drug ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true`);
        await pool.query(`ALTER TABLE drug ADD COLUMN IF NOT EXISTS archived_at timestamptz`);
        await pool.query(`ALTER TABLE staff ADD COLUMN IF NOT EXISTS role varchar(50) DEFAULT 'cashier'`);
        // ensure prescription.doctor_id allows NULL to support free-text doctor names
        try {
            await pool.query(`ALTER TABLE prescription ALTER COLUMN doctor_id DROP NOT NULL`);
        } catch (e) {
            // ignore if table/column doesn't exist yet
        }
        // Fix foreign key constraint to reference staff instead of doctor table
        try {
            await pool.query(`ALTER TABLE prescription DROP CONSTRAINT prescription_doctor_id_fkey`);
            await pool.query(`ALTER TABLE prescription ADD CONSTRAINT prescription_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES staff(staff_id) ON DELETE SET NULL`);
        } catch (e) {
            // ignore if constraint already fixed or table doesn't exist
        }
    } catch (err) {
        console.warn('Schema ensure warning:', err.message);
    }
}

ensureSchema().catch(err => console.error('Schema initialization failed:', err.message));

async function seedDoctors() {
    try {
        const count = await pool.query(`SELECT COUNT(*) AS count FROM staff WHERE role = 'doctor'`);
        if (count.rows.length && Number(count.rows[0].count) > 0) {
            return;
        }

        const passwordHash = await bcrypt.hash('doctor123', 10);
        const doctors = [
            ['Dr. Ayesha Khan', 'doctor', 'ayesha.khan@pharmacy.com'],
            ['Dr. Omar Malik', 'doctor', 'omar.malik@pharmacy.com'],
            ['Dr. Sana Tahir', 'doctor', 'sana.tahir@pharmacy.com'],
            ['Dr. Faisal Zaman', 'doctor', 'faisal.zaman@pharmacy.com'],
            ['Dr. Mehwish Iqbal', 'doctor', 'mehwish.iqbal@pharmacy.com']
        ];

        for (const [name, role, email] of doctors) {
            await pool.query(
                `INSERT INTO staff (name, role, email, password_hash)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (email) DO NOTHING`,
                [name, role, email, passwordHash]
            );
        }

        console.log('Seeded default doctor accounts. Password for each doctor is doctor123');
    } catch (err) {
        console.warn('Seed doctors warning:', err.message);
    }
}

seedDoctors().catch(err => console.error('Doctor seed failed:', err.message));

module.exports = pool;