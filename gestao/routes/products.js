const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { HIDE_PRODUCT, safePurge } = require('../middleware/cleanup');
router.use(auth);

const COST = `COALESCE((SELECT SUM(r.quantity * m.avg_cost) FROM product_recipes r
                         JOIN raw_materials m ON m.id = r.material_id WHERE r.product_id = p.id), 0)`;

router.get('/', async (req, res) => {
  const [rows] = await pool.query(`SELECT p.*, ${COST} AS cost FROM products p WHERE p.active = 1 ORDER BY p.name`);
  const [rec] = await pool.query('SELECT product_id, material_id, quantity FROM product_recipes');
  rows.forEach(p => { p.cost = Number(p.cost); p.recipe = rec.filter(r => r.product_id === p.id); });
  res.json(rows);
});

function checkBody(b) {
  if (!b.name?.trim()) return 'Informe o nome do produto.';
  if (!(Number(b.sale_price) >= 0) || b.sale_price === '') return 'Informe o preço de venda.';
  if (b.stock !== undefined && b.stock !== null && b.stock !== '' && !(Number.isInteger(Number(b.stock)) && Number(b.stock) >= 0)) return 'O estoque deve ser um número inteiro, zero ou maior.';
  const rec = b.recipe;
  if (!Array.isArray(rec) || !rec.length) return 'Adicione pelo menos um insumo na receita.';
  const ids = new Set();
  for (const r of rec) {
    if (!r.material_id || !(Number(r.quantity) > 0)) return 'Cada insumo da receita precisa de uma quantidade maior que zero.';
    if (ids.has(String(r.material_id))) return 'Há um insumo repetido na receita.';
    ids.add(String(r.material_id));
  }
}

async function saveRecipe(conn, productId, recipe) {
  await conn.query('DELETE FROM product_recipes WHERE product_id = ?', [productId]);
  for (const r of recipe)
    await conn.query('INSERT INTO product_recipes (product_id, material_id, quantity) VALUES (?, ?, ?)', [productId, r.material_id, r.quantity]);
}

async function save(req, res, id) {
  const err = checkBody(req.body);
  if (err) return res.status(400).json({ error: err });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // estoque: em branco = não mexe (editar) ou começa em 0 (novo produto)
    const stock = req.body.stock === '' || req.body.stock == null ? null : Number(req.body.stock);
    if (id) await conn.query('UPDATE products SET name = ?, sale_price = ?, stock = COALESCE(?, stock) WHERE id = ?', [req.body.name.trim(), req.body.sale_price, stock, id]);
    else { const [r] = await conn.query('INSERT INTO products (name, sale_price, stock) VALUES (?, ?, ?)', [req.body.name.trim(), req.body.sale_price, stock ?? 0]); id = r.insertId; }
    await saveRecipe(conn, id, req.body.recipe);
    await conn.commit();
    res.status(201).json({ id });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe um produto com esse nome.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar o produto.' });
  } finally { conn.release(); }
}

router.post('/', (req, res) => save(req, res, null));
router.put('/:id', (req, res) => save(req, res, req.params.id));

router.delete('/:id', async (req, res) => {
  try { await pool.query('DELETE FROM products WHERE id = ?', [req.params.id]); await safePurge(pool); res.json({ ok: true }); }
  catch (e) {
    if (e.code !== 'ER_ROW_IS_REFERENCED_2') { console.error(e); return res.status(500).json({ error: 'Não foi possível excluir.' }); }
    await pool.query(HIDE_PRODUCT, [req.params.id]); // já tem histórico: esconde e libera o nome
    await safePurge(pool);
    res.json({ ok: true, deactivated: true });
  }
});

module.exports = router;
