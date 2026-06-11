const jwt = require('jsonwebtoken');

const TOKEN_TTL = '12h';
const TOKEN_SECRET = process.env.SESSION_SECRET || process.env.DB_PASSWORD || 'dev-session-secret';

const ROLE_TABS = {
    manager: ['dashboard', 'drugs', 'inventory', 'customers', 'prescriptions', 'sales', 'purchases', 'batches', 'suppliers', 'staff', 'reports'],
    pharmacist: ['dashboard', 'drugs', 'inventory', 'prescriptions', 'sales', 'batches'],
    technician: ['dashboard', 'drugs', 'inventory', 'purchases', 'batches', 'suppliers'],
    cashier: ['dashboard', 'customers', 'sales'],
    doctor: ['dashboard', 'customers', 'prescriptions']
};

function normalizeRole(role) {
    const clean = String(role || '').toLowerCase().trim();
    return ROLE_TABS[clean] ? clean : 'cashier';
}

function createToken(staff) {
    const payload = {
        staff_id: staff.staff_id,
        name: staff.name,
        role: normalizeRole(staff.role),
        email: staff.email
    };
    return jwt.sign(payload, TOKEN_SECRET, { expiresIn: TOKEN_TTL });
}

function verifyToken(token) {
    if (!token) return null;
    try {
        const user = jwt.verify(token, TOKEN_SECRET);
        user.role = normalizeRole(user.role);
        return user;
    } catch (err) {
        return null;
    }
}

function requireAuth(req, res, next) {
    const header = req.get('Authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const user = verifyToken(token);

    if (!user) {
        return res.status(401).json({ error: 'Authentication required' });
    }

    req.user = user;
    next();
}

function requireRoles(...roles) {
    const allowed = roles.flat().map(normalizeRole);
    return (req, res, next) => {
        if (!req.user || !allowed.includes(req.user.role)) {
            return res.status(403).json({ error: 'You do not have permission for this action' });
        }
        next();
    };
}

function canAccessTab(role, tab) {
    return (ROLE_TABS[normalizeRole(role)] || []).includes(tab);
}

module.exports = {
    ROLE_TABS,
    normalizeRole,
    createToken,
    requireAuth,
    requireRoles,
    canAccessTab
};
