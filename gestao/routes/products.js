const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { HIDE_PRODUCT, safePurge } = require('../middleware/cleanup');
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT id, name, sale_price, cost, stock FROM products WHERE active = 1 ORDER BY name');
  res.json(rows);
});

function check(b) {
  if (!b.name?.trim()) return 'Informe o nome do sabonete.';
  if (b.sale_price === '' || b.sale_price == null || !(Number(b.sale_price) >= 0)) return 'Informe o preço de venda.';
  if (b.cost === '' || b.cost == null || !(Number(b.cost) >= 0)) return 'Informe o custo.';
  if (b.stock !== undefined && b.stock !== null && b.stock !== '' && !(Number.isInteger(Number(b.stock)) && Number(b.stock) >= 0)) return 'O estoque deve ser um número inteiro, zero ou maior.';
}
const stockOf = b => (b.stock === '' || b.stock == null ? null : Number(b.stock)); // em branco = não mexe

router.post('/', async (req, res) => {
  const err = check(req.body); if (err) return res.status(400).json({ error: err });
  try {
    const [r] = await pool.query('INSERT INTO products (name, sale_price, cost, stock) VALUES (?, ?, ?, ?)',
      [req.body.name.trim(), req.body.sale_price, req.body.cost, stockOf(req.body) ?? 0]);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe um sabonete com esse nome. Use Editar para mudar a quantidade.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.put('/:id', async (req, res) => {
  const err = check(req.body); if (err) return res.status(400).json({ error: err });
  try {
    const [r] = await pool.query('UPDATE products SET name = ?, sale_price = ?, cost = ?, stock = COALESCE(?, stock) WHERE id = ? AND active = 1',
      [req.body.name.trim(), req.body.sale_price, req.body.cost, stockOf(req.body), req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Sabonete não encontrado.' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe outro sabonete com esse nome.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    try { await pool.query('DELETE FROM products WHERE id = ?', [req.params.id]); await safePurge(pool); res.json({ ok: true }); }
    catch (e) {
      if (e.code !== 'ER_ROW_IS_REFERENCED_2') throw e;
      await pool.query(HIDE_PRODUCT, [req.params.id]); // já foi vendido: esconde e libera o nome
      await safePurge(pool);
      res.json({ ok: true, deactivated: true });
    }
  } catch (e) { console.error(e); res.status(500).json({ error: 'Não foi possível excluir.' }); }
});

module.exports = router;
