const router = require('express').Router();
const pool = require('../db');
const { auth } = require('../middleware/auth');
router.use(auth);

// nomes e unidades já usados, para sugerir ao registrar uma compra
router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT m.name, (SELECT pi.unit FROM purchase_items pi WHERE pi.material_id = m.id ORDER BY pi.id DESC LIMIT 1) AS unit
       FROM raw_materials m WHERE m.active = 1 ORDER BY m.name`);
  res.json(rows.map(r => ({ name: r.name, unit: r.unit || 'un' })));
});

module.exports = router;
