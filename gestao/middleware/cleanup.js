// Itens com histórico não podem ser apagados (o histórico apontaria para o nada), então são "escondidos".
// Aqui ficam as regras que mantêm isso organizado.

// 1) Esconder libera o nome: "Base" vira "Base (excluído #3)", e "Base" pode ser cadastrada de novo.
const HIDE_PRODUCT = "UPDATE products SET active = 0, name = CONCAT(LEFT(name, 110), ' (excluído #', id, ')') WHERE id = ?";
const HIDE_PACKAGING = "UPDATE packaging SET active = 0, name = CONCAT(LEFT(name, 110), ' (excluído #', id, ')') WHERE id = ?";

// 2) Quando o último registro do histórico some, o item escondido é apagado de verdade.
//    Itens de matéria-prima (nomes usados nas compras) sem nenhuma compra deixam de existir.
//    `db` pode ser o pool ou uma conexão.
async function purgeHidden(db) {
  await db.query(`DELETE FROM products WHERE active = 0
    AND id NOT IN (SELECT product_id FROM sale_items)
    AND id NOT IN (SELECT product_id FROM productions)`);
  await db.query(`DELETE FROM packaging WHERE active = 0 AND id NOT IN (SELECT packaging_id FROM sale_packaging)`);
  await db.query(`DELETE FROM raw_materials
    WHERE id NOT IN (SELECT material_id FROM purchase_items)
    AND id NOT IN (SELECT material_id FROM production_items)
    AND id NOT IN (SELECT material_id FROM product_recipes)`);
}

// Para bancos antigos: dá nome livre aos escondidos que ainda têm o nome original
async function renameHidden(db) {
  await db.query("UPDATE products SET name = CONCAT(LEFT(name, 110), ' (excluído #', id, ')') WHERE active = 0 AND name NOT LIKE '% (excluído #%)'");
  await db.query("UPDATE packaging SET name = CONCAT(LEFT(name, 110), ' (excluído #', id, ')') WHERE active = 0 AND name NOT LIKE '% (excluído #%)'");
  await db.query("UPDATE raw_materials SET name = CONCAT(LEFT(name, 90), ' (excluído #', id, ')') WHERE active = 0 AND name NOT LIKE '% (excluído #%)'");
}

// Nunca deve atrapalhar a resposta ao usuário
const safePurge = async db => { try { await purgeHidden(db); } catch (e) { console.error('limpeza de itens escondidos falhou:', e.message); } };

module.exports = { HIDE_PRODUCT, HIDE_PACKAGING, purgeHidden, renameHidden, safePurge };
