require('dotenv').config();
const express = require('express');
const path = require('path');
const app = express();

app.use(express.json());
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use(express.static(path.join(__dirname, 'public')));

// a tela confere esta versão para avisar quando o servidor está desatualizado
const { version } = require('./package.json');
app.get('/api/version', (req, res) => res.json({ version }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/materials', require('./routes/materials'));
app.use('/api/purchases', require('./routes/purchases'));
app.use('/api/products', require('./routes/products'));
app.use('/api/productions', require('./routes/productions'));
app.use('/api/sales', require('./routes/sales'));

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Erro inesperado no servidor.' }); });
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Gestão Ritmálya em http://localhost:${PORT}`));
