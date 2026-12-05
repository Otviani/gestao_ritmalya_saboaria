const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { Fail, transaction } = require('../middleware/fail');
router.use(auth);

router.get('/', async (req, res) => {
  const [sales] = await pool.query('SELECT * FROM sales ORDER BY sold_at DESC, id DESC LIMIT 50');
  if (sales.length) {
    const [items] = await pool.query(
      `SELECT si.sale_id, si.product_id, si.quantity, si.unit_price, si.unit_cost, p.name
         FROM sale_items si JOIN products p ON p.id = si.product_id WHERE si.sale_id IN (?)`, [sales.map(s => s.id)]);
    sales.forEach(s => {
      s.items = items.filter(i => i.sale_id === s.id);
      s.total = s.items.reduce((t, i) => t + i.quantity * i.unit_price, 0);
    });
  }
  res.json(sales);
});

// Valida os itens contra o estoque (somando linhas repetidas do mesmo produto) e calcula custo/preço
async function buildLines(conn, items, keepCost = {}) {
  if (!Array.isArray(items) || !items.length) throw new Fail(400, 'Adicione pelo menos um produto à venda.');
  const used = {}, lines = [];
  for (const it of items) {
    const qty = parseInt(it.quantity, 10);
    if (!it.product_id || !(qty > 0)) throw new Fail(400, 'Informe produto e quantidade em todos os itens.');
    const [[p]] = await conn.query('SELECT id, name, sale_price, stock FROM products WHERE id = ? AND active = 1 FOR UPDATE', [it.product_id]);
    if (!p) throw new Fail(404, 'Produto não encontrado.');
    used[p.id] = (used[p.id] || 0) + qty;
    if (p.stock < used[p.id]) throw new Fail(400, `"${p.name}" tem só ${p.stock} em estoque.`);
    const price = it.unit_price === '' || it.unit_price == null ? p.sale_price : Number(it.unit_price);
    if (!(price >= 0)) throw new Fail(400, 'Preço inválido.');
    let cost = keepCost[p.id];
    if (cost === undefined) {
      const [[c]] = await conn.query(
        `SELECT COALESCE(SUM(r.quantity * m.avg_cost), 0) AS cost
           FROM product_recipes r JOIN raw_materials m ON m.id = r.material_id WHERE r.product_id = ?`, [p.id]);
      cost = Number(c.cost);
    }
    lines.push({ p, qty, price, cost });
  }
  return lines;
}

async function writeItems(conn, saleId, lines) {
  for (const l of lines) {
    await conn.query('INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, unit_cost) VALUES (?, ?, ?, ?, ?)',
      [saleId, l.p.id, l.qty, l.price, l.cost.toFixed(2)]);
    await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [l.qty, l.p.id]);
  }
}

// Devolve ao estoque os itens de uma venda e devolve o custo gravado de cada produto
async function giveBack(conn, saleId) {
  const [old] = await conn.query('SELECT product_id, quantity, unit_cost FROM sale_items WHERE sale_id = ?', [saleId]);
  const costs = {};
  for (const o of old) {
    await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [o.quantity, o.product_id]);
    if (costs[o.product_id] === undefined) costs[o.product_id] = Number(o.unit_cost);
  }
  return costs;
}

router.post('/', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const lines = await buildLines(conn, req.body.items);
    const [s] = await conn.query('INSERT INTO sales (sold_at, customer, payment_method, notes) VALUES (?, ?, ?, ?)',
      [req.body.sold_at || new Date(), req.body.customer || null, req.body.payment_method || null, req.body.notes || null]);
    await writeItems(conn, s.insertId, lines);
    return { id: s.insertId };
  }, 'Não foi possível registrar a venda.');
  if (out) res.status(201).json(out);
});

// Editar venda: devolve o estoque antigo, valida os itens novos e regrava (mantém o custo de produtos que já estavam na venda)
router.put('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const [[s]] = await conn.query('SELECT id FROM sales WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!s) throw new Fail(404, 'Venda não encontrada.');
    const costs = await giveBack(conn, s.id);
    const lines = await buildLines(conn, req.body.items, costs);
    await conn.query('UPDATE sales SET sold_at = COALESCE(?, sold_at), customer = ?, payment_method = ?, notes = ? WHERE id = ?',
      [req.body.sold_at || null, req.body.customer || null, req.body.payment_method || null, req.body.notes || null, s.id]);
    await conn.query('DELETE FROM sale_items WHERE sale_id = ?', [s.id]);
    await writeItems(conn, s.id, lines);
    return { ok: true };
  }, 'Não foi possível atualizar a venda.');
  if (out) res.json(out);
});

// Excluir venda: os sabonetes voltam ao estoque
router.delete('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const [[s]] = await conn.query('SELECT id FROM sales WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!s) throw new Fail(404, 'Venda não encontrada.');
    await giveBack(conn, s.id);
    await conn.query('DELETE FROM sales WHERE id = ?', [s.id]);
    return { ok: true };
  }, 'Não foi possível excluir a venda.');
  if (out) res.json(out);
});

module.exports = router;
