(async function(){
  try {
    const base = 'http://localhost:5001/api';
    const log = (tag, obj) => console.log(tag + ': ' + JSON.stringify(obj, null, 2));

    const fetchJson = async (url, opts={}) => { const r = await fetch(url, opts); const j = await r.json(); return { ok: r.ok, body: j, status: r.status }; };

    // Login
    let res = await fetchJson(base + '/staff/login', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email:'admin@pharmacy.com', password:'admin123' }) });
    if (!res.ok) throw new Error('Login failed: ' + JSON.stringify(res.body));
    log('LOGIN', res.body);
    const token = res.body.token;
    const headers = { 'Content-Type':'application/json', 'Authorization': 'Bearer ' + token };

    // Create customer
    res = await fetchJson(base + '/customers', { method:'POST', headers, body: JSON.stringify({ name:'Ext Customer', phone:'000', address:'X', email:'ext@test' }) });
    if (!res.ok) throw new Error('Create customer failed: ' + JSON.stringify(res.body));
    const customer = res.body; log('CUSTOMER', customer);

    // Create drug
    res = await fetchJson(base + '/drugs', { method:'POST', headers, body: JSON.stringify({ name:'ExtDrug', selling_price:200, cost_price:120, initial_stock:0, reorder_level:5 }) });
    if (!res.ok) throw new Error('Create drug failed: ' + JSON.stringify(res.body));
    const drug = res.body.drug; log('DRUG', drug);
    const drugId = drug.drug_id;

    // Create company
      res = await fetchJson(base + '/companies', { method:'POST', headers, body: JSON.stringify({ name:'ExtCo', address:'Addr', license_no:'L123' }) });
      let company;
      if (!res.ok) {
        // Try to find existing company with same license
        const list = await fetchJson(base + '/companies', { method:'GET', headers });
        company = (list.body || []).find(c => c.license_no === 'L123' || c.name === 'ExtCo');
        if (!company) throw new Error('Create company failed: ' + JSON.stringify(res.body));
      } else {
        company = res.body;
      }
      log('COMPANY', company);

    // Create supplier
    res = await fetchJson(base + '/suppliers', { method:'POST', headers, body: JSON.stringify({ company_id: company.company_id, contact_person:'Supp', phone:'111', email:'sup@x' }) });
    if (!res.ok) throw new Error('Create supplier failed: ' + JSON.stringify(res.body));
    const supplier = res.body; log('SUPPLIER', supplier);

    // Create purchase order
    const items = [{ drug_id: drugId, quantity:10, unit_price:110, expiry_date: new Date(Date.now()+1000*60*60*24*90).toISOString().split('T')[0], batch_no: 'B-EXT-1' }];
    res = await fetchJson(base + '/purchase-orders', { method:'POST', headers, body: JSON.stringify({ supplier_id: supplier.supplier_id, items }) });
    if (!res.ok) throw new Error('Create PO failed: ' + JSON.stringify(res.body));
    const po = res.body; log('PO_CREATED', po);

    // Check inventory (should be 0)
    res = await fetchJson(base + '/inventory', { method:'GET', headers });
    const beforeInv = res.body.find(i => i.drug_id === drugId) || null;
    log('INVENTORY_BEFORE', beforeInv);

    // Mark PO delivered
    res = await fetchJson(base + '/purchase-orders/' + po.order_id + '/status', { method:'PUT', headers, body: JSON.stringify({ delivery_status:'delivered' }) });
    if (!res.ok) throw new Error('Mark delivered failed: ' + JSON.stringify(res.body));
    log('PO_DELIVERED', res.body);

    // Check inventory again
    res = await fetchJson(base + '/inventory', { method:'GET', headers });
    const afterInv = res.body.find(i => i.drug_id === drugId) || null;
    log('INVENTORY_AFTER', afterInv);

    if (!afterInv || (beforeInv && afterInv.quantity <= beforeInv.quantity)) {
      throw new Error('Inventory not increased after delivery');
    }

    // Create sale for delivered stock
    res = await fetchJson(base + '/sales', { method:'POST', headers, body: JSON.stringify({ customer_id: customer.customer_id, taxable:false, items:[{ drug_id: drugId, quantity:1, unit_price:200, discount:0 }] }) });
    if (!res.ok) throw new Error('Sale after delivery failed: ' + JSON.stringify(res.body));
    log('SALE_AFTER_DELIVERY', res.body);

    console.log('\nEXTENDED SMOKE TESTS COMPLETED SUCCESSFULLY');
  } catch (err) {
    console.error('EXTENDED SMOKE TEST ERROR:', err && err.stack ? err.stack : err);
    process.exitCode = 2;
  }
})();
