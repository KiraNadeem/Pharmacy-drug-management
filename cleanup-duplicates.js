const pool = require('./server/db');

async function dedupeCustomers(client) {
  const groups = await client.query(`
    WITH normalized AS (
      SELECT customer_id,
             COALESCE(NULLIF(LOWER(TRIM(email)),''), LOWER(TRIM(name || '|' || COALESCE(phone,'')))) AS key_value
      FROM customer
    ),
    duplicates AS (
      SELECT key_value,
             MIN(customer_id) AS keep_id,
             ARRAY_AGG(customer_id ORDER BY customer_id) AS ids,
             COUNT(*) AS count
      FROM normalized
      GROUP BY key_value
      HAVING COUNT(*) > 1
    )
    SELECT keep_id, ids FROM duplicates;
  `);

  let deleted = 0;
  for (const row of groups.rows) {
    const keepId = row.keep_id;
    const dupIds = row.ids.filter(id => id !== keepId);
    if (dupIds.length === 0) continue;

    await client.query(`UPDATE sale_history SET customer_id=$1 WHERE customer_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`UPDATE prescription SET customer_id=$1 WHERE customer_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`DELETE FROM customer WHERE customer_id=ANY($1)`, [dupIds]);
    deleted += dupIds.length;
  }
  return deleted;
}

async function dedupeCompanies(client) {
  const groups = await client.query(`
    WITH normalized AS (
      SELECT company_id,
             LOWER(TRIM(name)) AS name_norm,
             NULLIF(LOWER(TRIM(license_no)), '') AS license_norm
      FROM company
    ),
    duplicates AS (
      SELECT COALESCE(license_norm, name_norm) AS key_value,
             MIN(company_id) AS keep_id,
             ARRAY_AGG(company_id ORDER BY company_id) AS ids,
             COUNT(*) AS count
      FROM normalized
      GROUP BY COALESCE(license_norm, name_norm)
      HAVING COUNT(*) > 1
    )
    SELECT keep_id, ids FROM duplicates;
  `);

  let deleted = 0;
  for (const row of groups.rows) {
    const keepId = row.keep_id;
    const dupIds = row.ids.filter(id => id !== keepId);
    if (dupIds.length === 0) continue;

    await client.query(`UPDATE supplier SET company_id=$1 WHERE company_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`DELETE FROM company WHERE company_id=ANY($1)`, [dupIds]);
    deleted += dupIds.length;
  }
  return deleted;
}

async function dedupeSuppliers(client) {
  const groups = await client.query(`
    WITH normalized AS (
      SELECT supplier_id,
             company_id,
             LOWER(TRIM(contact_person)) AS contact_person_norm,
             LOWER(TRIM(COALESCE(phone, ''))) AS phone_norm,
             LOWER(TRIM(COALESCE(email, ''))) AS email_norm
      FROM supplier
    ),
    duplicates AS (
      SELECT company_id,
             contact_person_norm,
             phone_norm,
             email_norm,
             MIN(supplier_id) AS keep_id,
             ARRAY_AGG(supplier_id ORDER BY supplier_id) AS ids,
             COUNT(*) AS count
      FROM normalized
      GROUP BY company_id, contact_person_norm, phone_norm, email_norm
      HAVING COUNT(*) > 1
    )
    SELECT keep_id, ids FROM duplicates;
  `);

  let deleted = 0;
  for (const row of groups.rows) {
    const keepId = row.keep_id;
    const dupIds = row.ids.filter(id => id !== keepId);
    if (dupIds.length === 0) continue;

    await client.query(`UPDATE purchase_order SET supplier_id=$1 WHERE supplier_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`DELETE FROM supplier WHERE supplier_id=ANY($1)`, [dupIds]);
    deleted += dupIds.length;
  }
  return deleted;
}

async function dedupeDrugs(client) {
  const groups = await client.query(`
    WITH normalized AS (
      SELECT drug_id,
             LOWER(TRIM(name)) AS name_norm,
             COALESCE(barcode, '') AS barcode_norm,
             COALESCE(type, '') AS type_norm,
             COALESCE(dose, '') AS dose_norm,
             COALESCE(description, '') AS description_norm,
             COALESCE(price::TEXT, '') AS price_norm,
             COALESCE(cost_price::TEXT, '') AS cost_price_norm,
             COALESCE(selling_price::TEXT, '') AS selling_price_norm,
             COALESCE(reorder_level::TEXT, '') AS reorder_level_norm
      FROM drug
    ),
    duplicates AS (
      SELECT name_norm,
             barcode_norm,
             type_norm,
             dose_norm,
             description_norm,
             price_norm,
             cost_price_norm,
             selling_price_norm,
             reorder_level_norm,
             MIN(drug_id) AS keep_id,
             ARRAY_AGG(drug_id ORDER BY drug_id) AS ids,
             COUNT(*) AS count
      FROM normalized
      GROUP BY name_norm, barcode_norm, type_norm, dose_norm, description_norm,
               price_norm, cost_price_norm, selling_price_norm, reorder_level_norm
      HAVING COUNT(*) > 1
    )
    SELECT keep_id, ids FROM duplicates;
  `);

  let deleted = 0;
  for (const row of groups.rows) {
    const keepId = row.keep_id;
    const dupIds = row.ids.filter(id => id !== keepId);
    if (dupIds.length === 0) continue;

    const allIds = [keepId, ...dupIds];
    const invRes = await client.query(`SELECT quantity FROM inventory WHERE drug_id = ANY($1)`, [allIds]);
    const totalQty = invRes.rows.reduce((sum, r) => sum + Number(r.quantity || 0), 0);

    if (totalQty > 0) {
      await client.query(`DELETE FROM inventory WHERE drug_id = ANY($1)`, [allIds]);
      await client.query(`INSERT INTO inventory (drug_id, quantity, location_shelf) VALUES ($1, $2, $3)`, [keepId, totalQty, 'Unassigned']);
    }

    await client.query(`UPDATE purchase_item SET drug_id=$1 WHERE drug_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`UPDATE sale_item SET drug_id=$1 WHERE drug_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`UPDATE batch SET drug_id=$1 WHERE drug_id=ANY($2)`, [keepId, dupIds]);
    await client.query(`DELETE FROM drug WHERE drug_id=ANY($1)`, [dupIds]);
    deleted += dupIds.length;
  }
  return deleted;
}

async function dedupePurchaseOrders(client) {
  const groups = await client.query(`
    WITH order_items AS (
      SELECT order_id,
             ARRAY_AGG(drug_id || '|' || quantity || '|' || unit_price || '|' || COALESCE(batch_no, '') || '|' || COALESCE(expiry_date::TEXT, '') ORDER BY drug_id, quantity, unit_price, batch_no, expiry_date) AS item_signature
      FROM purchase_item
      GROUP BY order_id
    ),
    order_keys AS (
      SELECT po.order_id,
             po.supplier_id,
             po.staff_id,
             po.order_date,
             COALESCE(po.delivery_status, '') AS delivery_status,
             COALESCE(po.payment_status, '') AS payment_status,
             oi.item_signature
      FROM purchase_order po
      JOIN order_items oi ON po.order_id = oi.order_id
    ),
    duplicates AS (
      SELECT supplier_id,
             staff_id,
             order_date,
             delivery_status,
             payment_status,
             item_signature,
             MIN(order_id) AS keep_id,
             ARRAY_AGG(order_id ORDER BY order_id) AS ids,
             COUNT(*) AS count
      FROM order_keys
      GROUP BY supplier_id, staff_id, order_date, delivery_status, payment_status, item_signature
      HAVING COUNT(*) > 1
    )
    SELECT keep_id, ids FROM duplicates;
  `);

  let deleted = 0;
  for (const row of groups.rows) {
    const keepId = row.keep_id;
    const dupIds = row.ids.filter(id => id !== keepId);
    if (dupIds.length === 0) continue;

    await client.query(`DELETE FROM purchase_item WHERE order_id=ANY($1)`, [dupIds]);
    await client.query(`DELETE FROM purchase_order WHERE order_id=ANY($1)`, [dupIds]);
    deleted += dupIds.length;
  }
  return deleted;
}

async function runCleanup() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const customers = await dedupeCustomers(client);
    const companies = await dedupeCompanies(client);
    const suppliers = await dedupeSuppliers(client);
    const drugs = await dedupeDrugs(client);
    const purchaseOrders = await dedupePurchaseOrders(client);
    await client.query('COMMIT');
    console.log('Cleanup complete');
    console.log(`Customers removed: ${customers}`);
    console.log(`Companies removed: ${companies}`);
    console.log(`Suppliers removed: ${suppliers}`);
    console.log(`Drugs removed: ${drugs}`);
    console.log(`Purchase orders removed: ${purchaseOrders}`);
  } catch (err) {
    console.error('Cleanup failed:', err.message);
    await client.query('ROLLBACK');
  } finally {
    client.release();
    await pool.end();
  }
}

runCleanup().catch(err => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
