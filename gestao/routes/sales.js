const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { Fail, transaction } = require('../middleware/fail');
const { safePurge } = require('../middleware/cleanup');
router.use(auth);

router.get('/', async (req, res) => {
  const [sales] = await pool.query('SELECT id, sold_at, customer, payment_method, notes FROM sales ORDER BY sold_at DESC, id DESC LIMIT 50');
  if (sales.length) {
    const ids = sales.map(s => s.id);
    const [items] = await pool.query(
      `SELECT si.sale_id, si.product_id, si.quantity, si.unit_price, si.unit_cost, p.name
         FROM sale_items si JOIN products p ON p.id = si.product_id WHERE si.sale_id IN (?) ORDER BY si.id`, [ids]);
    const [packs] = await pool.query(
      `SELECT sp.sale_id, sp.packaging_id, sp.quantity, k.name
         FROM sale_packaging sp JOIN packaging k ON k.id = sp.packaging_id WHERE sp.sale_id IN (?)`, [ids]);
    sales.forEach(s => {
      s.items = items.filter(i => i.sale_id === s.id);
      s.packaging = packs.filter(k => k.sale_id === s.id);
      s.total = s.items.reduce((t, i) => t + i.quantity * i.unit_price, 0);
      s.profit = s.items.reduce((t, i) => t + i.quantity * (i.unit_price - (i.unit_cost || 0)), 0);
      s.no_cost = s.items.some(i => i.unit_cost == null); // algum item sem custo informado: o lucro está incompleto
    });
  }
  res.json(sales);
});

const PAYMENTS = ['Pix', 'Dinheiro', 'Cartão', 'Outro'];
// Cliente e forma de pagamento são opcionais
function header(b) {
  const customer = String(b.customer || '').trim().slice(0, 120) || null;
  const pay = String(b.payment_method || '').trim() || null;
  if (pay && !PAYMENTS.includes(pay)) throw new Fail(400, 'Forma de pagamento inválida.');
  return { customer, pay };
}

// Valida os itens da venda (pode haver vários produtos) e calcula preço/custo. Não há estoque de produtos:
// ela faz os sabonetes por encomenda. keepCost: custo já gravado, mantido ao editar uma venda antiga.
async function buildLines(conn, items, keepCost = {}) {
  if (!Array.isArray(items) || !items.length) throw new Fail(400, 'Adicione pelo menos um produto à venda.');
  const lines = [];
  for (const it of items) {
    const qty = parseInt(it.quantity, 10);
    if (!it.product_id || !(qty > 0)) throw new Fail(400, 'Informe o produto e a quantidade.');
    const kept = keepCost[it.product_id] !== undefined; // produto que já estava na venda pode continuar, mesmo se foi removido da lista
    const [[p]] = await conn.query(`SELECT id, name, sale_price, cost FROM products WHERE id = ?${kept ? '' : ' AND active = 1'}`, [it.product_id]);
    if (!p) throw new Fail(404, 'Produto não encontrado.');
    const price = it.unit_price === '' || it.unit_price == null ? p.sale_price : Number(it.unit_price);
    if (!(price >= 0)) throw new Fail(400, 'Valor unitário inválido.');
    lines.push({ p, qty, price, cost: kept && keepCost[it.product_id] != null ? keepCost[it.product_id] : (p.cost == null ? null : Number(p.cost)) });
  }
  return lines;
}

// Cada embalagem escolhida gasta 1 unidade por venda
async function buildPacks(conn, ids) {
  const out = [];
  for (const id of [...new Set((ids || []).map(Number))]) {
    const [[k]] = await conn.query('SELECT id, name, stock FROM packaging WHERE id = ? AND active = 1 FOR UPDATE', [id]);
    if (!k) throw new Fail(404, 'Embalagem não encontrada.');
    if (k.stock < 1) throw new Fail(400, `A embalagem "${k.name}" está sem estoque. Desmarque-a ou registre a compra.`);
    out.push(k);
  }
  return out;
}

async function write(conn, saleId, lines, packs) {
  for (const l of lines) {
    await conn.query('INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, unit_cost) VALUES (?, ?, ?, ?, ?)',
      [saleId, l.p.id, l.qty, l.price, l.cost == null ? null : Number(l.cost).toFixed(2)]);
  }
  for (const k of packs) {
    await conn.query('INSERT INTO sale_packaging (sale_id, packaging_id, quantity) VALUES (?, ?, 1)', [saleId, k.id]);
    await conn.query('UPDATE packaging SET stock = stock - 1 WHERE id = ?', [k.id]);
  }
}

// Devolve ao estoque as embalagens de uma venda; devolve o custo gravado de cada produto (null = sem custo)
async function giveBack(conn, saleId) {
  const [old] = await conn.query('SELECT product_id, quantity, unit_cost FROM sale_items WHERE sale_id = ?', [saleId]);
  const costs = {};
  for (const o of old) {
    if (costs[o.product_id] === undefined) costs[o.product_id] = o.unit_cost == null ? null : Number(o.unit_cost);
  }
  const [packs] = await conn.query('SELECT packaging_id, quantity FROM sale_packaging WHERE sale_id = ?', [saleId]);
  for (const k of packs) await conn.query('UPDATE packaging SET stock = stock + ? WHERE id = ?', [k.quantity, k.packaging_id]);
  await conn.query('DELETE FROM sale_packaging WHERE sale_id = ?', [saleId]);
  return costs;
}

router.post('/', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const h = header(req.body);
    const lines = await buildLines(conn, req.body.items);
    const packs = await buildPacks(conn, req.body.packaging);
    const [s] = await conn.query('INSERT INTO sales (sold_at, customer, payment_method, notes) VALUES (?, ?, ?, ?)',
      [req.body.sold_at || new Date(), h.customer, h.pay, req.body.notes || null]);
    await write(conn, s.insertId, lines, packs);
    return { id: s.insertId };
  }, 'Não foi possível registrar a venda.');
  if (out) res.status(201).json(out);
});

// Editar: devolve as embalagens antigas, valida os itens novos e regrava (mantém o custo de produtos que já estavam na venda)
router.put('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const [[s]] = await conn.query('SELECT id FROM sales WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!s) throw new Fail(404, 'Venda não encontrada.');
    const h = header(req.body);
    const costs = await giveBack(conn, s.id);
    const lines = await buildLines(conn, req.body.items, costs);
    const packs = await buildPacks(conn, req.body.packaging);
    await conn.query('UPDATE sales SET sold_at = COALESCE(?, sold_at), customer = ?, payment_method = ?, notes = ? WHERE id = ?',
      [req.body.sold_at || null, h.customer, h.pay, req.body.notes || null, s.id]);
    await conn.query('DELETE FROM sale_items WHERE sale_id = ?', [s.id]);
    await write(conn, s.id, lines, packs);
    return { ok: true };
  }, 'Não foi possível atualizar a venda.');
  if (out) { await safePurge(pool); res.json(out); }
});

router.delete('/:id', async (req, res) => {
  const out = await transaction(pool, res, async conn => {
    const [[s]] = await conn.query('SELECT id FROM sales WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!s) throw new Fail(404, 'Venda não encontrada.');
    await giveBack(conn, s.id);
    await conn.query('DELETE FROM sales WHERE id = ?', [s.id]);
    return { ok: true };
  }, 'Não foi possível excluir a venda.');
  if (out) { await safePurge(pool); res.json(out); }
});

module.exports = router;