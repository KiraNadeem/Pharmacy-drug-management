const API = '/api';

let authToken = null;
let currentUser = null;
let posCart = [];
let poItems = [];
let allDrugs = [];
let allCustomers = [];
let allDoctors = [];
let allPrescriptions = [];
let allSales = [];
let archivedDrugs = [];

const charts = {};
function destroyChart(key) {
    if (charts[key]) { charts[key].destroy(); charts[key] = null; }
}

const ROLE_TABS = {
    pharmacist:  ['dashboard','drugs','prescriptions','inventory','batches','sales'],
    manager:     ['dashboard','drugs','inventory','customers','prescriptions','sales','purchases','batches','suppliers','staff','reports'],
    cashier:     ['dashboard','sales','customers'],
    technician:  ['dashboard','drugs','inventory','batches','purchases','suppliers'],
    doctor:      ['dashboard','customers','prescriptions']
};

const TAB_LOADERS = {
    dashboard:    loadDashboard,
    drugs:        loadDrugs,
    inventory:    loadInventory,
    customers:    loadCustomers,
    prescriptions: () => { loadPrescriptions(); loadDoctors(); },
    sales:        loadSales,
    purchases:    () => { loadPurchaseOrders(); loadSuppliersForPO(); loadDrugsForPO(); },
    batches:      loadBatches,
    suppliers:    loadSuppliers,
    staff:        loadStaff,
    reports:      loadReports
};

const DROPDOWN_REQUIREMENTS = {
    prescriptions: ['customers'],
    sales:         ['drugs','customers'],
    purchases:     ['drugs','suppliers']
};

const TAB_LABELS = {
    dashboard:'Dashboard', drugs:'Drugs', inventory:'Inventory',
    customers:'Customers', prescriptions:'Prescriptions', sales:'Sales',
    purchases:'Purchases', batches:'Batches', suppliers:'Suppliers',
    staff:'Staff', reports:'Reports'
};

function getAllowedTabs() { return ROLE_TABS[currentUser?.role] || ['dashboard']; }
function canAccess(tab)   { return getAllowedTabs().includes(tab); }

// ---- TOGGLE PASSWORD ----
function togglePassword(inputId, icon) {
    const input = document.getElementById(inputId);
    if (input.type === 'password') {
        input.type = 'text';
        icon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    } else {
        input.type = 'password';
        icon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    }
}

// ---- AUTH FORMS ----
function showLogin() {
    document.querySelectorAll('.auth-form').forEach(f => f.style.display = 'none');
    const form = document.getElementById('login-form');
    form.style.display = 'block';
    form.classList.add('active');
}
function showForgotPassword() {
    document.querySelectorAll('.auth-form').forEach(f => f.style.display = 'none');
    const form = document.getElementById('forgot-form');
    form.style.display = 'block';
    form.classList.add('active');
}
function showResetPassword(email) {
    document.querySelectorAll('.auth-form').forEach(f => f.style.display = 'none');
    const form = document.getElementById('reset-form');
    form.style.display = 'block';
    document.getElementById('reset-email').value = email;
}

async function authFetch(url, options = {}) {
    if (authToken) {
        options.headers = options.headers || {};
        options.headers['Authorization'] = `Bearer ${authToken}`;
    }
    const res = await fetch(url, options);
    if (res.status === 401) { logout(); throw new Error('Session expired. Please login again.'); }
    if (res.status === 403) { throw new Error('You do not have permission for this action.'); }
    return res;
}

async function login() {
    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const errorDiv = document.getElementById('login-error');
    errorDiv.style.display = 'none';
    if (!email || !password) {
        errorDiv.textContent = 'Please enter email and password';
        errorDiv.style.display = 'block';
        return;
    }
    try {
        const res = await fetch(`${API}/staff/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const resClone = res.clone();
        let data;
        try { data = await res.json(); }
        catch (_) { const text = await resClone.text(); data = text ? { error: text } : { error: 'Empty server response' }; }
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        authToken  = data.token;
        currentUser = data.staff;
        localStorage.setItem('pharmacyToken', authToken);
        localStorage.setItem('pharmacyUser', JSON.stringify(currentUser));
        enterApp();
    } catch (e) {
        errorDiv.textContent = e.message;
        errorDiv.style.display = 'block';
    }
}

async function sendResetLink() {
    const errorDiv = document.getElementById('forgot-error');
    errorDiv.style.display = 'none';
    errorDiv.textContent = 'Password resets must be handled by a manager.';
    errorDiv.style.display = 'block';
}

async function resetPassword() {
    const errorDiv = document.getElementById('reset-error');
    errorDiv.style.display = 'none';
    errorDiv.textContent = 'Password resets must be handled by a manager.';
    errorDiv.style.display = 'block';
}

function logout() {
    localStorage.removeItem('pharmacyToken');
    localStorage.removeItem('pharmacyUser');
    authToken = null; currentUser = null; posCart = []; poItems = [];
    Object.keys(charts).forEach(k => destroyChart(k));
    document.getElementById('app').style.display = 'none';
    document.getElementById('auth-modal').style.display = 'flex';
    document.getElementById('login-email').value = '';
    document.getElementById('login-password').value = '';
}

function enterApp() {
    document.getElementById('auth-modal').style.display = 'none';
    document.getElementById('app').style.display = 'block';
    document.getElementById('current-user-name').textContent = currentUser.name;
    document.getElementById('current-user-role').textContent = currentUser.role;
    document.body.className = `role-${currentUser.role}`;
    buildNavigation();
    loadAllData();
}

// ---- NAVIGATION ----
function buildNavigation() {
    const nav = document.getElementById('main-nav');
    const allowed = getAllowedTabs();
    nav.innerHTML = '';
    allowed.forEach((tab, i) => {
        const btn = document.createElement('button');
        btn.className = `tab-btn ${i === 0 ? 'active' : ''}`;
        btn.textContent = TAB_LABELS[tab];
        btn.onclick = () => showTab(tab, btn);
        nav.appendChild(btn);
    });
    showTab(allowed[0], nav.children[0]);
}

function showTab(name, btnEl) {
    if (!canAccess(name)) {
        const first = getAllowedTabs()[0] || 'dashboard';
        return showTab(first, document.querySelector('.tab-btn'));
    }
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    const tabEl = document.getElementById(`tab-${name}`);
    if (tabEl) tabEl.classList.add('active');
    if (btnEl) btnEl.classList.add('active');
    if (TAB_LOADERS[name]) TAB_LOADERS[name]();
}

// ---- HELPERS ----
function setStatus(id, msg, type) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.className = `status-msg ${type}`;
    setTimeout(() => { if (el) el.textContent = ''; }, 5000);
}

function buildTable(headers, rows, rowFn) {
    if (!rows || !rows.length) return '<p class="text-muted">No records found.</p>';
    let html = `<table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>`;
    rows.forEach(r => html += rowFn(r));
    return html + '</tbody></table>';
}

function formatPKR(n) { return `PKR ${Number(n || 0).toFixed(2)}`; }

// ---- LOAD ALL DATA ----
async function loadAllData() {
    try {
        const allowed = new Set(getAllowedTabs());
        getAllowedTabs().forEach(tab => (DROPDOWN_REQUIREMENTS[tab] || []).forEach(dep => allowed.add(dep)));
        await Promise.all([...allowed].map(tab => TAB_LOADERS[tab] ? TAB_LOADERS[tab]() : Promise.resolve()));
        populateDropdowns();
    } catch (e) { console.error('Data load error:', e.message); }
}

// ---- DASHBOARD ----
async function loadDashboard() {
    try {
        const stats = await (await authFetch(`${API}/dashboard/stats`)).json();

        document.getElementById('stat-drugs').textContent        = stats.total_drugs || 0;
        document.getElementById('stat-customers').textContent    = stats.total_customers || 0;
        document.getElementById('stat-staff').textContent        = stats.total_staff || 0;
        document.getElementById('stat-sales-today').textContent  = stats.sales_today || 0;
        document.getElementById('stat-revenue-today').textContent= formatPKR(stats.revenue_today);
        document.getElementById('stat-total-revenue').textContent= formatPKR(stats.total_revenue);
        document.getElementById('stat-total-profit').textContent = formatPKR(stats.total_profit);
        document.getElementById('stat-low-stock').textContent    = stats.low_stock_count || 0;
        document.getElementById('stat-expiring').textContent     = (stats.expiring_batches || []).length;

        const recentEl = document.getElementById('dashboard-recent-sales');
        if (!stats.recent_sales || !stats.recent_sales.length) {
            recentEl.innerHTML = '<p class="text-muted">No sales yet.</p>';
        } else {
            recentEl.innerHTML = buildTable(
                ['ID','Customer','Served By','Amount'],
                stats.recent_sales,
                s => `<tr>
                    <td>#${s.history_id}</td>
                    <td>${s.customer_name || 'Walk-in'}</td>
                    <td>${s.served_by || '—'}</td>
                    <td>${formatPKR(s.total_amount)}</td>
                </tr>`
            );
        }

        const lowEl = document.getElementById('dashboard-low-stock');
        if (!stats.low_stock_drugs || !stats.low_stock_drugs.length) {
            lowEl.innerHTML = '<p class="text-muted">All drugs sufficiently stocked.</p>';
        } else {
            lowEl.innerHTML = buildTable(
                ['Drug','In Stock','Reorder At'],
                stats.low_stock_drugs,
                d => `<tr class="low-stock">
                    <td><strong>${d.name}</strong></td>
                    <td>${d.quantity}</td>
                    <td>${d.reorder_level}</td>
                </tr>`
            );
        }

        const expEl = document.getElementById('dashboard-expiring-batches');
        if (stats.expiring_batches && stats.expiring_batches.length) {
            expEl.innerHTML = buildTable(
                ['Drug','Batch','Expiry','Days Left'],
                stats.expiring_batches,
                b => {
                    const daysLeft = Math.ceil((new Date(b.date_of_expiry) - new Date()) / 86400000);
                    return `<tr class="expiring">
                        <td>${b.drug_name}</td>
                        <td>${b.batch_no}</td>
                        <td>${new Date(b.date_of_expiry).toLocaleDateString()}</td>
                        <td><strong>${daysLeft}d</strong></td>
                    </tr>`;
                }
            );
        } else {
            expEl.innerHTML = '<p class="text-muted">No expiring batches in next 30 days.</p>';
        }

        const invData = await (await authFetch(`${API}/inventory/chart/stock`)).json();
        destroyChart('dashStockBar');
        charts.dashStockBar = new Chart(document.getElementById('dashStockBar'), {
            type: 'bar',
            data: {
                labels: (invData||[]).map(i => i.drug_name),
                datasets: [{ label:'Units in Stock', data:(invData||[]).map(i => parseInt(i.stock_quantity)), backgroundColor:'#1565c0', borderRadius:4 }]
            },
            options: { responsive:true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true}} }
        });

        const typeData = await (await authFetch(`${API}/drugs/chart/types`)).json();
        destroyChart('dashDrugTypePie');
        charts.dashDrugTypePie = new Chart(document.getElementById('dashDrugTypePie'), {
            type: 'pie',
            data: {
                labels: (typeData||[]).map(d => d.drug_type),
                datasets: [{ data:(typeData||[]).map(d => parseInt(d.count)), backgroundColor:['#1565c0','#2e7d32','#e65100','#6a1b9a','#e53935','#00897b','#ff8f00'] }]
            },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });

        destroyChart('dashRevenueLine');
        if (canAccess('sales')) {
            const salesChart = await (await authFetch(`${API}/sales/chart/daily`)).json();
            charts.dashRevenueLine = new Chart(document.getElementById('dashRevenueLine'), {
                type: 'line',
                data: {
                    labels: (salesChart||[]).map(s => new Date(s.sale_day).toLocaleDateString()),
                    datasets: [
                        { label:'Revenue', data:(salesChart||[]).map(s => parseFloat(s.total_revenue)), borderColor:'#1565c0', backgroundColor:'rgba(21,101,192,0.1)', fill:true, tension:0.3 },
                        { label:'Profit',  data:(salesChart||[]).map(s => parseFloat(s.total_profit)),  borderColor:'#2e7d32', backgroundColor:'rgba(46,125,50,0.1)',    fill:true, tension:0.3 }
                    ]
                },
                options: { responsive:true, plugins:{legend:{position:'bottom'}}, scales:{y:{beginAtZero:true}} }
            });
        }

        const lowCount   = stats.low_stock_count || 0;
        const totalDrugs = stats.total_drugs || 1;
        destroyChart('dashStockStatusPie');
        charts.dashStockStatusPie = new Chart(document.getElementById('dashStockStatusPie'), {
            type: 'pie',
            data: {
                labels: ['Low Stock','Sufficient'],
                datasets: [{ data:[lowCount, totalDrugs - lowCount], backgroundColor:['#e53935','#2e7d32'] }]
            },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });

    } catch (e) { console.error('Dashboard error:', e.message); }
}

// ---- DRUGS ----
async function loadDrugs() {
    const container = document.getElementById('drug-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const drugs = await (await authFetch(`${API}/drugs`)).json();
        allDrugs = drugs;
        renderDrugTable(drugs);
        renderDrugCharts();
    } catch (e) { container.innerHTML = '<p class="status-msg error">Cannot connect to server.</p>'; }
}

async function loadArchivedDrugs() {
    const container = document.getElementById('archived-drug-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading archived drugs...</p>';
    try {
        const archived = await (await authFetch(`${API}/drugs/archived`)).json();
        archivedDrugs = archived;
        if (!archived.length) { container.innerHTML = '<p class="text-muted">No archived drugs found.</p>'; return; }
        container.innerHTML = buildTable(
            ['ID','Name','Type','Dose','Stock','Archived At',''],
            archived,
            d => `<tr>
                <td>${d.drug_id}</td>
                <td><strong>${d.name}</strong></td>
                <td>${d.type||'—'}</td>
                <td>${d.dose||'—'}</td>
                <td>${d.stock_quantity}</td>
                <td>${d.archived_at ? new Date(d.archived_at).toLocaleString() : '—'}</td>
                <td><button class="btn-sm" onclick="restoreDrug(${d.drug_id})">Restore</button></td>
            </tr>`
        );
    } catch (e) { container.innerHTML = `<p class="status-msg error">Error: ${e.message}</p>`; }
}

async function restoreDrug(id) {
    if (!confirm(`Restore drug #${id}?`)) return;
    try {
        const res = await authFetch(`${API}/drugs/${id}/restore`, { method:'POST' });
        if (!res.ok) throw new Error((await res.json()).error);
        setStatus('delete-status','Drug restored successfully.','success');
        loadDrugs(); loadArchivedDrugs(); loadInventory();
    } catch (e) { setStatus('delete-status','Error: ' + e.message,'error'); }
}

function renderDrugTable(drugs) {
    document.getElementById('drug-list').innerHTML = buildTable(
        ['ID','Name','Type','Dose','Cost','Sell Price','Stock','Status'],
        drugs,
        d => `<tr class="${d.needs_reorder ? 'low-stock' : ''}">
            <td>${d.drug_id}</td>
            <td><strong>${d.name}</strong></td>
            <td>${d.type||'—'}</td>
            <td>${d.dose||'—'}</td>
            <td>${formatPKR(d.cost_price)}</td>
            <td>${formatPKR(d.selling_price)}</td>
            <td>${d.stock_quantity}</td>
            <td><span class="badge ${d.needs_reorder ? 'danger' : 'success'}">${d.needs_reorder ? 'Low' : 'OK'}</span></td>
        </tr>`
    );
}

async function renderDrugCharts() {
    try {
        const typeData = await (await authFetch(`${API}/drugs/chart/types`)).json();
        destroyChart('drugTypePie');
        charts.drugTypePie = new Chart(document.getElementById('drugTypePie'), {
            type: 'pie',
            data: {
                labels: (typeData||[]).map(d => d.drug_type),
                datasets: [{ data:(typeData||[]).map(d => parseInt(d.count)), backgroundColor:['#1565c0','#2e7d32','#e65100','#6a1b9a','#e53935','#00897b','#ff8f00'] }]
            },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
        if (allDrugs.length) {
            const ranges = {'0-100':0,'100-500':0,'500-1000':0,'1000+':0};
            allDrugs.forEach(d => {
                const p = parseFloat(d.selling_price)||0;
                if (p<=100) ranges['0-100']++;
                else if (p<=500) ranges['100-500']++;
                else if (p<=1000) ranges['500-1000']++;
                else ranges['1000+']++;
            });
            destroyChart('drugPriceBar');
            charts.drugPriceBar = new Chart(document.getElementById('drugPriceBar'), {
                type: 'bar',
                data: { labels:Object.keys(ranges), datasets:[{ label:'Drugs', data:Object.values(ranges), backgroundColor:['#4caf50','#2196f3','#ff9800','#f44336'], borderRadius:4 }] },
                options: { responsive:true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true}} }
            });
            const lowCount = allDrugs.filter(d=>d.needs_reorder).length;
            destroyChart('drugStockPie');
            charts.drugStockPie = new Chart(document.getElementById('drugStockPie'), {
                type: 'pie',
                data: { labels:['Low Stock','Sufficient'], datasets:[{ data:[lowCount, allDrugs.length-lowCount], backgroundColor:['#e53935','#2e7d32'] }] },
                options: { responsive:true, plugins:{legend:{position:'bottom'}} }
            });
        }
    } catch(e) { console.error('Drug charts error:', e); }
}

function filterDrugs() {
    const search = document.getElementById('drug-search').value.toLowerCase();
    renderDrugTable(allDrugs.filter(d =>
        d.name.toLowerCase().includes(search) ||
        (d.barcode && d.barcode.toLowerCase().includes(search)) ||
        (d.type && d.type.toLowerCase().includes(search))
    ));
}

async function addDrug() {
    const name         = document.getElementById('d-name')?.value.trim();
    const selling_price= parseFloat(document.getElementById('d-sell')?.value);
    const cost_price   = parseFloat(document.getElementById('d-cost')?.value) || 0;
    const reorder_level= parseInt(document.getElementById('d-reorder')?.value);
    const initial_stock= parseInt(document.getElementById('d-stock')?.value);

    if (!name)                                          return setStatus('drug-status','Drug name is required','error');
    if (!Number.isFinite(selling_price) || selling_price <= 0) return setStatus('drug-status','Selling price must be a positive number','error');
    if (cost_price < 0)                                return setStatus('drug-status','Cost price cannot be negative','error');
    if (Number.isFinite(reorder_level) && reorder_level < 0)   return setStatus('drug-status','Reorder level cannot be negative','error');
    if (Number.isFinite(initial_stock) && initial_stock < 0)   return setStatus('drug-status','Opening stock cannot be negative','error');

    const body = {
        name,
        barcode:       document.getElementById('d-barcode')?.value.trim(),
        type:          document.getElementById('d-type')?.value,
        dose:          document.getElementById('d-dose')?.value.trim(),
        description:   document.getElementById('d-desc')?.value.trim(),
        cost_price,
        selling_price,
        reorder_level: Number.isFinite(reorder_level) ? reorder_level : 10,
        location_shelf:document.getElementById('d-shelf')?.value.trim(),
        initial_stock: Number.isFinite(initial_stock)  ? initial_stock  : 0
    };
    try {
        const res  = await authFetch(`${API}/drugs`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('drug-status',`Drug "${data.drug.name}" added.`,'success');
        loadDrugs(); loadInventory();
        ['d-name','d-barcode','d-type','d-dose','d-desc','d-cost','d-sell','d-shelf'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
        document.getElementById('d-reorder').value='10';
        document.getElementById('d-stock').value='0';
    } catch(e) { setStatus('drug-status','Error: ' + e.message,'error'); }
}

async function updateDrug() {
    const id = document.getElementById('u-id')?.value.trim();
    if (!id) return setStatus('update-status','Drug ID required','error');
    const body = {};
    const nameVal = document.getElementById('u-name')?.value.trim();
    if (nameVal !== undefined && nameVal !== '') body.name = nameVal;
    ['u-barcode','u-type','u-dose'].forEach(elId => {
        const raw = document.getElementById(elId)?.value;
        if (raw) body[elId.slice(2)] = raw.trim();
    });
    const costRaw    = document.getElementById('u-cost')?.value;
    const sellRaw    = document.getElementById('u-sell')?.value;
    const reorderRaw = document.getElementById('u-reorder')?.value;
    if (costRaw !== '') {
        const v = parseFloat(costRaw);
        if (!Number.isFinite(v) || v < 0) return setStatus('update-status','Cost price cannot be negative','error');
        body.cost_price = v;
    }
    if (sellRaw !== '') {
        const v = parseFloat(sellRaw);
        if (!Number.isFinite(v) || v <= 0) return setStatus('update-status','Selling price must be a positive number','error');
        body.selling_price = v;
    }
    if (reorderRaw !== '') {
        const v = parseInt(reorderRaw);
        if (!Number.isFinite(v) || v < 0) return setStatus('update-status','Reorder level cannot be negative','error');
        body.reorder_level = v;
    }
    if (!Object.keys(body).length) return setStatus('update-status','Enter at least one field to update','error');
    try {
        const res  = await authFetch(`${API}/drugs/${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('update-status','Drug updated.','success');
        loadDrugs(); loadInventory();
    } catch(e) { setStatus('update-status','Error: ' + e.message,'error'); }
}

async function deleteDrug() {
    const id = document.getElementById('del-id')?.value.trim();
    if (!id) return setStatus('delete-status','Drug ID required','error');
    if (!confirm(`Archive drug #${id}?`)) return;
    try {
        const res = await authFetch(`${API}/drugs/${id}`, { method:'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error);
        setStatus('delete-status','Drug archived.','success');
        loadDrugs(); loadInventory();
        document.getElementById('del-id').value = '';
    } catch(e) { setStatus('delete-status','Error: ' + e.message,'error'); }
}

// ---- INVENTORY ----
async function loadInventory() {
    const container = document.getElementById('inventory-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const inv = await (await authFetch(`${API}/inventory`)).json();
        container.innerHTML = buildTable(
            ['Drug','Type','Dose','In Stock','Reorder At','Shelf','Status'],
            inv,
            i => `<tr class="${i.low_stock?'low-stock':''}">
                <td><strong>${i.drug_name}</strong></td>
                <td>${i.type||'—'}</td>
                <td>${i.dose||'—'}</td>
                <td><strong>${i.quantity}</strong></td>
                <td>${i.reorder_level}</td>
                <td>${i.location_shelf||'—'}</td>
                <td><span class="badge ${i.low_stock?'danger':'success'}">${i.low_stock?'Reorder':'OK'}</span></td>
            </tr>`
        );
        const chartData = await (await authFetch(`${API}/inventory/chart/stock`)).json();
        const colors = (chartData||[]).map(i => {
            const row = (inv||[]).find(x => x.drug_name === i.drug_name);
            return row && row.low_stock ? '#e53935' : '#1565c0';
        });
        destroyChart('invStockBar');
        charts.invStockBar = new Chart(document.getElementById('invStockBar'), {
            type: 'bar',
            data: { labels:(chartData||[]).map(i=>i.drug_name), datasets:[{ label:'Stock', data:(chartData||[]).map(i=>parseInt(i.stock_quantity)), backgroundColor:colors, borderRadius:4 }] },
            options: { responsive:true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true}} }
        });
        const lowCount = inv.filter(i=>i.low_stock).length;
        destroyChart('invLowPie');
        charts.invLowPie = new Chart(document.getElementById('invLowPie'), {
            type: 'pie',
            data: { labels:['Low Stock','Sufficient'], datasets:[{ data:[lowCount, inv.length-lowCount], backgroundColor:['#e53935','#2e7d32'] }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
        destroyChart('invReorderBar');
        charts.invReorderBar = new Chart(document.getElementById('invReorderBar'), {
            type: 'bar',
            data: {
                labels: inv.map(i=>i.drug_name),
                datasets: [
                    { label:'In Stock',     data:inv.map(i=>i.quantity),      backgroundColor:'#1565c0', borderRadius:4 },
                    { label:'Reorder Level',data:inv.map(i=>i.reorder_level), backgroundColor:'#ff9800', borderRadius:4 }
                ]
            },
            options: { responsive:true, plugins:{legend:{position:'bottom'}}, scales:{y:{beginAtZero:true}} }
        });
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading inventory.</p>'; }
}

function filterInventory() {
    const search = document.getElementById('inventory-search')?.value.toLowerCase();
    if (!search) return loadInventory();
    document.querySelectorAll('#inventory-list table tbody tr').forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(search) ? '' : 'none';
    });
}

// ---- CUSTOMERS ----
async function loadCustomers() {
    const container = document.getElementById('customer-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const custs = await (await authFetch(`${API}/customers`)).json();
        allCustomers = custs;
        container.innerHTML = buildTable(
            ['ID','Name','Phone','Email','Address'],
            custs,
            c => `<tr>
                <td>${c.customer_id}</td>
                <td><strong>${c.name}</strong></td>
                <td>${c.phone||'—'}</td>
                <td>${c.email||'—'}</td>
                <td>${c.address||'—'}</td>
            </tr>`
        );
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading customers.</p>'; }
}

function filterCustomers() {
    const search = document.getElementById('customer-search')?.value.toLowerCase();
    if (!search) return loadCustomers();
    document.querySelectorAll('#customer-list table tbody tr').forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(search) ? '' : 'none';
    });
}

async function addCustomer() {
    const body = {
        name:    document.getElementById('c-name')?.value.trim(),
        phone:   document.getElementById('c-phone')?.value.trim(),
        email:   document.getElementById('c-email')?.value.trim(),
        address: document.getElementById('c-address')?.value.trim()
    };
    if (!body.name) return setStatus('customer-status','Name required','error');
    try {
        const res  = await authFetch(`${API}/customers`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('customer-status',`Customer "${data.name}" registered.`,'success');
        loadCustomers();
        ['c-name','c-phone','c-email','c-address'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    } catch(e) { setStatus('customer-status','Error: ' + e.message,'error'); }
}

async function updateCustomer() {
    const id = document.getElementById('cu-id')?.value.trim();
    if (!id) return setStatus('customer-update-status','Customer ID required','error');
    const body = {};
    const name    = document.getElementById('cu-name')?.value.trim();
    const phone   = document.getElementById('cu-phone')?.value.trim();
    const email   = document.getElementById('cu-email')?.value.trim();
    const address = document.getElementById('cu-address')?.value.trim();
    if (name)    body.name    = name;
    if (phone)   body.phone   = phone;
    if (email)   body.email   = email;
    if (address) body.address = address;
    if (!Object.keys(body).length) return setStatus('customer-update-status','At least one field required','error');
    try {
        const res  = await authFetch(`${API}/customers/${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('customer-update-status','Customer updated.','success');
        loadCustomers();
        ['cu-id','cu-name','cu-phone','cu-email','cu-address'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    } catch(e) { setStatus('customer-update-status','Error: ' + e.message,'error'); }
}

// ---- PRESCRIPTIONS ----
async function loadPrescriptions() {
    const container = document.getElementById('prescription-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const presc  = await (await authFetch(`${API}/prescriptions`)).json();
        allPrescriptions = presc;
        const filter = document.getElementById('prescription-filter')?.value || 'all';
        const filtered = filter === 'all' ? presc : presc.filter(p => p.status === filter);
        container.innerHTML = buildTable(
            ['ID','Customer','Doctor','Date','Status','Notes'],
            filtered,
            p => {
                const badge = {pending:'warning',dispensed:'success',expired:'danger',cancelled:'danger'}[p.status]||'';
                return `<tr>
                    <td>${p.prescription_id}</td>
                    <td><strong>${p.customer_name}</strong></td>
                    <td>${p.doctor_name||'—'}</td>
                    <td>${p.date?p.date.substring(0,10):'—'}</td>
                    <td><span class="badge ${badge}">${p.status}</span></td>
                    <td>${p.notes?p.notes.substring(0,50):'—'}</td>
                </tr>`;
            }
        );
        const statusCounts = {pending:0,dispensed:0,expired:0,cancelled:0};
        presc.forEach(p => { if (statusCounts[p.status]!==undefined) statusCounts[p.status]++; });
        destroyChart('prescStatusPie');
        charts.prescStatusPie = new Chart(document.getElementById('prescStatusPie'), {
            type: 'pie',
            data: { labels:Object.keys(statusCounts).map(k=>k.charAt(0).toUpperCase()+k.slice(1)), datasets:[{ data:Object.values(statusCounts), backgroundColor:['#ff9800','#2e7d32','#e53935','#9e9e9e'] }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading prescriptions.</p>'; }
}

async function addPrescription() {
    const doctorSelect = document.getElementById('p-doctor');
    const doctorId     = parseInt(doctorSelect?.value, 10);
    const doctorName   = doctorSelect?.options[doctorSelect.selectedIndex]?.textContent?.trim();
    const body = {
        customer_id: parseInt(document.getElementById('p-customer')?.value, 10),
        doctor_id:   Number.isFinite(doctorId) ? doctorId : null,
        doctor_name: doctorName?.split(' — ')[0].trim(),
        notes:       document.getElementById('p-notes')?.value.trim(),
        date:        document.getElementById('p-date')?.value || new Date().toISOString().split('T')[0]
    };
    if (!body.customer_id || !body.doctor_id) return setStatus('prescription-status','Customer and Doctor required','error');
    try {
        const res  = await authFetch(`${API}/prescriptions`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('prescription-status',`Prescription #${data.prescription_id} created.`,'success');
        loadPrescriptions();
        document.getElementById('p-notes').value = '';
    } catch(e) { setStatus('prescription-status','Error: ' + e.message,'error'); }
}

async function updatePrescriptionStatus() {
    const id     = document.getElementById('p-update-id')?.value;
    const status = document.getElementById('p-update-status')?.value;
    if (!id) return setStatus('prescription-update-status','Prescription ID required','error');
    try {
        const res = await authFetch(`${API}/prescriptions/${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({status}) });
        if (!res.ok) throw new Error((await res.json()).error);
        setStatus('prescription-update-status',`Status updated to ${status}.`,'success');
        loadPrescriptions();
        document.getElementById('p-update-id').value = '';
    } catch(e) { setStatus('prescription-update-status','Error: ' + e.message,'error'); }
}

// ---- DOCTORS ----
async function loadDoctors() {
    const container = document.getElementById('doctor-list');
    if (!container) return;
    try {
        const doctors = await (await authFetch(`${API}/doctors`)).json();
        allDoctors = doctors;
        if (!doctors.length) { container.innerHTML = '<p class="text-muted">No doctors registered.</p>'; return; }
        container.innerHTML = `<table><thead><tr><th>Name</th><th>Specialization</th><th>License No.</th><th>Phone</th><th>Clinic</th><th>Action</th></tr></thead><tbody>
            ${doctors.map(d => `<tr>
                <td>${d.name}</td>
                <td>${d.specialization||'—'}</td>
                <td>${d.license_no||'—'}</td>
                <td>${d.phone||'—'}</td>
                <td>${d.clinic_name||'—'}</td>
                <td>${currentUser?.role==='manager'?`<button class="btn-danger btn-sm" onclick="deleteDoctor(${d.doctor_id})">Remove</button>`:'—'}</td>
            </tr>`).join('')}
        </tbody></table>`;
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading doctors.</p>'; }
}

async function addDoctor() {
    const name           = document.getElementById('doc-name')?.value.trim();
    const specialization = document.getElementById('doc-spec')?.value.trim();
    const license_no     = document.getElementById('doc-license')?.value.trim();
    const phone          = document.getElementById('doc-phone')?.value.trim();
    const clinic_name    = document.getElementById('doc-clinic')?.value.trim();
    if (!name) return setStatus('doctor-status','Doctor name is required','error');
    try {
        const res = await authFetch(`${API}/doctors`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ name, specialization, license_no, phone, clinic_name }) });
        if (!res.ok) throw new Error((await res.json()).error);
        setStatus('doctor-status','Doctor added successfully.','success');
        ['doc-name','doc-spec','doc-license','doc-phone','doc-clinic'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
        allDoctors = [];
        loadDoctors();
    } catch(e) { setStatus('doctor-status','Error: ' + e.message,'error'); }
}

async function deleteDoctor(id) {
    if (!confirm('Remove this doctor?')) return;
    try {
        const res = await authFetch(`${API}/doctors/${id}`, { method:'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error);
        allDoctors = [];
        loadDoctors();
    } catch(e) { alert('Error: ' + e.message); }
}

// ---- SALES ----
async function loadSales() {
    const container = document.getElementById('sale-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        let sales = await (await authFetch(`${API}/sales`)).json();
        allSales   = sales;
        const dateFilter = document.getElementById('sale-date-filter')?.value;
        if (dateFilter) sales = sales.filter(s => s.sale_date && s.sale_date.split('T')[0] === dateFilter);
        container.innerHTML = buildTable(
            ['ID','Date','Customer','Served By','Total','Profit'],
            sales,
            s => `<tr>
                <td>#${s.history_id}</td>
                <td>${s.sale_date ? new Date(s.sale_date).toLocaleDateString() : '—'}</td>
                <td>${s.customer_name||'Walk-in'}</td>
                <td>${s.served_by||'—'}</td>
                <td><strong>${formatPKR(s.total_amount)}</strong></td>
                <td>${formatPKR(s.profit)}</td>
            </tr>`
        );
        const chartData = await (await authFetch(`${API}/sales/chart/daily`)).json();
        destroyChart('salesDailyBar');
        charts.salesDailyBar = new Chart(document.getElementById('salesDailyBar'), {
            type: 'line',
            data: {
                labels: (chartData||[]).map(s=>new Date(s.sale_day).toLocaleDateString()),
                datasets: [
                    { label:'Revenue', data:(chartData||[]).map(s=>parseFloat(s.total_revenue)), borderColor:'#1565c0', backgroundColor:'rgba(21,101,192,0.08)', fill:true, tension:0.25 },
                    { label:'Profit',  data:(chartData||[]).map(s=>parseFloat(s.total_profit)),  borderColor:'#2e7d32', backgroundColor:'rgba(46,125,50,0.08)',    fill:true, tension:0.25 }
                ]
            },
            options: { responsive:true, plugins:{legend:{position:'bottom'}}, scales:{y:{beginAtZero:true}} }
        });
        const rxCount  = allSales.filter(s => s.prescription_id).length;
        const otcCount = allSales.length - rxCount;
        destroyChart('salesPayPie');
        charts.salesPayPie = new Chart(document.getElementById('salesPayPie'), {
            type: 'pie',
            data: { labels:['Prescription (Rx)','Over-the-Counter'], datasets:[{ data:[rxCount,otcCount], backgroundColor:['#6a1b9a','#1565c0'] }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
        const custSales = {};
        sales.forEach(s => { const n=s.customer_name||'Walk-in'; custSales[n]=(custSales[n]||0)+parseFloat(s.total_amount||0); });
        const sorted = Object.entries(custSales).sort((a,b)=>b[1]-a[1]).slice(0,8);
        destroyChart('salesTopBar');
        charts.salesTopBar = new Chart(document.getElementById('salesTopBar'), {
            type: 'pie',
            data: { labels:sorted.map(s=>s[0]), datasets:[{ data:sorted.map(s=>s[1]), backgroundColor:sorted.map((_,i)=>['#1565c0','#2e7d32','#e65100','#6a1b9a','#e53935','#00897b','#ff8f00'][i%7]) }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading sales.</p>'; }
}

async function populateDropdowns() {
    try {
        if (canAccess('customers') || canAccess('prescriptions') || canAccess('sales')) {
            const customers = allCustomers.length ? allCustomers : await (await authFetch(`${API}/customers`)).json();
            allCustomers = customers;
            for (const selectId of ['p-customer','pos-customer']) {
                const select = document.getElementById(selectId);
                if (!select) continue;
                select.innerHTML = selectId === 'pos-customer' ? '<option value="">Walk-in</option>' : '<option value="">Select Customer</option>';
                customers.forEach(c => {
                    const opt = document.createElement('option');
                    opt.value = c.customer_id;
                    opt.textContent = `${c.name}${c.phone ? ` (${c.phone})` : ''}`;
                    select.appendChild(opt);
                });
            }
        }
        if (canAccess('prescriptions')) {
            const doctorSelect = document.getElementById('p-doctor');
            if (doctorSelect) {
                const doctors = allDoctors.length ? allDoctors : await (await authFetch(`${API}/doctors`)).json();
                allDoctors = doctors;
                doctorSelect.innerHTML = doctors.length ? '<option value="">Select Doctor</option>' : '<option value="">No doctors available</option>';
                doctors.forEach(d => {
                    const opt = document.createElement('option');
                    opt.value = d.doctor_id;
                    opt.textContent = d.name + (d.specialization ? ` — ${d.specialization}` : '');
                    doctorSelect.appendChild(opt);
                });
            }
        }
        const drugSelect = document.getElementById('pos-drug');
        if (drugSelect && canAccess('sales') && allDrugs.length) {
            drugSelect.innerHTML = '<option value="">Select Drug *</option>';
            allDrugs.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.drug_id;
                opt.textContent = `${d.name} — PKR ${d.selling_price} (${d.stock_quantity} in stock)`;
                opt.dataset.price = d.selling_price;
                opt.dataset.stock = d.stock_quantity;
                drugSelect.appendChild(opt);
            });
        }
    } catch(e) { console.error('Dropdown error:', e); }
}

function updatePosPrice() {
    const select   = document.getElementById('pos-drug');
    const selected = select.options[select.selectedIndex];
    const priceField = document.getElementById('pos-price');
    priceField.value = (selected && selected.dataset.price) ? selected.dataset.price : '';
}

function addToCart() {
    const drugSelect = document.getElementById('pos-drug');
    const drugId     = drugSelect.value;
    const drugName   = drugSelect.options[drugSelect.selectedIndex]?.textContent.split(' —')[0];
    const quantity   = parseInt(document.getElementById('pos-quantity')?.value);
    const unitPrice  = parseFloat(document.getElementById('pos-price')?.value);
    const discount   = parseFloat(document.getElementById('pos-discount')?.value) || 0;
    const maxStock   = parseInt(drugSelect.options[drugSelect.selectedIndex]?.dataset.stock || 0);
    if (!drugId)                                    return setStatus('sale-status','Select a drug','error');
    if (!Number.isFinite(quantity) || quantity <= 0) return setStatus('sale-status','Quantity must be a positive number','error');
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return setStatus('sale-status','Unit price must be a positive number','error');
    if (quantity > maxStock) return setStatus('sale-status',`Only ${maxStock} units available`,'error');
    if (discount < 0 || discount >= quantity * unitPrice) return setStatus('sale-status','Discount must be less than item total','error');
    const existing = posCart.find(item => item.drug_id === parseInt(drugId));
    if (existing) {
        if (existing.quantity + quantity > maxStock) return setStatus('sale-status',`Only ${maxStock} units available`,'error');
        existing.quantity += quantity;
    } else {
        posCart.push({ drug_id:parseInt(drugId), name:drugName, quantity, unit_price:unitPrice, discount });
    }
    updateCartDisplay();
    document.getElementById('pos-quantity').value = '1';
    document.getElementById('pos-discount').value = '0';
    drugSelect.value = '';
    document.getElementById('pos-price').value = '';
}

function updateCartDisplay() {
    const cartDiv = document.getElementById('pos-cart');
    if (!posCart.length) {
        cartDiv.innerHTML = '<p class="text-muted">Cart is empty.</p>';
        document.getElementById('pos-total').textContent = '0.00';
        return;
    }
    let total = 0;
    let html  = '';
    posCart.forEach((item, i) => {
        const itemTotal = (item.quantity * item.unit_price) - item.discount;
        total += itemTotal;
        html += `<div class="pos-cart-item">
            <div><strong>${item.name}</strong> x${item.quantity} @ PKR ${item.unit_price}</div>
            <div>PKR ${itemTotal.toFixed(2)} <button onclick="removeFromCart(${i})" class="btn-danger btn-sm" style="margin-left:8px">Remove</button></div>
        </div>`;
    });
    cartDiv.innerHTML = html;
    document.getElementById('pos-total').textContent = total.toFixed(2);
}

function removeFromCart(i) { posCart.splice(i,1); updateCartDisplay(); }

async function processSale() {
    if (!posCart.length) return setStatus('sale-status','Cart is empty','error');
    const items  = posCart.map(item => ({ drug_id:item.drug_id, quantity:item.quantity, unit_price:item.unit_price, discount:item.discount }));
    const body   = { customer_id:document.getElementById('pos-customer')?.value||null, items };
    try {
        const res  = await authFetch(`${API}/sales`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('sale-status',`Sale #${data.sale_id} recorded.`,'success');
        posCart = []; updateCartDisplay();
        loadSales(); loadDashboard(); loadInventory(); loadDrugs(); populateDropdowns();
    } catch(e) { setStatus('sale-status','Error: ' + e.message,'error'); }
}

// ---- PURCHASE ORDERS ----
async function loadPurchaseOrders() {
    const container = document.getElementById('purchase-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const orders = await (await authFetch(`${API}/purchase-orders`)).json();
        container.innerHTML = buildTable(
            ['Order ID','Supplier','Order Date','Delivery','Payment'],
            orders,
            o => `<tr>
                <td>#${o.order_id}</td>
                <td>${o.supplier_name||'—'}</td>
                <td>${new Date(o.order_date).toLocaleDateString()}</td>
                <td><span class="badge ${o.delivery_status==='delivered'?'success':o.delivery_status==='cancelled'?'danger':'warning'}">${o.delivery_status||'pending'}</span></td>
                <td><span class="badge ${o.payment_status==='paid'?'success':o.payment_status==='cancelled'?'danger':'warning'}">${o.payment_status||'pending'}</span></td>
            </tr>`
        );
        const delCounts = {pending:0,shipped:0,delivered:0,cancelled:0};
        orders.forEach(o => { if(delCounts[o.delivery_status]!==undefined) delCounts[o.delivery_status]++; });
        destroyChart('poDelPie');
        charts.poDelPie = new Chart(document.getElementById('poDelPie'), {
            type: 'pie',
            data: { labels:Object.keys(delCounts).map(k=>k.charAt(0).toUpperCase()+k.slice(1)), datasets:[{ data:Object.values(delCounts), backgroundColor:['#ff9800','#1565c0','#2e7d32','#9e9e9e'] }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
        const supCounts = {};
        orders.forEach(o => { supCounts[o.supplier_name||'Unknown']=(supCounts[o.supplier_name||'Unknown']||0)+1; });
        destroyChart('poSupplierBar');
        charts.poSupplierBar = new Chart(document.getElementById('poSupplierBar'), {
            type: 'bar',
            data: { labels:Object.keys(supCounts), datasets:[{ label:'Orders', data:Object.values(supCounts), backgroundColor:'#6a1b9a', borderRadius:4 }] },
            options: { responsive:true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true}} }
        });
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading purchase orders.</p>'; }
}

async function loadSuppliersForPO() {
    try {
        const suppliers = await (await authFetch(`${API}/suppliers`)).json();
        const select    = document.getElementById('po-supplier');
        if (!select) return;
        select.innerHTML = '<option value="">Select Supplier *</option>';
        suppliers.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.supplier_id;
            opt.textContent = s.contact_person || s.company_name || `Supplier #${s.supplier_id}`;
            select.appendChild(opt);
        });
    } catch(e) { console.error('PO supplier error:', e); }
}

async function loadDrugsForPO() {
    try {
        const drugs  = allDrugs.length ? allDrugs : await (await authFetch(`${API}/drugs`)).json();
        allDrugs     = drugs;
        const select = document.getElementById('po-drug');
        if (!select) return;
        select.innerHTML = '<option value="">Select Drug *</option>';
        drugs.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d.drug_id;
            opt.textContent = `${d.name} (Stock: ${d.stock_quantity || 0})`;
            select.appendChild(opt);
        });
    } catch(e) { console.error('PO drug error:', e); }
}

function addToPurchaseOrder() {
    const drugSelect = document.getElementById('po-drug');
    const drugId     = drugSelect?.value;
    const drugName   = drugSelect?.options[drugSelect.selectedIndex]?.textContent.split(' (')[0];
    const quantity   = parseInt(document.getElementById('po-quantity')?.value);
    const unitPrice  = parseFloat(document.getElementById('po-unit-price')?.value);
    const expiry     = document.getElementById('po-expiry')?.value;
    const batchNo    = document.getElementById('po-batch')?.value;
    if (!drugId)                                      return setStatus('po-status','Select a drug','error');
    if (!Number.isFinite(quantity) || quantity <= 0)  return setStatus('po-status','Quantity must be a positive number','error');
    if (!Number.isFinite(unitPrice) || unitPrice < 0) return setStatus('po-status','Unit price cannot be negative','error');
    poItems.push({ drug_id:parseInt(drugId), drug_name:drugName, quantity, unit_price:unitPrice, expiry_date:expiry, batch_no:batchNo });
    updatePODisplay();
    ['po-drug','po-quantity','po-unit-price','po-expiry','po-batch'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
}

function updatePODisplay() {
    const container = document.getElementById('po-items-list');
    if (!container) return;
    if (!poItems.length) { container.innerHTML = '<p class="text-muted">No items added.</p>'; return; }
    let html = '';
    poItems.forEach((item, i) => {
        html += `<div class="po-item"><div><strong>${item.drug_name}</strong> x${item.quantity} @ PKR ${item.unit_price}</div><button onclick="removePOItem(${i})" class="btn-danger btn-sm">Remove</button></div>`;
    });
    container.innerHTML = html;
}

function removePOItem(i) { poItems.splice(i,1); updatePODisplay(); }

async function updatePurchaseOrderStatus() {
    const id              = document.getElementById('po-update-id')?.value;
    const delivery_status = document.getElementById('po-delivery-status')?.value;
    const payment_status  = document.getElementById('po-payment-status')?.value;
    if (!id) return setStatus('po-status','Order ID required','error');
    try {
        const res  = await authFetch(`${API}/purchase-orders/${id}/status`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({delivery_status,payment_status}) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('po-status',`Order #${data.order_id} updated.`,'success');
        loadPurchaseOrders(); loadInventory(); loadBatches();
        document.getElementById('po-update-id').value = '';
    } catch(e) { setStatus('po-status','Error: ' + e.message,'error'); }
}

async function submitPurchaseOrder() {
    const supplierId = document.getElementById('po-supplier')?.value;
    if (!supplierId) return setStatus('po-status','Select supplier','error');
    if (!poItems.length) return setStatus('po-status','Add at least one item','error');
    try {
        const res  = await authFetch(`${API}/purchase-orders`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ supplier_id:parseInt(supplierId), items:poItems }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('po-status',`Purchase order #${data.order_id} created. Mark it delivered to receive stock.`,'success');
        poItems = []; updatePODisplay();
        loadPurchaseOrders(); loadInventory();
    } catch(e) { setStatus('po-status','Error: ' + e.message,'error'); }
}

// ---- BATCHES ----
async function loadBatches() {
    const container = document.getElementById('batch-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const batches = await (await authFetch(`${API}/batches`)).json();
        container.innerHTML = buildTable(
            ['ID','Drug','Batch No','Qty','Expiry','Unit Cost','Status'],
            batches,
            b => {
                const daysLeft   = Math.ceil((new Date(b.date_of_expiry)-new Date())/86400000);
                const statusClass= daysLeft < 0 ? 'danger' : daysLeft < 30 ? 'warning' : 'success';
                const statusText = daysLeft < 0 ? 'Expired' : daysLeft < 30 ? `${daysLeft}d left` : 'Valid';
                return `<tr class="${daysLeft<30?'expiring':''}">
                    <td>${b.batch_id}</td>
                    <td><strong>${b.drug_name}</strong></td>
                    <td>${b.batch_no}</td>
                    <td>${b.qty_opening}</td>
                    <td>${new Date(b.date_of_expiry).toLocaleDateString()}</td>
                    <td>${formatPKR(b.unit_cost)}</td>
                    <td><span class="badge ${statusClass}">${statusText}</span></td>
                </tr>`;
            }
        );
        const now   = new Date();
        const d30   = new Date(Date.now()+30*86400000);
        const d90   = new Date(Date.now()+90*86400000);
        const expired    = batches.filter(b=>new Date(b.date_of_expiry)<now).length;
        const expiring30 = batches.filter(b=>new Date(b.date_of_expiry)>=now&&new Date(b.date_of_expiry)<d30).length;
        const expiring90 = batches.filter(b=>new Date(b.date_of_expiry)>=d30&&new Date(b.date_of_expiry)<d90).length;
        const valid      = batches.length - expired - expiring30 - expiring90;
        destroyChart('batchExpiryPie');
        charts.batchExpiryPie = new Chart(document.getElementById('batchExpiryPie'), {
            type: 'pie',
            data: { labels:['Expired','< 30 days','30-90 days','> 90 days'], datasets:[{ data:[expired,expiring30,expiring90,valid], backgroundColor:['#e53935','#ff9800','#ff8f00','#2e7d32'] }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading batches.</p>'; }
}

function filterBatches() {
    const search = document.getElementById('batch-search')?.value.toLowerCase();
    if (!search) return loadBatches();
    document.querySelectorAll('#batch-list table tbody tr').forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(search) ? '' : 'none';
    });
}

// ---- SUPPLIERS ----
async function loadSuppliers() {
    const container = document.getElementById('supplier-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const suppliers = await (await authFetch(`${API}/suppliers`)).json();
        container.innerHTML = buildTable(
            ['ID','Company','Contact','Phone','Email'],
            suppliers,
            s => `<tr>
                <td>${s.supplier_id}</td>
                <td><strong>${s.company_name||'—'}</strong></td>
                <td>${s.contact_person||'—'}</td>
                <td>${s.phone||'—'}</td>
                <td>${s.email||'—'}</td>
            </tr>`
        );
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading suppliers.</p>'; }
}

async function addSupplier() {
    const companyName = document.getElementById('sup-company')?.value.trim();
    const contact     = document.getElementById('sup-contact')?.value.trim();
    const phone       = document.getElementById('sup-phone')?.value.trim();
    const email       = document.getElementById('sup-email')?.value.trim();
    const license     = document.getElementById('sup-license')?.value.trim();
    const address     = document.getElementById('sup-address')?.value.trim();
    if (!companyName) return setStatus('supplier-status','Company name required','error');
    try {
        const compRes  = await authFetch(`${API}/companies`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ name:companyName, address, license_no:license }) });
        const compData = await compRes.json();
        if (!compRes.ok) throw new Error(compData.error);
        const supRes  = await authFetch(`${API}/suppliers`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ company_id:compData.company_id, contact_person:contact, phone, email }) });
        const supData = await supRes.json();
        if (!supRes.ok) throw new Error(supData.error);
        setStatus('supplier-status',`Supplier "${companyName}" added.`,'success');
        loadSuppliers();
        ['sup-company','sup-contact','sup-phone','sup-email','sup-license','sup-address'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    } catch(e) { setStatus('supplier-status','Error: ' + e.message,'error'); }
}

// ---- STAFF ----
async function loadStaff() {
    const container = document.getElementById('staff-list');
    if (!container) return;
    container.innerHTML = '<p class="text-muted">Loading...</p>';
    try {
        const staff = await (await authFetch(`${API}/staff`)).json();
        container.innerHTML = buildTable(
            ['ID','Name','Role','Phone','Email'],
            staff,
            s => `<tr>
                <td>${s.staff_id}</td>
                <td><strong>${s.name}</strong></td>
                <td><span class="badge info">${s.role}</span></td>
                <td>${s.phone||'—'}</td>
                <td>${s.email}</td>
            </tr>`
        );
        const roleCounts = {};
        staff.forEach(s => { roleCounts[s.role] = (roleCounts[s.role]||0)+1; });
        destroyChart('staffRolePie');
        charts.staffRolePie = new Chart(document.getElementById('staffRolePie'), {
            type: 'pie',
            data: { labels:Object.keys(roleCounts).map(k=>k.charAt(0).toUpperCase()+k.slice(1)), datasets:[{ data:Object.values(roleCounts), backgroundColor:['#1565c0','#2e7d32','#e65100','#6a1b9a'] }] },
            options: { responsive:true, plugins:{legend:{position:'bottom'}} }
        });
    } catch(e) { container.innerHTML = '<p class="status-msg error">Error loading staff.</p>'; }
}

async function addStaff() {
    const body = {
        name:     document.getElementById('staff-name')?.value.trim(),
        role:     document.getElementById('staff-role')?.value,
        phone:    document.getElementById('staff-phone')?.value.trim(),
        email:    document.getElementById('staff-email')?.value.trim(),
        password: document.getElementById('staff-password')?.value,
        dob:      document.getElementById('staff-dob')?.value,
        address:  document.getElementById('staff-address')?.value.trim()
    };
    if (!body.name || !body.email || !body.password) return setStatus('staff-status','Name, email and password are required','error');
    try {
        const res  = await authFetch(`${API}/staff`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStatus('staff-status',`Staff "${data.staff?.name || body.name}" added.`,'success');
        loadStaff();
        ['staff-name','staff-phone','staff-email','staff-password','staff-dob','staff-address'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    } catch(e) { setStatus('staff-status','Error: ' + e.message,'error'); }
}

// ---- REPORTS ----
async function loadReports() {
    try {
        const sales        = allSales.length ? allSales : await (await authFetch(`${API}/sales`)).json();
        const totalRevenue = sales.reduce((sum,s) => sum + parseFloat(s.total_amount||0), 0);
        const totalProfit  = sales.reduce((sum,s) => sum + parseFloat(s.profit||0),       0);
        const reportEl     = document.getElementById('sales-report');
        if (reportEl) {
            reportEl.innerHTML = `
                <div class="report-summary">
                    <div class="report-stat"><span>Total Sales</span><strong>${sales.length}</strong></div>
                    <div class="report-stat"><span>Total Revenue</span><strong>${formatPKR(totalRevenue)}</strong></div>
                    <div class="report-stat"><span>Total Profit</span><strong>${formatPKR(totalProfit)}</strong></div>
                    <div class="report-stat"><span>Avg Sale Value</span><strong>${formatPKR(sales.length ? totalRevenue/sales.length : 0)}</strong></div>
                </div>
                <canvas id="reportSalesLine" height="200"></canvas>
            `;
            const monthlyData = {};
            sales.forEach(s => {
                const month = s.sale_date ? s.sale_date.substring(0,7) : 'Unknown';
                if (!monthlyData[month]) monthlyData[month] = {revenue:0,profit:0};
                monthlyData[month].revenue += parseFloat(s.total_amount||0);
                monthlyData[month].profit  += parseFloat(s.profit||0);
            });
            const sortedMonths = Object.keys(monthlyData).sort();
            destroyChart('reportSalesLine');
            setTimeout(() => {
                const canvas = document.getElementById('reportSalesLine');
                if (canvas) {
                    charts.reportSalesLine = new Chart(canvas, {
                        type: 'line',
                        data: {
                            labels: sortedMonths,
                            datasets: [
                                { label:'Revenue', data:sortedMonths.map(m=>monthlyData[m].revenue), borderColor:'#1565c0', tension:0.3, fill:false },
                                { label:'Profit',  data:sortedMonths.map(m=>monthlyData[m].profit),  borderColor:'#2e7d32', tension:0.3, fill:false }
                            ]
                        },
                        options: { responsive:true, plugins:{legend:{position:'bottom'}}, scales:{y:{beginAtZero:true}} }
                    });
                }
            }, 100);
        }
        const invReport = document.getElementById('inventory-report');
        if (invReport) {
            const drugs      = allDrugs.length ? allDrugs : await (await authFetch(`${API}/drugs`)).json();
            const totalItems = drugs.reduce((sum,d) => sum + (d.stock_quantity||0), 0);
            const totalValue = drugs.reduce((sum,d) => sum + (d.stock_quantity||0)*(d.cost_price||0), 0);
            const lowStock   = drugs.filter(d => d.needs_reorder).length;
            invReport.innerHTML = `
                <div class="report-summary">
                    <div class="report-stat"><span>Unique Drugs</span><strong>${drugs.length}</strong></div>
                    <div class="report-stat"><span>Total Units</span><strong>${totalItems}</strong></div>
                    <div class="report-stat"><span>Inventory Value</span><strong>${formatPKR(totalValue)}</strong></div>
                    <div class="report-stat"><span>Low Stock Items</span><strong>${lowStock}</strong></div>
                </div>
            `;
        }
        const plReport = document.getElementById('pl-report');
        if (plReport) {
            const cogs = totalRevenue - totalProfit;
            plReport.innerHTML = `
                <div class="report-summary">
                    <div class="report-stat"><span>Revenue</span><strong>${formatPKR(totalRevenue)}</strong></div>
                    <div class="report-stat"><span>COGS</span><strong>${formatPKR(cogs)}</strong></div>
                    <div class="report-stat"><span>Gross Profit</span><strong>${formatPKR(totalProfit)}</strong></div>
                    <div class="report-stat"><span>Margin</span><strong>${totalRevenue ? ((totalProfit/totalRevenue)*100).toFixed(1) : 0}%</strong></div>
                </div>
            `;
        }
    } catch(e) { console.error('Report error:', e); }
}

async function generateSalesReport() {
    const start = document.getElementById('report-start-date')?.value;
    const end   = document.getElementById('report-end-date')?.value;
    const el    = document.getElementById('sales-report');
    if (!start || !end) { if (el) el.innerHTML = '<p class="status-msg error">Please select a start and end date.</p>'; return; }
    try {
        const data = await (await authFetch(`${API}/reports/sales?start=${start}&end=${end}`)).json();
        if (!el) return;
        el.innerHTML = `
            <div class="report-summary">
                <div class="report-stat"><span>Total Sales</span><strong>${data.total_sales}</strong></div>
                <div class="report-stat"><span>Total Revenue</span><strong>${formatPKR(data.total_revenue)}</strong></div>
                <div class="report-stat"><span>Total Profit</span><strong>${formatPKR(data.total_profit)}</strong></div>
                <div class="report-stat"><span>Avg Sale Value</span><strong>${formatPKR(data.total_sales ? data.total_revenue / data.total_sales : 0)}</strong></div>
            </div>
            ${data.sales.length ? `<table><thead><tr><th>ID</th><th>Date</th><th>Customer</th><th>Amount</th><th>Profit</th></tr></thead><tbody>
                ${data.sales.map(s => `<tr>
                    <td>${s.history_id}</td>
                    <td>${new Date(s.sale_date).toLocaleDateString()}</td>
                    <td>${s.customer_name || 'Walk-in'}</td>
                    <td>${formatPKR(s.total_amount)}</td>
                    <td>${formatPKR(s.profit)}</td>
                </tr>`).join('')}
            </tbody></table>` : '<p class="text-muted">No sales in this date range.</p>'}
        `;
    } catch(e) { if (el) el.innerHTML = '<p class="status-msg error">Error loading report.</p>'; }
}

async function generateInventoryReport() {
    const el = document.getElementById('inventory-report');
    try {
        const data = await (await authFetch(`${API}/reports/inventory`)).json();
        if (!el) return;
        el.innerHTML = `
            <div class="report-summary">
                <div class="report-stat"><span>Active Drugs</span><strong>${data.total_drugs}</strong></div>
                <div class="report-stat"><span>Low Stock Items</span><strong>${data.low_stock_count}</strong></div>
                <div class="report-stat"><span>Out of Stock</span><strong>${data.out_of_stock_count}</strong></div>
                <div class="report-stat"><span>Total Value</span><strong>${formatPKR(data.total_value)}</strong></div>
            </div>
            ${data.low_stock_items.length ? `
                <h3 style="margin:16px 0 8px;font-size:14px;color:#e65100;">Low Stock Items</h3>
                <table><thead><tr><th>Drug</th><th>Stock</th><th>Reorder Level</th></tr></thead>
                <tbody>${data.low_stock_items.map(i => `<tr>
                    <td>${i.drug_name}</td><td>${i.quantity}</td><td>${i.reorder_level}</td>
                </tr>`).join('')}</tbody></table>` : ''}
        `;
    } catch(e) { if (el) el.innerHTML = '<p class="status-msg error">Error loading report.</p>'; }
}

async function generateProfitLoss() {
    const start = document.getElementById('pl-start-date')?.value;
    const end   = document.getElementById('pl-end-date')?.value;
    const el    = document.getElementById('pl-report');
    if (!start || !end) { if (el) el.innerHTML = '<p class="status-msg error">Please select a start and end date.</p>'; return; }
    try {
        const data = await (await authFetch(`${API}/reports/profit-loss?start=${start}&end=${end}`)).json();
        if (!el) return;
        el.innerHTML = `
            <div class="report-summary">
                <div class="report-stat"><span>Revenue</span><strong>${formatPKR(data.total_revenue)}</strong></div>
                <div class="report-stat"><span>Cost of Goods</span><strong>${formatPKR(data.cogs)}</strong></div>
                <div class="report-stat"><span>Gross Profit</span><strong>${formatPKR(data.gross_profit)}</strong></div>
                <div class="report-stat"><span>Margin</span><strong>${data.margin_percent}%</strong></div>
            </div>
        `;
    } catch(e) { if (el) el.innerHTML = '<p class="status-msg error">Error loading report.</p>'; }
}

// ---- SESSION CHECK ----
async function checkSession() {
    const savedToken = localStorage.getItem('pharmacyToken');
    const savedUser  = localStorage.getItem('pharmacyUser');
    if (savedToken && savedUser) {
        try {
            currentUser = JSON.parse(savedUser);
            authToken   = savedToken;
            const res   = await authFetch(`${API}/staff/me`);
            if (res.ok) {
                const data  = await res.json();
                currentUser = data.staff || currentUser;
                localStorage.setItem('pharmacyUser', JSON.stringify(currentUser));
                enterApp();
            } else {
                logout();
            }
        } catch (e) { logout(); }
    }
}

window.onload = () => { checkSession(); };
