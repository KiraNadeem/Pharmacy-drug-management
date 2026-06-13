require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    user:     process.env.DB_USER,
    host:     process.env.DB_HOST,
    database: process.env.DB_DATABASE,
    password: process.env.DB_PASSWORD,
    port:     process.env.DB_PORT,
    ssl: {
        rejectUnauthorized: false // Required for Neon and most cloud-hosted PostgreSQL
    }
});

// Test connection
pool.connect((err, client, release) => {
    if (err) {
        console.error('Database connection failed:', err.stack);
    } else {
        console.log('Connected to PostgreSQL successfully.');
        release();
    }
});

// Run Schema Updates
async function ensureSchema() {
    const queries = [
        `ALTER TABLE drug ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true`,
        `ALTER TABLE drug ADD COLUMN IF NOT EXISTS archived_at timestamptz`,
        `ALTER TABLE staff ADD COLUMN IF NOT EXISTS role varchar(50) DEFAULT 'cashier'`,
        `ALTER TABLE staff ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true`,
        `ALTER TABLE prescription ALTER COLUMN doctor_id DROP NOT NULL`
    ];

    for (const query of queries) {
        try {
            await pool.query(query);
        } catch (err) {
            console.warn(`Schema adjustment query skipped/failed: ${err.message}`);
        }
    }

    // Ensure prescription.doctor_id references the doctor table
    try {
        await pool.query(`ALTER TABLE prescription DROP CONSTRAINT IF EXISTS prescription_doctor_id_fkey`);
        await pool.query(`ALTER TABLE prescription ADD CONSTRAINT prescription_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES doctor(doctor_id) ON DELETE SET NULL`);
    } catch (err) {
        console.warn('Constraint fix skipped:', err.message);
    }
}

// Initialize schema on startup
ensureSchema().catch(err => console.error('Schema initialization failed:', err.message));

module.exports = pool;