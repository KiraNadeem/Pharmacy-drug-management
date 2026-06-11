const pool = require('./server/db');

(async () => {
  try {
    const constraint = await pool.query("SELECT pg_get_constraintdef(oid) as def FROM pg_constraint WHERE conname='prescription_doctor_id_fkey'");
    console.log('Updated constraint:', constraint.rows[0].def);
    process.exit(0);
  } catch(e) { 
    console.error('Error:', e.message); 
    process.exit(1); 
  }
})();
