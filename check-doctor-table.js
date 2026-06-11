const pool = require('./server/db');

(async () => {
  try {
    const tables = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");
    console.log('Tables:', tables.rows.map(r => r.tablename).sort());
    
    try {
      const doctors = await pool.query('SELECT COUNT(*) as cnt FROM doctor');
      console.log('\nDoctor table exists. Rows:', doctors.rows[0].cnt);
      
      const docRows = await pool.query('SELECT * FROM doctor LIMIT 5');
      console.log('Sample doctors:', docRows.rows);
    } catch (e) {
      console.log('\nDoctor table does NOT exist:', e.message);
    }
    
    process.exit(0);
  } catch(e) { 
    console.error('Error:', e.message); 
    process.exit(1); 
  }
})();
