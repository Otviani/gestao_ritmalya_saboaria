async function hasColumn(db, table, col) {
  const [r] = await db.query('SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [table, col]);
  return r.length > 0;
}

async function isNullable(db, table, col) {
  const [r] = await db.query('SELECT is_nullable AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [table, col]);
  return r.length > 0 && r[0].n === 'YES';
}

async function migrate(db) {
  if (!(await hasColumn(db, 'products', 'cost'))) {
    await db.query('ALTER TABLE products ADD COLUMN cost DECIMAL(10,2) NOT NULL DEFAULT 0');
    await db.query(`UPDATE products p SET cost = ROUND(COALESCE((SELECT SUM(r.quantity * m.avg_cost)
      FROM product_recipes r JOIN raw_materials m ON m.id = r.material_id WHERE r.product_id = p.id), 0), 2)`);
  }
  if (!(await hasColumn(db, 'purchase_items', 'unit'))) {
    await db.query("ALTER TABLE purchase_items ADD COLUMN unit VARCHAR(10) NOT NULL DEFAULT 'un'");
    await db.query('UPDATE purchase_items pi JOIN raw_materials m ON m.id = pi.material_id SET pi.unit = m.unit');
  }
  if (!(await isNullable(db, 'products', 'cost'))) await db.query('ALTER TABLE products MODIFY COLUMN cost DECIMAL(10,2) NULL DEFAULT NULL');
  if (!(await isNullable(db, 'sale_items', 'unit_cost'))) await db.query('ALTER TABLE sale_items MODIFY COLUMN unit_cost DECIMAL(10,2) NULL DEFAULT NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS packaging (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(140) NOT NULL UNIQUE,
    stock INT NOT NULL DEFAULT 0,
    cost DECIMAL(10,4) NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS sale_packaging (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sale_id INT NOT NULL,
    packaging_id INT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
    FOREIGN KEY (packaging_id) REFERENCES packaging(id)
  )`);
  // 2.2: uma venda pode ser paga com mais de uma forma (ex.: parte em dinheiro, parte no Pix)
  await db.query(`CREATE TABLE IF NOT EXISTS sale_payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sale_id INT NOT NULL,
    method VARCHAR(20) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
  )`);
}

module.exports = { migrate };
