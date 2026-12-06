const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { HIDE_MATERIAL, safePurge } = require('../middleware/cleanup');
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

// Editar: nome, unidade, estoque mínimo e (opcional) estoque atual, para acertar contagem
router.put('/:id', async (req, res) => {
  try {
    const { name, unit, min_stock, stock } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Informe o nome da matéria-prima.' });
    const [[cur]] = await pool.query('SELECT unit FROM raw_materials WHERE id = ?', [req.params.id]);
    if (!cur) return res.status(404).json({ error: 'Matéria-prima não encontrada.' });
    if (unit && unit !== cur.unit) {
      const [[u]] = await pool.query(
        `SELECT (SELECT COUNT(*) FROM purchase_items WHERE material_id = ?) +
                (SELECT COUNT(*) FROM product_recipes WHERE material_id = ?) AS n`, [req.params.id, req.params.id]);
      if (u.n > 0) return res.status(400).json({ error: 'Não dá para trocar a unidade de um insumo que já tem compras ou receitas (os números ficariam errados). Cadastre um novo insumo com a outra unidade.' });
    }
    const newStock = stock === '' || stock == null ? null : Number(stock);
    if (newStock !== null && !(newStock >= 0)) return res.status(400).json({ error: 'O estoque não pode ser negativo.' });
    await pool.query('UPDATE raw_materials SET name = ?, unit = ?, min_stock = ?, stock = COALESCE(?, stock) WHERE id = ?',
      [name.trim(), unit || cur.unit, min_stock || 0, newStock, req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe outra matéria-prima com esse nome.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const [used] = await pool.query(
      `SELECT p.name FROM product_recipes r JOIN products p ON p.id = r.product_id
        WHERE r.material_id = ? AND p.active = 1`, [req.params.id]);
    if (used.length) return res.status(409).json({ error: `Esse insumo é usado na receita de: ${used.map(u => u.name).join(', ')}. Tire-o da receita antes de excluir.` });
    try { await pool.query('DELETE FROM raw_materials WHERE id = ?', [req.params.id]); await safePurge(pool); res.json({ ok: true }); }
    catch (e) {
      if (e.code !== 'ER_ROW_IS_REFERENCED_2') throw e;
      await pool.query(HIDE_MATERIAL, [req.params.id]); // tem histórico: esconde e libera o nome
      await safePurge(pool);
      res.json({ ok: true, deactivated: true });
    }
  } catch (e) { console.error(e); res.status(500).json({ error: 'Não foi possível excluir.' }); }
});

module.exports = router;
