const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { Fail, transaction } = require('../middleware/fail');
router.use(auth);

const r3 = n => Number(n.toFixed(3));

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT pr.id, pr.product_id, pr.produced_at, pr.quantity, pr.total_cost, p.name AS product
       FROM productions pr JOIN products p ON p.id = pr.product_id
      ORDER BY pr.produced_at DESC, pr.id DESC LIMIT 50`);
  res.json(rows);
});

// Gasta os insumos da receita para `qty` unidades. Devolve custo total e o que foi gasto.
async function consume(conn, productId, qty) {
  const [recipe] = await conn.query(
    `SELECT r.material_id, r.quantity, m.name, m.unit, m.stock, m.avg_cost
       FROM product_recipes r JOIN raw_materials m ON m.id = r.material_id
      WHERE r.product_id = ? FOR UPDATE`, [productId]);
  if (!recipe.length) throw new Fail(400, 'Esse produto não tem receita cadastrada.');
  let cost = 0;
  const falta = [], used = [];
  for (const r of recipe) {
    const need = r.quantity * qty;
    if (need > r.stock + 1e-9) falta.push(`${r.name} (precisa de ${+need.toFixed(3)} ${r.unit}, tem ${+r.stock.toFixed(3)})`);
    cost += need * r.avg_cost;
    used.push({ material_id: r.material_id, quantity: need });
  }
  if (falta.length) throw new Fail(400, 'Estoque insuficiente: ' + falta.join('; ') + '.');
  for (const u of used) await conn.query('UPDATE raw_materials SET stock = ? WHERE id = ?',
    [r3(recipe.find(r => r.material_id === u.material_id).stock - u.quantity), u.material_id]);
  return { cost: Number(cost.toFixed(2)), used };
}

// Devolve ao estoque os insumos gastos numa produção (usa o registro exato; se não houver, a receita atual)
async function restore(conn, prod) {
  let [items] = await conn.query('SELECT material_id, quantity FROM production_items WHERE production_id = ?', [prod.id]);
  if (!items.length)
    [items] = await conn.query('SELECT material_id, quantity * ? AS quantity FROM product_recipes WHERE product_id = ?', [prod.quantity, prod.product_id]);
  for (const i of items) await conn.query('UPDATE raw_materials SET stock = ROUND(stock + ?, 3) WHERE id = ?', [i.quantity, i.material_id]);
}

async function saveItems(conn, productionId, used) {
  await conn.query('DELETE FROM production_items WHERE production_id = ?', [productionId]);
  for (const u of used) await conn.query('INSERT INTO production_items (production_id, material_id, quantity) VALUES (?, ?, ?)', [productionId, u.material_id, r3(u.quantity)]);
}

async function lockProduct(conn, id) {
  const [[p]] = await conn.query('SELECT id, stock FROM products WHERE id = ? FOR UPDATE', [id]);
  if (!p) throw new Fail(404, 'Produto não encontrado.');
  return p;
}
const SOLD = 'Parte desses sabonetes já foi vendida, então o estoque ficaria negativo. Apague ou ajuste as vendas antes.';

router.post('/', async (req, res) => {
  const qty = parseInt(req.body.quantity, 10);
  if (!req.body.product_id || !(qty > 0)) return res.status(400).json({ error: 'Escolha o produto e a quantidade produzida.' });
  const out = await transaction(pool, res, async conn => {
    const prod = await lockProduct(conn, req.body.product_id);
    const { cost, used } = await consume(conn, prod.id, qty);
    await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [qty, prod.id]);
    const [o] = await conn.query('INSERT INTO productions (product_id, quantity, total_cost, produced_at) VALUES (?, ?, ?, ?)',
      [prod.id, qty, cost, req.body.produced_at || new Date()]);
    await saveItems(conn, o.insertId, used);
    return { id: o.insertId, total_cost: cost };
  }, 'Não foi possível registrar a produção.');
  if (out) res.status(201).json(out);
});

async function loadProduction(conn, id) {
  const [[old]] = await conn.query('SELECT * FROM productions WHERE id = ? FOR UPDATE', [id]);
  if (!old) throw new Fail(404, 'Produção não encontrada.');
  return old;
}

// Editar (quantidade e data): devolve os insumos antigos e gasta de novo com a quantidade nova
router.put('/:id', async (req, res) => {
  const qty = parseInt(req.body.quantity, 10);
  if (!(qty > 0)) return res.status(400).json({ error: 'Informe a quantidade produzida.' });
  const out = await transaction(pool, res, async conn => {
    const old = await loadProduction(conn, req.params.id);
    const prod = await lockProduct(conn, old.product_id);
    if (prod.stock - old.quantity + qty < 0) throw new Fail(400, SOLD);
    await restore(conn, old);
    const { cost, used } = await consume(conn, prod.id, qty);
    await conn.query('UPDATE products SET stock = stock - ? + ? WHERE id = ?', [old.quantity, qty, prod.id]);
    await conn.query('UPDATE productions SET quantity = ?, total_cost = ?, produced_at = COALESCE(?, produced_at) WHERE id = ?',
      [qty, cost, req.body.produced_at || null, old.id]);
    await saveItems(conn, old.id, used);
    return { ok: true, total_cost: cost };
  }, 'Não foi possível atualizar a produção.');
  if (out) res.json(out);
});

// Excluir: devolve os insumos ao estoque e tira os sabonetes do estoque de prontos
router.delete('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const old = await loadProduction(conn, req.params.id);
    const prod = await lockProduct(conn, old.product_id);
    if (prod.stock < old.quantity) throw new Fail(400, SOLD);
    await restore(conn, old);
    await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [old.quantity, prod.id]);
    await conn.query('DELETE FROM productions WHERE id = ?', [old.id]);
    return { ok: true };
  }, 'Não foi possível excluir a produção.');
  if (out) res.json(out);
});

module.exports = router;
