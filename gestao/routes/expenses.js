const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
router.use(auth);

// despesas do mês atual
router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, type, description, amount, spent_at FROM expenses
      WHERE DATE_FORMAT(spent_at, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
      ORDER BY spent_at DESC, id DESC`);
  res.json(rows);
});

router.put('/:id', async (req, res) => {
  const { description, amount, spent_at } = req.body;
  if (!description?.trim()) return res.status(400).json({ error: 'Informe a descrição.' });
  if (amount === '' || amount == null || !(Number(amount) >= 0)) return res.status(400).json({ error: 'Informe o valor.' });
  const [r] = await pool.query('UPDATE expenses SET description = ?, amount = ?, spent_at = COALESCE(?, spent_at) WHERE id = ?',
    [description.trim(), amount, spent_at || null, req.params.id]);
  r.affectedRows ? res.json({ ok: true }) : res.status(404).json({ error: 'Despesa não encontrada.' });
});

router.delete('/:id', async (req, res) => {
  const [r] = await pool.query('DELETE FROM expenses WHERE id = ?', [req.params.id]);
  r.affectedRows ? res.json({ ok: true }) : res.status(404).json({ error: 'Despesa não encontrada.' });
});

module.exports = router;
