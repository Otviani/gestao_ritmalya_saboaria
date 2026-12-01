const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM raw_materials WHERE active = 1 ORDER BY name');
  res.json(rows);
});

router.post('/', async (req, res) => {
  const { name, unit, min_stock } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Informe o nome da matéria-prima.' });
  try {
    const [r] = await pool.query('INSERT INTO raw_materials (name, unit, min_stock) VALUES (?, ?, ?)', [name.trim(), unit || 'g', min_stock || 0]);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Essa matéria-prima já está cadastrada.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.put('/:id', async (req, res) => {
  await pool.query('UPDATE raw_materials SET name=?, unit=?, min_stock=? WHERE id=?', [req.body.name, req.body.unit, req.body.min_stock || 0, req.params.id]);
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  try { await pool.query('DELETE FROM raw_materials WHERE id = ?', [req.params.id]); }
  catch (e) {
    if (e.code !== 'ER_ROW_IS_REFERENCED_2') throw e;
    await pool.query('UPDATE raw_materials SET active = 0 WHERE id = ?', [req.params.id]); // tem histórico: só esconde
  }
  res.json({ ok: true });
});

module.exports = router;
