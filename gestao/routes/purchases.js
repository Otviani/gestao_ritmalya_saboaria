const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.purchased_at, p.notes, m.name AS material, m.unit, pi.quantity, pi.total_price
       FROM purchases p JOIN purchase_items pi ON pi.purchase_id = p.id
       JOIN raw_materials m ON m.id = pi.material_id
      ORDER BY p.purchased_at DESC, p.id DESC LIMIT 50`);
  res.json(rows);
});

// Compra de uma matéria-prima: entra no estoque e atualiza o custo médio
router.post('/', async (req, res) => {
  const { material_id, quantity, total_price, purchased_at, notes } = req.body;
  const qty = Number(quantity), total = Number(total_price);
  if (!material_id || !(qty > 0) || !(total >= 0)) return res.status(400).json({ error: 'Informe matéria-prima, quantidade e valor pago.' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[m]] = await conn.query('SELECT stock, avg_cost FROM raw_materials WHERE id = ? FOR UPDATE', [material_id]);
    if (!m) { await conn.rollback(); return res.status(404).json({ error: 'Matéria-prima não encontrada.' }); }
    const newStock = m.stock + qty;
    const newAvg = (m.stock * m.avg_cost + total) / newStock;
    const [p] = await conn.query('INSERT INTO purchases (purchased_at, notes) VALUES (?, ?)', [purchased_at || new Date(), notes || null]);
    await conn.query('INSERT INTO purchase_items (purchase_id, material_id, quantity, total_price) VALUES (?, ?, ?, ?)', [p.insertId, material_id, qty, total]);
    await conn.query('UPDATE raw_materials SET stock = ?, avg_cost = ? WHERE id = ?', [newStock, newAvg, material_id]);
    await conn.commit();
    res.status(201).json({ id: p.insertId });
  } catch (e) { await conn.rollback(); console.error(e); res.status(500).json({ error: 'Não foi possível registrar a compra.' }); }
  finally { conn.release(); }
});

module.exports = router;
