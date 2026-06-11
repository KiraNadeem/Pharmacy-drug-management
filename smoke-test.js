(async function(){
  try {
    const base = 'http://localhost:5001/api';
    const log = (tag, obj) => console.log(tag + ': ' + JSON.stringify(obj, null, 2));

    // Login
    let r = await fetch(base + '/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@pharmacy.com', password: 'admin123' })
    });
    const login = await r.json();
    if (!r.ok) throw new Error('Login failed: ' + (login.error || JSON.stringify(login)));
    log('LOGIN', login);
    const token = login.token;

    const headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token };

    // Create customer
    r = await fetch(base + '/customers', { method: 'POST', headers, body: JSON.stringify({ name: 'Smoke Customer', phone: '123456', address: '123 Test St', email: 'smoke@test.local' }) });
    const customer = await r.json();
    if (!r.ok) throw new Error('Create customer failed: ' + (customer.error || JSON.stringify(customer)));
    log('CUSTOMER', customer);

    // Create drug
    r = await fetch(base + '/drugs', { method: 'POST', headers, body: JSON.stringify({ name: 'SmokeDrug', selling_price:150, cost_price:80, initial_stock:5, reorder_level:2 }) });
    const drug = await r.json();
    if (!r.ok) throw new Error('Create drug failed: ' + (drug.error || JSON.stringify(drug)));
    log('DRUG', drug);

    const drugId = drug.drug.drug_id || drug.drug_id || (drug.drug && drug.drug.drug_id);
    if (!drugId) throw new Error('Cannot determine drug_id from response');

    // Create sale
    const saleBody = { customer_id: customer.customer_id, taxable: false, items: [{ drug_id: drugId, quantity:1, unit_price:150, discount:0 }] };
    r = await fetch(base + '/sales', { method: 'POST', headers, body: JSON.stringify(saleBody) });
    const sale = await r.json();
    if (!r.ok) throw new Error('Create sale failed: ' + (sale.error || JSON.stringify(sale)));
    log('SALE', sale);

    console.log('\nSMOKE TESTS COMPLETED SUCCESSFULLY');
  } catch (err) {
    console.error('SMOKE TEST ERROR:', err.message);
    process.exitCode = 2;
  }
})();
