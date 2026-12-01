const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');

const MONTH = col => `DATE_FORMAT(${col}, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')`;
const one = async sql => Object.values((await pool.query(sql))[0][0])[0];

router.get('/', auth, async (req, res) => {
  const comprado = await one('SELECT COALESCE(SUM(total_price),0) FROM purchase_items');
  const investido = await one("SELECT COALESCE(SUM(amount),0) FROM expenses WHERE type='investimento'");
  const despesas = await one(`SELECT COALESCE(SUM(amount),0) FROM expenses WHERE type='despesa' AND ${MONTH('spent_at')}`);
  const [[v]] = await pool.query(
    `SELECT COALESCE(SUM(si.quantity*si.unit_price),0) AS receita, COALESCE(SUM(si.quantity*si.unit_cost),0) AS custo,
            COUNT(DISTINCT s.id) AS vendas
       FROM sales s JOIN sale_items si ON si.sale_id = s.id WHERE ${MONTH('s.sold_at')}`);
  const [baixo] = await pool.query('SELECT id, name, unit, stock, min_stock FROM raw_materials WHERE active=1 AND stock <= min_stock ORDER BY name');
  const valorEstoque = await one('SELECT COALESCE(SUM(stock*avg_cost),0) FROM raw_materials WHERE active=1');
  res.json({
    investimento_total: Number(comprado) + Number(investido),
    receita_mes: Number(v.receita), custo_mes: Number(v.custo), despesas_mes: Number(despesas), vendas_mes: v.vendas,
    lucro_mes: Number(v.receita) - Number(v.custo) - Number(despesas),
    valor_estoque_materias: Number(valorEstoque), estoque_baixo: baixo
  });
});

module.exports = router;
