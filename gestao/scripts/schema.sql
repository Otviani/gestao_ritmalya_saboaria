CREATE DATABASE IF NOT EXISTS ritmalya_gestao CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ritmalya_gestao;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','usuario') NOT NULL DEFAULT 'usuario',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(30),
  notes TEXT
);

-- Matérias-primas: stock na própria unidade; avg_cost = custo médio por unidade
CREATE TABLE IF NOT EXISTS raw_materials (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  unit ENUM('g','kg','ml','l','un') NOT NULL DEFAULT 'g',
  stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  min_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  avg_cost DECIMAL(12,4) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS purchases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id INT NULL,
  purchased_at DATE NOT NULL,
  notes TEXT,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  purchase_id INT NOT NULL,
  material_id INT NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  total_price DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
  FOREIGN KEY (material_id) REFERENCES raw_materials(id)
);

CREATE TABLE IF NOT EXISTS products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(140) NOT NULL UNIQUE,
  sale_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1
);

-- Receita: quanto de cada matéria-prima vai em 1 unidade do produto
CREATE TABLE IF NOT EXISTS product_recipes (
  product_id INT NOT NULL,
  material_id INT NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  PRIMARY KEY (product_id, material_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (material_id) REFERENCES raw_materials(id)
);

CREATE TABLE IF NOT EXISTS productions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  quantity INT NOT NULL,
  total_cost DECIMAL(10,2) NOT NULL,
  produced_at DATE NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sold_at DATE NOT NULL,
  customer VARCHAR(120),
  payment_method VARCHAR(40),
  notes TEXT
);

-- unit_cost guarda o custo do produto no dia da venda (para o lucro não mudar depois)
CREATE TABLE IF NOT EXISTS sale_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- Investimentos (equipamentos, moldes...) e despesas (embalagem, taxas, etc.)
CREATE TABLE IF NOT EXISTS expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('investimento','despesa') NOT NULL,
  description VARCHAR(160) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  spent_at DATE NOT NULL
);

-- Quanto de cada insumo foi gasto em cada produção (permite desfazer/editar com exatidão)
CREATE TABLE IF NOT EXISTS production_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  production_id INT NOT NULL,
  material_id INT NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  FOREIGN KEY (production_id) REFERENCES productions(id) ON DELETE CASCADE,
  FOREIGN KEY (material_id) REFERENCES raw_materials(id)
);
