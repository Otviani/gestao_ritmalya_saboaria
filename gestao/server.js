require('dotenv').config();
const express = require('express');
const path = require('path');
const pool = require('./db');
const { migrate } = require('./scripts/migrate');

const app = express();
app.use(express.json());

app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use(express.static(path.join(__dirname, 'public')));

// a tela confere esta versão para avisar quando o servidor está desatualizado
const { version } = require('./package.json');
app.get('/api/version', (req, res) => res.json({ version }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/products', require('./routes/products'));
app.use('/api/materials', require('./routes/materials'));
app.use('/api/purchases', require('./routes/purchases'));
app.use('/api/packaging', require('./routes/packaging'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/sales', require('./routes/sales'));
app.use('/api/reports', require('./routes/reports')); // relatório mensal para automações (chave REPORTS_API_KEY)

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Erro inesperado no servidor.' }); });

const PORT = process.env.PORT || 3000;
(async () => {
  try { await migrate(pool); } // prepara o banco sozinho ao atualizar de versão
  catch (e) {
    console.error('Não consegui preparar o banco:', e.message, '\nConfira o .env (usuário, senha e nome do banco) e rode: npm run db:init');
    process.exit(1);
  }
  app.listen(PORT, '0.0.0.0', () => console.log(`Gestão Ritmálya em http://localhost:${PORT}`));
})();
