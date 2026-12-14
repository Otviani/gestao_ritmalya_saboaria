const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { HIDE_PRODUCT, safePurge } = require('../middleware/cleanup');
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT id, name, sale_price, cost FROM products WHERE active = 1 ORDER BY name');
  res.json(rows);
});

function check(b) {
  if (!b.name?.trim()) return 'Informe o nome do produto.';
  if (b.sale_price === '' || b.sale_price == null || !(Number(b.sale_price) >= 0)) return 'Informe o preço de venda.';
  if (!noCost(b) && !(Number(b.cost) >= 0)) return 'O custo deve ser um número, zero ou maior (ou deixe em branco).';
}
// Custo é opcional: em branco = "não informado" (guardado como NULL)
const noCost = b => b.cost === '' || b.cost == null;
const costOf = b => (noCost(b) ? null : Number(b.cost));

router.post('/', async (req, res) => {
  const err = check(req.body); if (err) return res.status(400).json({ error: err });
  try {
    const [r] = await pool.query('INSERT INTO products (name, sale_price, cost) VALUES (?, ?, ?)',
      [req.body.name.trim(), req.body.sale_price, costOf(req.body)]);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe um produto com esse nome. Use Editar para mudar os dados dele.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.put('/:id', async (req, res) => {
  const err = check(req.body); if (err) return res.status(400).json({ error: err });
  try {
    const [r] = await pool.query('UPDATE products SET name = ?, sale_price = ?, cost = ? WHERE id = ? AND active = 1',
      [req.body.name.trim(), req.body.sale_price, costOf(req.body), req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Produto não encontrado.' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe outro produto com esse nome.' });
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
