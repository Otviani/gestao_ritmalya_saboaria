const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { Fail, transaction } = require('../middleware/fail');
const { safePurge } = require('../middleware/cleanup');
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.purchased_at, m.name, pi.unit, pi.quantity, pi.total_price
       FROM purchases p JOIN purchase_items pi ON pi.purchase_id = p.id
       JOIN raw_materials m ON m.id = pi.material_id
      ORDER BY p.purchased_at DESC, p.id DESC LIMIT 100`);
  res.json(rows);
});

function read(b) {
  const name = (b.name || '').trim(), unit = (b.unit || 'un').trim().slice(0, 10) || 'un';
  const quantity = Number(b.quantity), total = Number(b.total_price);
  if (!name) throw new Fail(400, 'Informe o item comprado.');
  if (!(quantity > 0)) throw new Fail(400, 'Informe a quantidade.');
  if (b.total_price === '' || b.total_price == null || !(total >= 0)) throw new Fail(400, 'Informe o valor pago.');
  return { name, unit, quantity, total, date: b.purchased_at || new Date() };
}

// o item é só um nome: usa o que já existe ou cria
async function materialId(conn, name, unit) {
  const [[m]] = await conn.query('SELECT id FROM raw_materials WHERE name = ? AND active = 1', [name]);
  if (m) return m.id;
  const [r] = await conn.query('INSERT INTO raw_materials (name, unit) VALUES (?, ?)', [name, unit]);
  return r.insertId;
}

router.post('/', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const d = read(req.body);
    const mid = await materialId(conn, d.name, d.unit);
    const [p] = await conn.query('INSERT INTO purchases (purchased_at) VALUES (?)', [d.date]);
    await conn.query('INSERT INTO purchase_items (purchase_id, material_id, quantity, total_price, unit) VALUES (?, ?, ?, ?, ?)', [p.insertId, mid, d.quantity, d.total, d.unit]);
    return { id: p.insertId };
  }, 'Não foi possível registrar a compra.');
  if (out) res.status(201).json(out);
});

router.put('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const d = read(req.body);
    const [[it]] = await conn.query('SELECT id FROM purchase_items WHERE purchase_id = ? LIMIT 1 FOR UPDATE', [req.params.id]);
    if (!it) throw new Fail(404, 'Compra não encontrada.');
    const mid = await materialId(conn, d.name, d.unit);
    await conn.query('UPDATE purchase_items SET material_id = ?, quantity = ?, total_price = ?, unit = ? WHERE id = ?', [mid, d.quantity, d.total, d.unit, it.id]);
    await conn.query('UPDATE purchases SET purchased_at = ? WHERE id = ?', [d.date, req.params.id]);
    return { ok: true };
  }, 'Não foi possível atualizar a compra.');
  if (out) { await safePurge(pool); res.json(out); }
});

router.delete('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const [r] = await conn.query('DELETE FROM purchases WHERE id = ?', [req.params.id]);
    if (!r.affectedRows) throw new Fail(404, 'Compra não encontrada.');
    return { ok: true };
  }, 'Não foi possível excluir a compra.');
  if (out) { await safePurge(pool); res.json(out); }
});

module.exports = router;
