const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { auth } = require('../middleware/auth');

router.post('/login', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [(req.body.email || '').trim().toLowerCase()]);
    const u = rows[0];
    if (!u || !(await bcrypt.compare(req.body.password || '', u.password_hash)))
      return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    const token = jwt.sign({ id: u.id, role: u.role, name: u.name }, process.env.JWT_SECRET, { expiresIn: '12h' });
    res.json({ token, user: { id: u.id, name: u.name, email: u.email, role: u.role } });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Não foi possível entrar.' }); }
});

router.get('/me', auth, (req, res) => res.json(req.user));
module.exports = router;
