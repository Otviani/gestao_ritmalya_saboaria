// Cria banco, tabelas e a conta inicial. Uso: npm run db:init
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

(async () => {
  const db = process.env.DB_NAME || 'ritmalya_gestao';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', multipleStatements: true
  });
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8').replace(/ritmalya_gestao/g, db));
  await conn.query(`USE \`${db}\``);
  const email = process.env.ADMIN_EMAIL || 'admin@ritmalya.com';
  const [rows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
  if (!rows.length) {
    await conn.query("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
      [process.env.ADMIN_NAME || 'Administradora', email, await bcrypt.hash(process.env.ADMIN_PASSWORD || 'trocar123', 10)]);
    console.log('Conta criada:', email);
  }
  console.log('Banco pronto.');
  await conn.end();
})().catch(e => { console.error(e); process.exit(1); });
