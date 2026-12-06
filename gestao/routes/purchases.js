const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { Fail, transaction } = require('../middleware/fail');
const { safePurge } = require('../middleware/cleanup');
router.use(auth);

const r3 = n => Number(n.toFixed(3));

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.purchased_at, p.notes, m.id AS material_id, m.name AS material, m.unit, pi.quantity, pi.total_price
       FROM purchases p JOIN purchase_items pi ON pi.purchase_id = p.id
       JOIN raw_materials m ON m.id = pi.material_id
      ORDER BY p.purchased_at DESC, p.id DESC LIMIT 50`);
  res.json(rows);
});

// Compra: entra no estoque e atualiza o custo médio
router.post('/', async (req, res) => {
  const { material_id, quantity, total_price, purchased_at, notes } = req.body;
  const qty = Number(quantity), total = Number(total_price);
  if (!material_id || !(qty > 0) || !(total >= 0)) return res.status(400).json({ error: 'Informe matéria-prima, quantidade e valor pago.' });
  const out = await transaction(pool, res, async conn => {
    const [[m]] = await conn.query('SELECT stock, avg_cost FROM raw_materials WHERE id = ? FOR UPDATE', [material_id]);
    if (!m) throw new Fail(404, 'Matéria-prima não encontrada.');
    const newStock = m.stock + qty;
    const newAvg = (m.stock * m.avg_cost + total) / newStock;
    const [p] = await conn.query('INSERT INTO purchases (purchased_at, notes) VALUES (?, ?)', [purchased_at || new Date(), notes || null]);
    await conn.query('INSERT INTO purchase_items (purchase_id, material_id, quantity, total_price) VALUES (?, ?, ?, ?)', [p.insertId, material_id, qty, total]);
    await conn.query('UPDATE raw_materials SET stock = ?, avg_cost = ? WHERE id = ?', [r3(newStock), newAvg, material_id]);
    return { id: p.insertId };
  }, 'Não foi possível registrar a compra.');
  if (out) res.status(201).json(out);
});

async function loadItem(conn, id) {
  const [[it]] = await conn.query(
    `SELECT pi.id AS item_id, pi.material_id, pi.quantity, pi.total_price
       FROM purchase_items pi WHERE pi.purchase_id = ? LIMIT 1 FOR UPDATE`, [id]);
  if (!it) throw new Fail(404, 'Compra não encontrada.');
  const [[m]] = await conn.query('SELECT stock, avg_cost FROM raw_materials WHERE id = ? FOR UPDATE', [it.material_id]);
  return { it, m };
}
const TOO_LATE = 'Parte dessa compra já foi usada em produções, então o estoque ficaria negativo. Se foi um erro de digitação, ajuste o estoque na própria matéria-prima.';

// Editar compra (quantidade, valor, data, observação): refaz estoque e custo médio
router.put('/:id', async (req, res) => {
  const qty = Number(req.body.quantity), total = Number(req.body.total_price);
  if (!(qty > 0) || !(total >= 0)) return res.status(400).json({ error: 'Informe quantidade e valor pago.' });
  const out = await transaction(pool, res, async conn => {
    const { it, m } = await loadItem(conn, req.params.id);
    const newStock = m.stock - it.quantity + qty;
    if (newStock < -1e-9) throw new Fail(400, TOO_LATE);
    const value = Math.max(m.stock * m.avg_cost - it.total_price + total, 0);
    const avg = newStock > 1e-9 ? value / newStock : m.avg_cost;
    await conn.query('UPDATE purchase_items SET quantity = ?, total_price = ? WHERE id = ?', [qty, total, it.item_id]);
    await conn.query('UPDATE purchases SET purchased_at = COALESCE(?, purchased_at), notes = ? WHERE id = ?', [req.body.purchased_at || null, req.body.notes || null, req.params.id]);
    await conn.query('UPDATE raw_materials SET stock = ?, avg_cost = ? WHERE id = ?', [r3(Math.max(newStock, 0)), avg, it.material_id]);
    return { ok: true };
  }, 'Não foi possível atualizar a compra.');
  if (out) res.json(out);
});

// Excluir compra: tira a quantidade do estoque e refaz o custo médio
router.delete('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const { it, m } = await loadItem(conn, req.params.id);
    const newStock = m.stock - it.quantity;
    if (newStock < -1e-9) throw new Fail(400, TOO_LATE);
    const value = Math.max(m.stock * m.avg_cost - it.total_price, 0);
    const avg = newStock > 1e-9 ? value / newStock : m.avg_cost;
    await conn.query('DELETE FROM purchases WHERE id = ?', [req.params.id]);
    await conn.query('UPDATE raw_materials SET stock = ?, avg_cost = ? WHERE id = ?', [r3(Math.max(newStock, 0)), avg, it.material_id]);
    return { ok: true };
  }, 'Não foi possível excluir a compra.');
  if (out) { await safePurge(pool); res.json(out); }
});

module.exports = router;
