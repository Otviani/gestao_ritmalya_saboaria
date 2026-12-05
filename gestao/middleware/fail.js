// Erro "esperado" (com mensagem para a usuária) lançado dentro de transações
class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Executa fn(conn) dentro de uma transação; Fail vira resposta de erro e desfaz tudo
async function transaction(pool, res, fn, fallbackMsg) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback();
    if (e instanceof Fail) res.status(e.status).json({ error: e.message });
    else { console.error(e); res.status(500).json({ error: fallbackMsg }); }
  } finally { conn.release(); }
}

module.exports = { Fail, transaction };
