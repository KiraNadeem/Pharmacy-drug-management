const pool = require('./server/db');

(async () => {
  try {
    // Find prescriptions with invalid doctor_ids
    const result = await pool.query(`
      SELECT p.prescription_id, p.doctor_id, p.doctor_name, p.customer_id
      FROM prescription p
      LEFT JOIN staff s ON p.doctor_id = s.staff_id
      WHERE p.doctor_id IS NOT NULL AND s.staff_id IS NULL
      LIMIT 10
    `);
    
    console.log('Invalid doctor_ids found:', result.rows);
    
    // Also check if there are any doctors in staff table
    const doctors = await pool.query('SELECT staff_id, name FROM staff WHERE role = \'doctor\' ORDER BY staff_id');
    console.log('\nValid doctors:', doctors.rows);
    
    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
})();
