async function exists(pool, table, idCol, id) {
    const q = `SELECT 1 FROM ${table} WHERE ${idCol} = $1 LIMIT 1`;
    const res = await pool.query(q, [id]);
    return res.rows.length > 0;
}

function toNumber(v, fallback = null) {
    if (v === undefined || v === null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
}

module.exports = { exists, toNumber };
