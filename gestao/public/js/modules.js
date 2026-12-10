// Estoque (sabonetes, matérias-primas, embalagens) e Vendas. Usa say/guard/num/parse/fmtDate/today/kpi/loaders/showPanel de app.js
const actions = (id, canEdit = true) => `<td class="actions"><div class="act">${canEdit ? `<button class="mini" data-act="edit" data-id="${id}">Editar</button>` : '<span class="muted-sm" title="Venda com vários itens: exclua e registre de novo">vários itens</span>'}<button class="mini danger" data-act="del" data-id="${id}">Excluir</button></div></td>`;
const dateH = d => { const t = fmtDate(d); return { t, h: `${t.slice(0, 5)}<span class="yr">${t.slice(5)}</span>`, nw: 1 }; };
const cell = c => `<td${c.hs ? ' class="hide-sm"' : ''}${c.fw || c.nw ? ` style="${c.fw ? `font-weight:${c.fw};` : ''}${c.nw ? 'white-space:nowrap' : ''}"` : ''}>${c.h !== undefined ? c.h : esc(c.t)}${c.low ? '<span class="chip">Baixo</span>' : ''}</td>`;
const head = list => `<tr>${list.map(h => `<th${h.hs ? ' class="hide-sm"' : ''}>${h.t}</th>`).join('')}</tr>`;
// um único "ouvinte" por tabela: lê data-act (edit/del) e data-id do botão clicado
const onTable = (sel, handlers) => { $(sel).onclick = guard(async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return; await handlers[b.dataset.act](+b.dataset.id);
}); };
const askDelete = what => confirm(`Excluir ${what}? Essa ação não pode ser desfeita.`);

let products = [], packs = [], purchases = [], dash = null;

/* ======================== ESTOQUE ======================== */
const TAB = {
  sab: { title: 'Cadastro rápido', hint: 'Só quatro campos. O custo você informa direto, sem receita.', nameLabel: 'Nome', ph: 'Ex.: Sabonete de lavanda',
         aLabel: 'Custo (R$)', bLabel: 'Preço de venda (R$)', showB: true, showWhen: false, add: 'Adicionar' },
  mat: { title: 'Registrar compra', hint: 'Cada linha é uma compra: data, item, quantidade e valor pago.', nameLabel: 'Item', ph: 'Ex.: Base glicerinada',
         aLabel: 'Unidade (g, ml, kg)', bLabel: 'Valor pago (R$)', showB: true, showWhen: true, add: 'Registrar compra' },
  emb: { title: 'Cadastro rápido', hint: 'Cada compra de embalagem ou adesivo entra como despesa do mês, e o estoque baixa quando ela escolhe a embalagem numa venda. Se o nome já existir, a compra é somada ao estoque.',
         nameLabel: 'Nome', ph: 'Ex.: Sacolinha kraft G', aLabel: 'Custo por unidade (R$)', bLabel: '', showB: false, showWhen: false, add: 'Adicionar' }
};
const sf = $('#stockForm'), E = n => sf.elements[n];
let stockTab = 'sab', editing = null, qtyAtOpen = null; // qtyAtOpen: quantidade como estava ao abrir a edição

function resetStockForm() {
  editing = null; qtyAtOpen = null; sf.reset();
  if (stockTab === 'mat') E('when').value = today();
  paintStockForm();
}
function paintStockForm() {
  const t = TAB[stockTab];
  sf.dataset.tab = stockTab;
  $('#formTitle').textContent = editing ? 'Editar item' : t.title;
  $('#formHint').textContent = t.hint;
  $('#lName').textContent = t.nameLabel; E('name').placeholder = t.ph;
  $('#lA').textContent = t.aLabel; E('a').placeholder = stockTab === 'mat' ? 'kg' : '0,00';
  E('a').setAttribute('list', stockTab === 'mat' ? 'units' : ''); E('name').setAttribute('list', stockTab === 'mat' ? 'itemNames' : '');
  $('#lB').textContent = t.bLabel; $('#fB').hidden = !t.showB; $('#fWhen').hidden = !t.showWhen;
  $('#stockSave').textContent = editing ? 'Salvar alterações' : t.add; $('#stockCancel').hidden = !editing;
}
function setTab(tab) {
  stockTab = tab;
  document.querySelectorAll('.stab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  resetStockForm();
}
document.querySelectorAll('.stab').forEach(b => b.onclick = () => { setTab(b.dataset.tab); loadStock(); });
$('#stockCancel').onclick = resetStockForm;
// ao escolher um item já comprado, sugere a unidade que ele usa
E('name').addEventListener('input', () => {
  if (stockTab !== 'mat' || editing || E('a').value.trim()) return;
  const m = (window.__mats || []).find(x => x.name.toLowerCase() === E('name').value.trim().toLowerCase());
  if (m) E('a').value = m.unit;
});

const loadStock = guard(async () => {
  [products, packs, purchases, dash] = await Promise.all([api('/products'), api('/packaging'), api('/purchases'), api('/dashboard')]);
  window.__mats = await api('/materials');
  $('#itemNames').innerHTML = window.__mats.map(m => `<option value="${esc(m.name)}">`).join('');
  const low = dash.alertas.length;
  $('#stockKpis').innerHTML =
    kpi('Sabonetes prontos (a custo)', brl(dash.valor_sabonetes)) +
    kpi('Matérias-primas compradas no mês', brl(dash.compras_mes)) +
    kpi('Com estoque baixo', String(low), low > 0);
  let heads, rows;
  if (stockTab === 'sab') {
    heads = [{ t: 'Item' }, { t: 'Em estoque' }, { t: 'Custo', hs: 1 }, { t: 'Preço' }, { t: 'Margem', hs: 1 }, { t: 'Ações' }];
    rows = products.map(x => ({ id: x.id, cells: [{ t: x.name, fw: 700 }, { t: num(x.stock), low: x.stock <= dash.limites.sab }, { t: brl(x.cost), hs: 1 }, { t: brl(x.sale_price) },
      { t: x.sale_price > 0 ? num((x.sale_price - x.cost) / x.sale_price * 100, 0) + '%' : '—', hs: 1 }] }));
  } else if (stockTab === 'mat') {
    heads = [{ t: 'Data' }, { t: 'Item' }, { t: 'Quantidade' }, { t: 'Valor pago' }, { t: 'Ações' }];
    rows = purchases.map(x => ({ id: x.id, cells: [dateH(x.purchased_at), { t: x.name, fw: 700 }, { t: num(x.quantity) + ' ' + x.unit }, { t: brl(x.total_price) }] }));
  } else {
    heads = [{ t: 'Item' }, { t: 'Em estoque' }, { t: 'Custo por unidade', hs: 1 }, { t: 'Valor em estoque', hs: 1 }, { t: 'Ações' }];
    rows = packs.map(x => ({ id: x.id, cells: [{ t: x.name, fw: 700 }, { t: num(x.stock) + ' un', low: x.stock <= dash.limites.emb }, { t: brl(x.cost) + '/un', hs: 1 }, { t: brl(x.stock * x.cost), hs: 1 }] }));
  }
  $('#stockHead').innerHTML = head(heads);
  $('#stockRows').innerHTML = rows.length
    ? rows.map(r => `<tr>${r.cells.map(cell).join('')}${actions(r.id)}</tr>`).join('')
    : `<tr><td colspan="${heads.length}">Nada cadastrado nesta aba ainda. Use o formulário acima.</td></tr>`;
});

onTable('#stockRows', {
  edit: id => {
    resetStockForm(); editing = id;
    if (stockTab === 'sab') { const x = products.find(p => p.id === id); E('name').value = x.name; E('qty').value = x.stock; E('a').value = x.cost; E('b').value = x.sale_price; }
    else if (stockTab === 'mat') { const x = purchases.find(p => p.id === id); E('when').value = x.purchased_at.slice(0, 10); E('name').value = x.name; E('qty').value = x.quantity; E('a').value = x.unit; E('b').value = x.total_price; }
    else { const x = packs.find(p => p.id === id); E('name').value = x.name; E('qty').value = x.stock; E('a').value = x.cost; }
    qtyAtOpen = E('qty').value; paintStockForm(); sf.scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
  del: async id => {
    const path = { sab: '/products/', mat: '/purchases/', emb: '/packaging/' }[stockTab];
    const label = stockTab === 'mat' ? 'esta compra' : `"${(stockTab === 'sab' ? products : packs).find(p => p.id === id).name}"`;
    if (!askDelete(label)) return;
    const r = await api(path + id, { method: 'DELETE' });
    say(r.deactivated ? 'Removido da lista. Como já foi usado em vendas, o histórico foi mantido. Você pode cadastrar o mesmo nome de novo.' : 'Excluído.');
    if (editing === id) resetStockForm();
    loadStock();
  }
});

sf.onsubmit = guard(async e => {
  e.preventDefault();
  const name = E('name').value.trim(), qtyChanged = !editing || E('qty').value !== qtyAtOpen; // só envia a quantidade se ela mudou
  const q = E('qty').value.trim() === '' ? (editing ? '' : 0) : parse(E('qty').value), qSend = qtyChanged ? q : '';
  const url = { sab: '/products', mat: '/purchases', emb: '/packaging' }[stockTab] + (editing ? '/' + editing : ''), method = editing ? 'PUT' : 'POST';
  let body, text;
  if (stockTab === 'sab') { body = { name, sale_price: parse(E('b').value), cost: parse(E('a').value), stock: qSend }; text = `"${name}" ${editing ? 'atualizado' : 'adicionado'}.`; }
  else if (stockTab === 'mat') { body = { name, unit: E('a').value.trim() || 'un', quantity: parse(E('qty').value), total_price: parse(E('b').value), purchased_at: E('when').value || today() }; text = editing ? 'Compra atualizada.' : 'Compra registrada.'; }
  else { body = editing ? { name, cost: parse(E('a').value), quantity: qSend } : { name, quantity: parse(E('qty').value), cost: parse(E('a').value) }; }
  const r = await api(url, { method, body });
  if (stockTab === 'emb') text = editing ? `"${name}" atualizada.` : r.merged ? `Compra somada ao estoque de "${name}". Despesa de ${brl(r.expense)} registrada.` : `"${name}" adicionada. Despesa de ${brl(r.expense)} registrada.`;
  say(text); resetStockForm(); loadStock();
});

loaders.stock = async (o = {}) => { if (o.tab) setTab(o.tab); else resetStockForm(); await loadStock(); };

/* ======================== VENDAS ======================== */
let sel = null, qty = 1, packSel = new Set(), editingSale = null, editOrig = null, sales = [], expenses = [], editingExp = null;
const priceEl = $('#unitPrice'), dateEl = $('#saleDate');

const maxQty = () => { const p = products.find(x => x.id === sel); return !p ? 99 : Math.max(1, p.stock + (editOrig && editOrig.product_id === p.id ? editOrig.quantity : 0)); };
function paintSale() {
  const p = products.find(x => x.id === sel);
  $('#picks').innerHTML = products.map(x => `<button class="pick${x.id === sel ? ' on' : ''}${x.stock ? '' : ' out'}" data-id="${x.id}"><strong>${esc(x.name)}</strong><br><span class="muted-sm">${brl(x.sale_price)} · ${x.stock ? num(x.stock) + ' em estoque' : 'sem estoque'}</span></button>`).join('')
    || '<p class="hint">Cadastre os sabonetes na aba Estoque para vender.</p>';
  $('#packPicks').innerHTML = packs.map(x => `<button class="pick sm${packSel.has(x.id) ? ' on' : ''}" data-id="${x.id}">${esc(x.name)}<br><span class="muted-sm">${num(x.stock)} em estoque</span></button>`).join('')
    || '<p class="hint">Nenhuma embalagem cadastrada.</p>';
  $('#qVal').textContent = qty;
  $('#saleTotal').textContent = brl(qty * (parse(priceEl.value) || 0));
  $('#saleTitle').textContent = editingSale ? 'Editar venda' : 'Nova venda';
  $('#saleSave').textContent = editingSale ? 'Salvar venda' : 'Registrar venda'; $('#saleCancel').hidden = !editingSale;
  const hint = $('#saleHint');
  hint.textContent = !products.length ? 'Você ainda não cadastrou nenhum sabonete. Cadastre na aba Estoque antes de vender.'
    : !products.some(x => x.stock > 0) && !editingSale ? 'Nenhum sabonete com estoque. Atualize o estoque na aba Estoque.' : '';
}
function resetSale() {
  sel = null; qty = 1; packSel = new Set(); editingSale = null; editOrig = null; priceEl.value = ''; dateEl.value = today(); paintSale();
}
$('#picks').onclick = e => {
  const b = e.target.closest('.pick'); if (!b) return;
  sel = +b.dataset.id; qty = 1; priceEl.value = products.find(x => x.id === sel).sale_price; $('#msg').textContent = ''; paintSale();
};
$('#packPicks').onclick = e => { const b = e.target.closest('.pick'); if (!b) return; const id = +b.dataset.id; packSel.has(id) ? packSel.delete(id) : packSel.add(id); paintSale(); };
$('#qDec').onclick = () => { qty = Math.max(1, qty - 1); paintSale(); };
$('#qInc').onclick = () => { qty = Math.min(maxQty(), qty + 1); paintSale(); };
priceEl.oninput = () => { $('#saleTotal').textContent = brl(qty * (parse(priceEl.value) || 0)); };
$('#saleCancel').onclick = resetSale;

$('#saleSave').onclick = guard(async () => {
  if (!sel) return say('Escolha o sabonete vendido.', false);
  const body = { sold_at: dateEl.value || today(), items: [{ product_id: sel, quantity: qty, unit_price: priceEl.value.trim() === '' ? '' : parse(priceEl.value) }], packaging: [...packSel] };
  const name = products.find(x => x.id === sel).name, wasEditing = !!editingSale;
  await api('/sales' + (editingSale ? '/' + editingSale : ''), { method: editingSale ? 'PUT' : 'POST', body });
  resetSale(); await loadSales();
  const left = products.find(x => x.name === name);
  say((wasEditing ? 'Venda atualizada.' : 'Venda registrada.') + (left ? ` Estoque de ${name}: ${num(left.stock)}.` : ''));
});

onTable('#saleRows', {
  edit: id => {
    const s = sales.find(x => x.id === id), it = s.items[0]; resetSale();
    editingSale = id; editOrig = { product_id: it.product_id, quantity: it.quantity };
    sel = it.product_id; qty = it.quantity; priceEl.value = it.unit_price; dateEl.value = s.sold_at.slice(0, 10);
    packSel = new Set(s.packaging.map(k => k.packaging_id).filter(pid => packs.some(p => p.id === pid)));
    paintSale(); $('#sales').scrollIntoView({ behavior: 'smooth' });
  },
  del: async id => {
    const s = sales.find(x => x.id === id);
    if (!askDelete(`a venda de ${fmtDate(s.sold_at)} (${brl(s.total)})`)) return;
    await api('/sales/' + id, { method: 'DELETE' });
    if (editingSale === id) resetSale();
    say('Venda excluída: sabonetes e embalagens voltaram ao estoque.'); loadSales();
  }
});

const ef = $('#expForm');
onTable('#expRows', {
  edit: id => { const x = expenses.find(e => e.id === id); editingExp = id; ef.elements.d.value = x.description; ef.elements.v.value = x.amount; ef.elements.t.value = x.spent_at.slice(0, 10); ef.hidden = false; ef.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  del: async id => {
    if (!askDelete('esta despesa')) return;
    await api('/expenses/' + id, { method: 'DELETE' }); say('Despesa excluída.'); loadSales();
  }
});
$('#expCancel').onclick = () => { ef.hidden = true; editingExp = null; };
ef.onsubmit = guard(async e => {
  e.preventDefault();
  await api('/expenses/' + editingExp, { method: 'PUT', body: { description: ef.elements.d.value, amount: parse(ef.elements.v.value), spent_at: ef.elements.t.value || null } });
  ef.hidden = true; editingExp = null; say('Despesa atualizada.'); loadSales();
});

const loadSales = guard(async () => {
  [products, packs, sales, expenses, dash] = await Promise.all([api('/products'), api('/packaging'), api('/sales'), api('/expenses'), api('/dashboard')]);
  $('#salesMonth').textContent = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
  const prejuizo = dash.lucro_mes < 0;
  $('#salesKpis').innerHTML = kpi('Receita do mês', brl(dash.receita_mes)) + kpi('Custo dos produtos vendidos', brl(dash.custo_mes)) +
    kpi('Despesas (embalagens e adesivos)', brl(dash.despesas_mes)) + kpi(prejuizo ? 'Prejuízo do mês' : 'Lucro do mês', brl(dash.lucro_mes), prejuizo);
  $('#saleRows').innerHTML = sales.length ? sales.map(s => {
    const n = s.items.reduce((t, i) => t + i.quantity, 0);
    return `<tr>${[dateH(s.sold_at), { t: s.items.map(i => `${i.quantity}× ${i.name}`).join(', ') }, { t: String(n) }, { t: brl(s.total) }, { t: brl(s.profit), hs: 1 }].map(cell).join('')}${actions(s.id, s.items.length === 1)}</tr>`;
  }).join('') : '<tr><td colspan="6">Nenhuma venda registrada ainda.</td></tr>';
  $('#expRows').innerHTML = expenses.length ? expenses.map(x => `<tr>${[dateH(x.spent_at), { t: x.description }, { t: brl(x.amount) }].map(cell).join('')}${actions(x.id)}</tr>`).join('')
    : '<tr><td colspan="4">Nenhuma despesa neste mês.</td></tr>';
  if (!dateEl.value) dateEl.value = today();
  paintSale();
});
loaders.sales = async () => { resetSale(); await loadSales(); };

// ---- ao abrir o sistema
resetStockForm();
showPanel('home');
