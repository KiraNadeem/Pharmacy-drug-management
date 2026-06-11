const bcrypt = require('bcrypt');
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_DATABASE,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

async function createAdmin() {
    try {
        // Hash the password 'admin123'
        const password_hash = await bcrypt.hash('admin123', 10);
        
        // Insert admin user
        const result = await pool.query(`
            INSERT INTO staff (name, role, email, password_hash)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
            RETURNING staff_id, name, role, email
        `, ['Admin User', 'manager', 'admin@pharmacy.com', password_hash]);
        
        console.log('Admin user created.');
        console.log(`   ID: ${result.rows[0].staff_id}`);
        console.log(`   Name: ${result.rows[0].name}`);
        console.log(`   Email: ${result.rows[0].email}`);
        console.log(`   Password: admin123`);
        
        // Insert sample staff
        const pharmacistHash = await bcrypt.hash('pharma123', 10);
        await pool.query(`
            INSERT INTO staff (name, role, email, password_hash)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (email) DO NOTHING
        `, ['John Pharmacist', 'pharmacist', 'pharmacist@pharmacy.com', pharmacistHash]);
        
        const cashierHash = await bcrypt.hash('cash123', 10);
        await pool.query(`
            INSERT INTO staff (name, role, email, password_hash)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (email) DO NOTHING
        `, ['Sarah Cashier', 'cashier', 'cashier@pharmacy.com', cashierHash]);
        
        console.log('\nSample staff created:');
        console.log('   pharmacist@pharmacy.com / pharma123');
        console.log('   cashier@pharmacy.com / cash123');
        
    } catch (err) {
        console.error('Error:', err.message);
    } finally {
        pool.end();
    }
}

createAdmin();