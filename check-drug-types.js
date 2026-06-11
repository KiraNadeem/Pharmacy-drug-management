const pool = require('./server/db');

(async () => {
  try {
    const r = await pool.query(`
      SELECT LOWER(COALESCE(type, 'Unknown')) AS drug_type, COUNT(*) AS count 
      FROM drug 
      WHERE COALESCE(is_active, true) = TRUE 
      GROUP BY LOWER(COALESCE(type, 'Unknown'))
      ORDER BY count DESC
    `);
    console.log('Drug types from database (normalized):');
    console.log(JSON.stringify(r.rows, null, 2));
    
    process.exit(0);
  } catch(e) { 
    console.error(e.message); 
    process.exit(1); 
  }
})();
