const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { transaction } = require('../middleware/fail');
const { HIDE_PACKAGING, safePurge } = require('../middleware/cleanup');
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT id, name, stock, cost FROM packaging WHERE active = 1 ORDER BY name');
  res.json(rows.map(r => ({ ...r, cost: Number(r.cost) })));
});

// Cadastro rápido = registrar uma compra: cria o item (ou soma ao que já existe) e lança a despesa
router.post('/', async (req, res) => {
  const name = (req.body.name || '').trim(), q = Number(req.body.quantity), c = Number(req.body.cost);
  if (!name) return res.status(400).json({ error: 'Informe o nome da embalagem.' });
  if (!Number.isInteger(q) || q <= 0) return res.status(400).json({ error: 'A quantidade deve ser um número inteiro maior que zero.' });
  if (req.body.cost === '' || req.body.cost == null || !(c >= 0)) return res.status(400).json({ error: 'Informe o custo por unidade.' });
  const out = await transaction(pool, res, async conn => {
    const [[ex]] = await conn.query('SELECT id, stock, cost FROM packaging WHERE name = ? AND active = 1 FOR UPDATE', [name]);
    let id, merged = false;
    if (ex) {
      const stock = ex.stock + q, avg = (ex.stock * Number(ex.cost) + q * c) / stock;
      await conn.query('UPDATE packaging SET stock = ?, cost = ? WHERE id = ?', [stock, avg, ex.id]);
      id = ex.id; merged = true;
    } else {
      const [r] = await conn.query('INSERT INTO packaging (name, stock, cost) VALUES (?, ?, ?)', [name, q, c]);
      id = r.insertId;
    }
    const amount = Number((q * c).toFixed(2));
    await conn.query("INSERT INTO expenses (type, description, amount, spent_at) VALUES ('despesa', ?, ?, ?)", [`${name} (${q} un)`, amount, req.body.date || new Date()]);
    return { id, merged, expense: amount };
  }, 'Não foi possível registrar a compra.');
  if (out) res.status(201).json(out);
});

// Editar: nome, custo e (se informada) quantidade. Não mexe nas despesas já lançadas.
router.put('/:id', async (req, res) => {
  const name = (req.body.name || '').trim(), c = Number(req.body.cost);
  const qRaw = req.body.quantity, q = qRaw === '' || qRaw == null ? null : Number(qRaw);
  if (!name) return res.status(400).json({ error: 'Informe o nome da embalagem.' });
  if (req.body.cost === '' || req.body.cost == null || !(c >= 0)) return res.status(400).json({ error: 'Informe o custo por unidade.' });
  if (q !== null && !(Number.isInteger(q) && q >= 0)) return res.status(400).json({ error: 'A quantidade deve ser um número inteiro, zero ou maior.' });
  try {
    const [r] = await pool.query('UPDATE packaging SET name = ?, cost = ?, stock = COALESCE(?, stock) WHERE id = ? AND active = 1', [name, c, q, req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Embalagem não encontrada.' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Já existe outra embalagem com esse nome.' });
    console.error(e); res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    try { await pool.query('DELETE FROM packaging WHERE id = ?', [req.params.id]); await safePurge(pool); res.json({ ok: true }); }
    catch (e) {
      if (e.code !== 'ER_ROW_IS_REFERENCED_2') throw e;
      await pool.query(HIDE_PACKAGING, [req.params.id]); // já foi usada em vendas
      await safePurge(pool);
      res.json({ ok: true, deactivated: true });
    }
  } catch (e) { console.error(e); res.status(500).json({ error: 'Não foi possível excluir.' }); }
});

module.exports = router;
