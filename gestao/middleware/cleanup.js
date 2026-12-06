// Itens com histórico não podem ser apagados (o histórico apontaria para o nada), então são "escondidos".
// Aqui ficam as duas regras que mantêm isso organizado.

// 1) Esconder libera o nome: "Base" vira "Base (excluído #3)", e "Base" pode ser cadastrada de novo.
const HIDE_MATERIAL = "UPDATE raw_materials SET active = 0, name = CONCAT(LEFT(name, 90), ' (excluído #', id, ')') WHERE id = ?";
const HIDE_PRODUCT = "UPDATE products SET active = 0, name = CONCAT(LEFT(name, 110), ' (excluído #', id, ')') WHERE id = ?";

// 2) Quando o último registro do histórico some, o item escondido é apagado de verdade.
//    `db` pode ser o pool ou uma conexão.
async function purgeHidden(db) {
  await db.query(`DELETE FROM products WHERE active = 0
    AND id NOT IN (SELECT product_id FROM sale_items)
    AND id NOT IN (SELECT product_id FROM productions)`);
  await db.query(`DELETE FROM raw_materials WHERE active = 0
    AND id NOT IN (SELECT material_id FROM purchase_items)
    AND id NOT IN (SELECT material_id FROM production_items)
    AND id NOT IN (SELECT material_id FROM product_recipes)`);
}

// Para bancos antigos: dá nome livre aos escondidos que ainda têm o nome original
async function renameHidden(db) {
  await db.query("UPDATE raw_materials SET name = CONCAT(LEFT(name, 90), ' (excluído #', id, ')') WHERE active = 0 AND name NOT LIKE '% (excluído #%)'");
  await db.query("UPDATE products SET name = CONCAT(LEFT(name, 110), ' (excluído #', id, ')') WHERE active = 0 AND name NOT LIKE '% (excluído #%)'");
}

// Nunca deve atrapalhar a resposta ao usuário
const safePurge = async db => { try { await purgeHidden(db); } catch (e) { console.error('limpeza de itens escondidos falhou:', e.message); } };

module.exports = { HIDE_MATERIAL, HIDE_PRODUCT, purgeHidden, renameHidden, safePurge };
