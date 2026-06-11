const pool = require('./server/db');

(async () => {
  try {
    const constraints = await pool.query(`
      SELECT conname, pg_get_constraintdef(oid) as def
      FROM pg_constraint 
      WHERE conrelid = 'prescription'::regclass AND contype = 'f'
    `);
    console.log('Prescription foreign keys:');
    constraints.rows.forEach(r => console.log(`  ${r.conname}: ${r.def}`));
    
    process.exit(0);
  } catch(e) { 
    console.error(e.message); 
    process.exit(1); 
  }
})();
