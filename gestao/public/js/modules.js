// Matérias-primas, compras, produtos, produção e vendas — cada tabela com Editar e Excluir.
// Usa say/guard/num/fmtDate/today/loadSummary de app.js
let materials = [], products = [];

const actions = id => `<td class="actions"><div class="act"><button class="mini" data-act="edit" data-id="${id}">Editar</button><button class="mini danger" data-act="del" data-id="${id}">Excluir</button></div></td>`;
// um único "ouvinte" por tabela: lê data-act (edit/del) e data-id do botão clicado
const onTable = (sel, handlers) => { $(sel).onclick = guard(async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return; await handlers[b.dataset.act](+b.dataset.id);
}); };
const askDelete = what => confirm(`Excluir ${what}? Essa ação não pode ser desfeita.`);
const focusForm = f => f.scrollIntoView({ behavior: 'smooth', block: 'start' });

async function refreshData() { [materials, products] = await Promise.all([api('/materials'), api('/products')]); }

/* ================= matérias-primas ================= */
const mf = $('#materialForm');
let editingMaterial = null, materialStockAtOpen = null; // estoque como estava ao abrir a edição
function resetMaterial() {
  editingMaterial = null; materialStockAtOpen = null; mf.reset(); $('#stockField').hidden = true;
  $('#materialSave').textContent = 'Cadastrar'; $('#materialCancel').hidden = true;
}
$('#materialCancel').onclick = resetMaterial;

mf.onsubmit = guard(async e => {
  e.preventDefault();
  // só envia o estoque se ela mudou o número; senão um formulário aberto há tempo desfaria vendas/produções feitas nesse meio tempo
  const stockChanged = !editingMaterial || mf.elements.stock.value !== materialStockAtOpen;
  const body = { name: mf.elements.name.value, unit: mf.elements.unit.value, min_stock: mf.elements.min_stock.value, stock: stockChanged ? mf.elements.stock.value : '' };
  await api('/materials' + (editingMaterial ? '/' + editingMaterial : ''), { method: editingMaterial ? 'PUT' : 'POST', body });
  say(editingMaterial ? 'Matéria-prima atualizada.' : 'Matéria-prima cadastrada.');
  resetMaterial(); loadMaterials(); loadSummary();
});

onTable('#materialRows', {
  edit: id => {
    const m = materials.find(x => x.id === id); resetMaterial(); editingMaterial = id;
    mf.elements.name.value = m.name; mf.elements.unit.value = m.unit; mf.elements.min_stock.value = m.min_stock; mf.elements.stock.value = m.stock; materialStockAtOpen = mf.elements.stock.value;
    $('#stockField').hidden = false; $('#materialSave').textContent = 'Salvar alterações'; $('#materialCancel').hidden = false; focusForm(mf);
  },
  del: async id => {
    const m = materials.find(x => x.id === id);
    if (!askDelete(`"${m.name}"`)) return;
    const r = await api('/materials/' + id, { method: 'DELETE' });
    say(r.deactivated ? 'Matéria-prima removida da lista. Como já tem compras ou produção, o histórico foi mantido. Você pode cadastrar o mesmo nome de novo.' : 'Matéria-prima excluída.');
    loadMaterials(); loadSummary();
  }
});

/* ================= compras ================= */
const pf = $('#purchaseForm');
let editingPurchase = null, purchases = [];
function resetPurchase() {
  editingPurchase = null; pf.reset(); pf.elements.material_id.disabled = false;
  $('#purchaseSave').textContent = 'Registrar compra'; $('#purchaseCancel').hidden = true;
}
$('#purchaseCancel').onclick = resetPurchase;

pf.onsubmit = guard(async e => {
  e.preventDefault();
  const body = { material_id: pf.elements.material_id.value, quantity: pf.elements.quantity.value,
    total_price: pf.elements.total_price.value, purchased_at: pf.elements.purchased_at.value || today() };
  await api('/purchases' + (editingPurchase ? '/' + editingPurchase : ''), { method: editingPurchase ? 'PUT' : 'POST', body });
  say(editingPurchase ? 'Compra atualizada e estoque refeito.' : 'Compra registrada e estoque atualizado.');
  resetPurchase(); loadMaterials(); loadSummary();
});

onTable('#purchaseRows', {
  edit: id => {
    const p = purchases.find(x => x.id === id); resetPurchase(); editingPurchase = id;
    pf.elements.material_id.value = p.material_id; pf.elements.material_id.disabled = true; // para trocar o insumo: exclua e registre de novo
    pf.elements.quantity.value = p.quantity; pf.elements.total_price.value = p.total_price; pf.elements.purchased_at.value = p.purchased_at.slice(0, 10);
    $('#purchaseSave').textContent = 'Salvar compra'; $('#purchaseCancel').hidden = false; focusForm(pf);
  },
  del: async id => {
    const p = purchases.find(x => x.id === id);
    if (!askDelete(`a compra de ${num(p.quantity)} ${p.unit} de "${p.material}"`)) return;
    await api('/purchases/' + id, { method: 'DELETE' });
    say('Compra excluída e estoque refeito.'); loadMaterials(); loadSummary();
  }
});

const loadMaterials = guard(async () => {
  [materials, purchases] = await Promise.all([api('/materials'), api('/purchases')]);
  const keep = pf.elements.material_id.value;
  pf.elements.material_id.innerHTML = materials.map(m => `<option value="${m.id}">${esc(m.name)} (${m.unit})</option>`).join('');
  if (keep) pf.elements.material_id.value = keep;
  $('#materialRows').innerHTML = materials.length ? materials.map(m => `
    <tr><td><strong>${esc(m.name)}</strong></td><td>${num(m.stock)} ${m.unit}</td><td class="hide-sm">${num(m.min_stock)} ${m.unit}</td>
    <td>${brl(m.avg_cost)} / ${m.unit}</td><td class="hide-sm">${brl(m.stock * m.avg_cost)}</td>${actions(m.id)}</tr>`).join('')
    : '<tr><td colspan="6">Nenhuma matéria-prima ainda. Cadastre a primeira acima.</td></tr>';
  $('#purchaseRows').innerHTML = purchases.length ? purchases.map(p => `
    <tr><td>${fmtDate(p.purchased_at)}</td><td>${esc(p.material)}</td><td>${num(p.quantity)} ${p.unit}</td><td>${brl(p.total_price)}</td>${actions(p.id)}</tr>`).join('')
    : '<tr><td colspan="5">Nenhuma compra registrada ainda.</td></tr>';
});

/* ================= produtos e receita ================= */
const recipeBox = $('#recipeRows');
let editingProduct = null, productStockAtOpen = null; // estoque como estava ao abrir a edição

function readRecipe() { return [...recipeBox.children].map(r => ({ material_id: r.querySelector('select').value, quantity: r.querySelector('input').value })); }
function costPreview() {
  const c = readRecipe().reduce((s, r) => { const m = materials.find(x => x.id == r.material_id); return s + (m ? m.avg_cost * (+r.quantity || 0) : 0); }, 0);
  $('#costPreview').textContent = brl(c);
}
function addRecipeRow(materialId = '', qty = '') {
  if (!materials.length) { say('Cadastre as matérias-primas antes de montar uma receita.', false); return; }
  const d = document.createElement('div');
  d.className = 'recipe-row';
  d.innerHTML = `<select>${materials.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
    <input type="number" step="0.001" min="0.001" required placeholder="Quantidade"><span class="unit"></span>
    <button type="button" class="mini danger" aria-label="Remover insumo">×</button>`;
  const sel = d.querySelector('select'), inp = d.querySelector('input');
  if (materialId) sel.value = materialId;
  inp.value = qty;
  const sync = () => { d.querySelector('.unit').textContent = materials.find(m => m.id == sel.value)?.unit || ''; costPreview(); };
  sel.onchange = sync; inp.oninput = costPreview;
  d.querySelector('button').onclick = () => { d.remove(); costPreview(); };
  recipeBox.append(d); sync();
}
$('#addRecipeRow').onclick = () => addRecipeRow();

const prf = $('#productForm');
function resetProduct() {
  editingProduct = null; productStockAtOpen = null; prf.reset(); recipeBox.innerHTML = ''; costPreview();
  $('#saveProduct').textContent = 'Salvar produto'; $('#cancelProduct').hidden = true;
}
$('#cancelProduct').onclick = resetProduct;

onTable('#productRows', {
  edit: id => {
    const p = products.find(x => x.id === id); resetProduct(); editingProduct = id;
    prf.elements.name.value = p.name; prf.elements.sale_price.value = p.sale_price; prf.elements.stock.value = p.stock; productStockAtOpen = prf.elements.stock.value;
    p.recipe.forEach(r => addRecipeRow(r.material_id, r.quantity));
    $('#saveProduct').textContent = 'Salvar alterações'; $('#cancelProduct').hidden = false; focusForm(prf);
  },
  del: async id => {
    const p = products.find(x => x.id === id);
    if (!askDelete(`o produto "${p.name}"`)) return;
    const r = await api('/products/' + id, { method: 'DELETE' });
    say(r.deactivated ? 'Produto removido da lista. Como já tem produção ou vendas, o histórico foi mantido. Você pode cadastrar o mesmo nome de novo.' : 'Produto excluído.');
    loadProducts(); loadSummary();
  }
});

const loadProducts = guard(async () => {
  await refreshData();
  $('#productRows').innerHTML = products.length ? products.map(p => {
    const margem = p.sale_price > 0 ? ((p.sale_price - p.cost) / p.sale_price * 100) : 0;
    return `<tr><td><strong>${esc(p.name)}</strong></td><td class="hide-sm">${brl(p.cost)}</td><td>${brl(p.sale_price)}</td>
      <td class="hide-sm" style="color:${margem < 0 ? 'var(--hibiscus-deep)' : 'inherit'}">${num(margem, 0)}%</td><td>${p.stock}</td>${actions(p.id)}</tr>`;
  }).join('') : '<tr><td colspan="6">Nenhum produto ainda. Cadastre o primeiro acima, com a receita.</td></tr>';
});

prf.onsubmit = guard(async e => {
  e.preventDefault();
  await api('/products' + (editingProduct ? '/' + editingProduct : ''), { method: editingProduct ? 'PUT' : 'POST',
    body: { name: prf.elements.name.value, sale_price: prf.elements.sale_price.value,
      stock: editingProduct && prf.elements.stock.value === productStockAtOpen ? '' : prf.elements.stock.value, // sem mudança = não mexe no estoque
      recipe: readRecipe() } });
  say(editingProduct ? 'Produto atualizado.' : 'Produto cadastrado.');
  resetProduct(); loadProducts();
});

/* ================= produção ================= */
const prodf = $('#productionForm');
let editingProduction = null, productions = [];
function resetProduction() {
  editingProduction = null; prodf.reset(); prodf.elements.product_id.disabled = false;
  $('#productionSave').textContent = 'Registrar produção'; $('#productionCancel').hidden = true;
}
$('#productionCancel').onclick = resetProduction;

onTable('#productionRows', {
  edit: id => {
    const r = productions.find(x => x.id === id); resetProduction(); editingProduction = id;
    prodf.elements.product_id.value = r.product_id; prodf.elements.product_id.disabled = true; // para trocar o produto: exclua e registre de novo
    prodf.elements.quantity.value = r.quantity; prodf.elements.produced_at.value = r.produced_at.slice(0, 10);
    $('#productionSave').textContent = 'Salvar produção'; $('#productionCancel').hidden = false; focusForm(prodf);
  },
  del: async id => {
    const r = productions.find(x => x.id === id);
    if (!askDelete(`a produção de ${r.quantity}× "${r.product}"`)) return;
    await api('/productions/' + id, { method: 'DELETE' });
    say('Produção excluída: insumos devolvidos ao estoque.'); loadProduction(); loadSummary();
  }
});

const loadProduction = guard(async () => {
  await refreshData();
  const keep = prodf.elements.product_id.value;
  prodf.elements.product_id.innerHTML = products.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  if (keep) prodf.elements.product_id.value = keep;
  productions = await api('/productions');
  $('#productionRows').innerHTML = productions.length ? productions.map(r =>
    `<tr><td>${fmtDate(r.produced_at)}</td><td>${esc(r.product)}</td><td>${r.quantity}</td><td class="hide-sm">${brl(r.total_cost)}</td>${actions(r.id)}</tr>`).join('')
    : '<tr><td colspan="5">Nenhuma produção registrada ainda.</td></tr>';
});

prodf.onsubmit = guard(async e => {
  e.preventDefault();
  const body = { product_id: prodf.elements.product_id.value, quantity: prodf.elements.quantity.value, produced_at: prodf.elements.produced_at.value || today() };
  const r = await api('/productions' + (editingProduction ? '/' + editingProduction : ''), { method: editingProduction ? 'PUT' : 'POST', body });
  say(`${editingProduction ? 'Produção atualizada' : 'Produção registrada'}. Custo total: ${brl(r.total_cost)}.`);
  resetProduction(); loadProduction(); loadSummary();
});

/* ================= vendas ================= */
const sf = $('#saleForm'), saleBox = $('#saleRows');
let editingSale = null, sales = [];

function saleTotal() {
  const t = [...saleBox.children].reduce((s, r) => s + (+r.querySelector('.q').value || 0) * (+r.querySelector('.p').value || 0), 0);
  $('#saleTotal').textContent = brl(t);
}
function addSaleRow(productId = '', qty = 1, price = '') {
  if (!products.length) { say('Cadastre um produto antes de registrar vendas.', false); return; }
  const d = document.createElement('div');
  d.className = 'sale-row';
  d.innerHTML = `<select>${products.map(p => `<option value="${p.id}">${esc(p.name)} (${p.stock} em estoque)</option>`).join('')}</select>
    <label class="cell"><small>Qtd.</small><input class="q" type="number" min="1" step="1" value="${qty}" aria-label="Quantidade"></label>
    <label class="cell"><small>Valor unitário (R$)</small><input class="p" type="number" min="0" step="0.01" aria-label="Valor unitário"></label>
    <button type="button" class="mini danger" aria-label="Remover item">×</button>`;
  const sel = d.querySelector('select'), priceInput = d.querySelector('.p');
  if (productId) sel.value = productId;
  const sync = () => { priceInput.value = products.find(p => p.id == sel.value)?.sale_price ?? ''; saleTotal(); };
  sel.onchange = sync; d.querySelector('.q').oninput = saleTotal; priceInput.oninput = saleTotal;
  d.querySelector('button').onclick = () => { d.remove(); saleTotal(); };
  saleBox.append(d); sync();
  if (price !== '') { priceInput.value = price; saleTotal(); } // preço gravado na venda (ao editar)
}
$('#addSaleRow').onclick = () => addSaleRow();

function resetSale() {
  editingSale = null; sf.reset(); saleBox.innerHTML = ''; saleTotal();
  $('#saleSave').textContent = 'Registrar venda'; $('#saleCancel').hidden = true;
}
$('#saleCancel').onclick = () => { resetSale(); addSaleRow(); };

onTable('#saleList', {
  edit: id => {
    const s = sales.find(x => x.id === id); resetSale(); editingSale = id;
    sf.elements.sold_at.value = s.sold_at.slice(0, 10); sf.elements.customer.value = s.customer || '';
    if (s.payment_method) sf.elements.payment_method.value = s.payment_method;
    s.items.forEach(i => addSaleRow(i.product_id, i.quantity, i.unit_price));
    $('#saleSave').textContent = 'Salvar venda'; $('#saleCancel').hidden = false; focusForm(sf);
  },
  del: async id => {
    const s = sales.find(x => x.id === id);
    if (!askDelete(`a venda de ${fmtDate(s.sold_at)} (${brl(s.total)})`)) return;
    await api('/sales/' + id, { method: 'DELETE' });
    say('Venda excluída: os sabonetes voltaram ao estoque.'); loadSales(); loadSummary();
  }
});

const loadSales = guard(async () => {
  await refreshData();
  sales = await api('/sales');
  $('#saleList').innerHTML = sales.length ? sales.map(s => `<tr><td>${fmtDate(s.sold_at)}</td>
    <td>${esc(s.customer || '—')}</td><td>${s.items.map(i => `${i.quantity}× ${esc(i.name)}`).join(', ')}</td>
    <td class="hide-sm">${esc(s.payment_method || '—')}</td><td>${brl(s.total)}</td>${actions(s.id)}</tr>`).join('')
    : '<tr><td colspan="6">Nenhuma venda registrada ainda.</td></tr>';
  const prontos = products.filter(p => p.stock > 0).length;
  const hint = $('#saleHint');
  hint.className = 'msg err';
  hint.textContent = !products.length ? 'Você ainda não cadastrou nenhum produto. Cadastre na aba Produtos (com a receita) e registre a produção antes de vender.'
    : !prontos ? 'Nenhum sabonete pronto em estoque. Registre a produção na aba Produção antes de vender.' : '';
  if (!saleBox.children.length) addSaleRow();
});

sf.onsubmit = guard(async e => {
  e.preventDefault();
  const body = {
    sold_at: sf.elements.sold_at.value || today(), customer: sf.elements.customer.value, payment_method: sf.elements.payment_method.value,
    items: [...saleBox.children].map(r => ({ product_id: r.querySelector('select').value, quantity: r.querySelector('.q').value, unit_price: r.querySelector('.p').value }))
  };
  await api('/sales' + (editingSale ? '/' + editingSale : ''), { method: editingSale ? 'PUT' : 'POST', body });
  say(editingSale ? 'Venda atualizada e estoque refeito.' : 'Venda registrada e estoque atualizado.');
  resetSale(); loadSales(); loadSummary();
});

/* recarrega os dados ao abrir cada aba */
const loaders = { materials: loadMaterials, products: loadProducts, production: loadProduction, sales: loadSales };
document.querySelectorAll('.nav[data-panel]').forEach(b => b.addEventListener('click', () => loaders[b.dataset.panel]?.()));
