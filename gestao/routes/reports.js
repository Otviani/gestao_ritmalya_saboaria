// Relatório mensal para automações (ex.: n8n). Não usa o login das telas:
// o acesso é pela chave REPORTS_API_KEY do .env, enviada no header X-Api-Key.
const crypto = require('crypto');
const router = require('express').Router();
const pool = require('../db');

const LOW_PACKAGING = 15; // mesmo limite do painel
const n = x => Number(x || 0);
const round2 = x => Math.round(x * 100) / 100;
const cleanName = s => String(s).replace(/ \(excluído #\d+\)$/, ''); // itens escondidos aparecem com o nome original

function apiKey(req, res, next) {
  const expected = process.env.REPORTS_API_KEY;
  if (!expected) return res.status(503).json({ error: 'Relatórios desativados: defina REPORTS_API_KEY no .env.' });
  const given = Buffer.from(String(req.get('x-api-key') || ''));
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    return res.status(401).json({ error: 'Chave de API inválida.' });
  }
  next();
}

// '2026-11' -> { ym, start: '2026-11-01', end: '2026-12-01' }
function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  return { ym, start: iso(new Date(y, m - 1, 1)), end: iso(new Date(y, m, 1)) };
}
const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

async function totals({ start, end }) {
  const [[v]] = await pool.query(
    `SELECT COALESCE(SUM(si.quantity * si.unit_price), 0) AS receita,
            COALESCE(SUM(si.quantity * COALESCE(si.unit_cost, 0)), 0) AS custo,
            COUNT(DISTINCT s.id) AS vendas,
            COUNT(DISTINCT CASE WHEN si.unit_cost IS NULL THEN s.id END) AS sem_custo,
            COALESCE(SUM(CASE WHEN si.unit_cost IS NULL THEN si.quantity * si.unit_price END), 0) AS receita_sem_custo
       FROM sales s JOIN sale_items si ON si.sale_id = s.id
      WHERE s.sold_at >= ? AND s.sold_at < ?`, [start, end]);
  const [[e]] = await pool.query(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE type = 'despesa' AND spent_at >= ? AND spent_at < ?`, [start, end]);
  const [[c]] = await pool.query(
    `SELECT COALESCE(SUM(pi.total_price), 0) AS total
       FROM purchases p JOIN purchase_items pi ON pi.purchase_id = p.id
      WHERE p.purchased_at >= ? AND p.purchased_at < ?`, [start, end]);
  const receita = n(v.receita), custo = n(v.custo), despesas = n(e.total), vendas = n(v.vendas);
  return {
    receita: round2(receita), custo: round2(custo), despesas: round2(despesas),
    lucro: round2(receita - custo - despesas),
    vendas, ticket_medio: vendas ? round2(receita / vendas) : 0,
    compras_materia_prima: round2(n(c.total)),
    vendas_sem_custo: n(v.sem_custo), receita_sem_custo: round2(n(v.receita_sem_custo))
  };
}

// variação percentual; null quando o mês anterior foi zero (não dá para comparar)
const pct = (cur, prev) => (prev ? round2(((cur - prev) / Math.abs(prev)) * 100) : null);

// GET /api/reports/monthly?month=2026-11   (sem month: mês anterior ao atual)
router.get('/monthly', apiKey, async (req, res) => {
  let ym = req.query.month;
  if (ym !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) {
    return res.status(400).json({ error: 'Use o mês no formato AAAA-MM, por exemplo 2026-11.' });
  }
  try {
    if (!ym) {
      const [[cur]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m') AS ym");
      ym = shiftMonth(cur.ym, -1);
    }
    const range = monthRange(ym);
    const prevRange = monthRange(shiftMonth(ym, -1));
    const p = [range.start, range.end];

    const [resumo, anterior] = await Promise.all([totals(range), totals(prevRange)]);

    const [produtos] = await pool.query(
      `SELECT p.name, SUM(si.quantity) AS qtd, SUM(si.quantity * si.unit_price) AS receita
         FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
        WHERE s.sold_at >= ? AND s.sold_at < ?
        GROUP BY p.id, p.name ORDER BY qtd DESC, receita DESC, p.name`, p);
    const [semVenda] = await pool.query(
      `SELECT name FROM products WHERE active = 1 AND id NOT IN (
         SELECT si.product_id FROM sale_items si JOIN sales s ON s.id = si.sale_id
          WHERE s.sold_at >= ? AND s.sold_at < ?) ORDER BY name`, p);
    // uma venda pode ter várias formas (sale_payments, desde a 2.2); vendas antigas só têm sales.payment_method
    const [pagamentos] = await pool.query(
      `SELECT forma, COUNT(DISTINCT sale_id) AS vendas, SUM(valor) AS valor FROM (
         SELECT sp.sale_id, sp.method AS forma, sp.amount AS valor
           FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id
          WHERE s.sold_at >= ? AND s.sold_at < ?
         UNION ALL
         SELECT s.id, COALESCE(NULLIF(s.payment_method, ''), 'Não informado'), SUM(si.quantity * si.unit_price)
           FROM sales s JOIN sale_items si ON si.sale_id = s.id
          WHERE s.sold_at >= ? AND s.sold_at < ? AND NOT EXISTS (SELECT 1 FROM sale_payments sp WHERE sp.sale_id = s.id)
          GROUP BY s.id, s.payment_method
       ) f GROUP BY forma ORDER BY valor DESC`, [...p, ...p]);
    const [clientes] = await pool.query(
      `SELECT TRIM(s.customer) AS cliente, COUNT(DISTINCT s.id) AS compras, SUM(si.quantity * si.unit_price) AS valor
         FROM sales s JOIN sale_items si ON si.sale_id = s.id
        WHERE s.sold_at >= ? AND s.sold_at < ? AND TRIM(COALESCE(s.customer, '')) <> ''
        GROUP BY cliente ORDER BY valor DESC, compras DESC LIMIT 10`, p);
    const [despesas] = await pool.query(
      `SELECT spent_at AS data, description AS descricao, amount AS valor
         FROM expenses WHERE type = 'despesa' AND spent_at >= ? AND spent_at < ? ORDER BY spent_at, id`, p);
    const [compras] = await pool.query(
      `SELECT pu.purchased_at AS data, m.name AS item, pi.quantity AS quantidade, pi.unit AS unidade, pi.total_price AS valor
         FROM purchases pu JOIN purchase_items pi ON pi.purchase_id = pu.id JOIN raw_materials m ON m.id = pi.material_id
        WHERE pu.purchased_at >= ? AND pu.purchased_at < ? ORDER BY pu.purchased_at, pi.id`, p);
    // estoque é foto de agora, não do fim do mês
    const [embalagens] = await pool.query(
      'SELECT name, stock FROM packaging WHERE active = 1 AND stock <= ? ORDER BY stock, name', [LOW_PACKAGING]);

    const isoDate = d => (d instanceof Date
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      : String(d).slice(0, 10));

    res.json({
      mes: ym,
      periodo: { inicio: range.start, fim_exclusivo: range.end },
      gerado_em: new Date().toISOString(),
      resumo,
      mes_anterior: { mes: prevRange.ym, ...anterior },
      variacao_pct: {
        receita: pct(resumo.receita, anterior.receita),
        lucro: pct(resumo.lucro, anterior.lucro),
        vendas: pct(resumo.vendas, anterior.vendas),
        ticket_medio: pct(resumo.ticket_medio, anterior.ticket_medio),
        despesas: pct(resumo.despesas, anterior.despesas)
      },
      produtos: produtos.map(r => ({ nome: cleanName(r.name), quantidade: n(r.qtd), receita: round2(n(r.receita)) })),
      produtos_sem_venda: semVenda.map(r => r.name),
      formas_pagamento: pagamentos.map(r => ({ forma: r.forma, vendas: n(r.vendas), valor: round2(n(r.valor)) })),
      clientes: clientes.map(r => ({ nome: r.cliente, compras: n(r.compras), valor: round2(n(r.valor)) })),
      despesas: despesas.map(r => ({ data: isoDate(r.data), descricao: r.descricao, valor: round2(n(r.valor)) })),
      compras_materia_prima: compras.map(r => ({
        data: isoDate(r.data), item: cleanName(r.item), quantidade: n(r.quantidade), unidade: r.unidade, valor: round2(n(r.valor))
      })),
      embalagens_estoque_baixo: { limite: LOW_PACKAGING, itens: embalagens.map(r => ({ nome: r.name, estoque: n(r.stock) })) }
    });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Não foi possível gerar o relatório.' }); }
});

module.exports = router;
