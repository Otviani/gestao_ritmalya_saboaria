const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');

// quando um item é considerado "com estoque baixo"
const LOW = { sab: 5, emb: 15 };
const MONTH = col => `DATE_FORMAT(${col}, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')`;
const n = x => Number(x || 0);

router.get('/', auth, async (req, res) => {
  try {
    const [[v]] = await pool.query(
      `SELECT COALESCE(SUM(si.quantity * si.unit_price), 0) AS receita, COALESCE(SUM(si.quantity * si.unit_cost), 0) AS custo,
              COUNT(DISTINCT s.id) AS vendas
         FROM sales s JOIN sale_items si ON si.sale_id = s.id WHERE ${MONTH('s.sold_at')}`);
    const [[e]] = await pool.query(`SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE type = 'despesa' AND ${MONTH('spent_at')}`);
    const [[c]] = await pool.query(
      `SELECT COALESCE(SUM(pi.total_price), 0) AS total FROM purchases p JOIN purchase_items pi ON pi.purchase_id = p.id WHERE ${MONTH('p.purchased_at')}`);
    const [[sv]] = await pool.query('SELECT COALESCE(SUM(stock * cost), 0) AS valor, COALESCE(SUM(stock), 0) AS unidades FROM products WHERE active = 1');
    const [lowS] = await pool.query('SELECT name, stock FROM products WHERE active = 1 AND stock <= ? ORDER BY stock, name', [LOW.sab]);
    const [lowP] = await pool.query('SELECT name, stock FROM packaging WHERE active = 1 AND stock <= ? ORDER BY stock, name', [LOW.emb]);
    const [top] = await pool.query(
      `SELECT p.name, SUM(si.quantity) AS q FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
        WHERE ${MONTH('s.sold_at')} GROUP BY p.id, p.name ORDER BY q DESC, p.name LIMIT 4`);
    const [last] = await pool.query(
      `SELECT s.id, s.sold_at, GROUP_CONCAT(CONCAT(si.quantity, '× ', p.name) ORDER BY si.id SEPARATOR ', ') AS items,
              SUM(si.quantity * si.unit_price) AS value
         FROM sales s JOIN sale_items si ON si.sale_id = s.id JOIN products p ON p.id = si.product_id
        GROUP BY s.id, s.sold_at ORDER BY s.sold_at DESC, s.id DESC LIMIT 3`);
    // receita dos últimos 6 meses (o mês atual é o último)
    const [[cur]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m') AS ym");
    const [byMonth] = await pool.query(
      `SELECT DATE_FORMAT(s.sold_at, '%Y-%m') AS ym, SUM(si.quantity * si.unit_price) AS v
         FROM sales s JOIN sale_items si ON si.sale_id = s.id
        WHERE s.sold_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH) GROUP BY ym`);
    const [cy, cm] = cur.ym.split('-').map(Number);
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(cy, cm - 1 - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ ym, value: n((byMonth.find(r => r.ym === ym) || {}).v) });
    }
    const receita = n(v.receita), custo = n(v.custo), despesas = n(e.total);
    res.json({
      receita_mes: receita, custo_mes: custo, despesas_mes: despesas, lucro_mes: receita - custo - despesas, vendas_mes: v.vendas,
      compras_mes: n(c.total), valor_sabonetes: n(sv.valor), unidades_sabonetes: n(sv.unidades),
      alertas: [...lowS.map(r => ({ name: r.name, kind: 'Sabonete', qty: r.stock })), ...lowP.map(r => ({ name: r.name, kind: 'Embalagem', qty: r.stock }))],
      mais_vendidos: top.map(r => ({ name: r.name, qty: n(r.q) })),
      ultimas: last.map(r => ({ id: r.id, sold_at: r.sold_at, items: r.items, value: n(r.value) })),
      meses: months, limites: LOW
    });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Não foi possível carregar o resumo.' }); }
});

module.exports = router;
