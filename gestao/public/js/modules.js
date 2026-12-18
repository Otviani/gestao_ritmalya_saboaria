// Estoque (produtos, matérias-primas, embalagens) e Vendas. Usa say/guard/num/parse/fmtDate/today/kpi/loaders/showPanel de app.js
const actions = id => `<td class="actions"><div class="act"><button class="mini" data-act="edit" data-id="${id}">Editar</button><button class="mini danger" data-act="del" data-id="${id}">Excluir</button></div></td>`;
const dateH = d => { const t = fmtDate(d); return { t, h: `${t.slice(0, 5)}<span class="yr">${t.slice(5)}</span>`, nw: 1 }; };
const cell = c => `<td${c.hs ? ' class="hide-sm"' : ''}${c.fw || c.nw ? ` style="${c.fw ? `font-weight:${c.fw};` : ''}${c.nw ? 'white-space:nowrap' : ''}"` : ''}>${c.h !== undefined ? c.h : esc(c.t)}${c.low ? '<span class="chip">Baixo</span>' : ''}</td>`;
const head = list => `<tr>${list.map(h => `<th${h.hs ? ' class="hide-sm"' : ''}>${h.t}</th>`).join('')}</tr>`;
// um único "ouvinte" por tabela: lê data-act (edit/del) e data-id do botão clicado
const onTable = (sel, handlers) => { $(sel).onclick = guard(async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return; await handlers[b.dataset.act](+b.dataset.id);
}); };
const askDelete = what => confirm(`Excluir ${what}? Essa ação não pode ser desfeita.`);

// ---- pesquisa: ignora maiúsculas e acentos; cada palavra digitada precisa aparecer na linha
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const matches = (text, q) => { const t = norm(text); return norm(q).split(/\s+/).filter(Boolean).every(w => t.includes(w)); };
// mostra só as linhas (tr[data-row]) que batem com a pesquisa; limit: sem pesquisa, quantas linhas mostrar
function filterRows(tbody, q, limit = Infinity) {
  tbody.querySelector('tr.nores')?.remove();
  q = q.trim();
  const rows = [...tbody.querySelectorAll('tr[data-row]')];
  let found = 0;
  rows.forEach(tr => { const ok = !q || matches(tr.textContent, q); tr.hidden = !ok || (!q && found >= limit); if (ok) found++; });
  if (q && rows.length && !found) {
    tbody.insertAdjacentHTML('beforeend', `<tr class="nores"><td colspan="${tbody.closest('table').tHead.rows[0].cells.length}">Nenhum resultado para “${esc(q)}”.</td></tr>`);
  }
}

let products = [], packs = [], purchases = [], dash = null;

/* ======================== ESTOQUE ======================== */
const TAB = {
  sab: { search: 'Pesquisar produtos', title: 'Cadastro de produto', hint: 'Só o nome e o preço são obrigatórios. O custo é opcional e ela faz por encomenda, então não há quantidade em estoque.', nameLabel: 'Nome', ph: 'Ex.: Kit de natal',
         aLabel: 'Custo (R$, opcional)', bLabel: 'Preço de venda (R$)', showB: true, showWhen: false, showQty: false, add: 'Adicionar' },
  mat: { search: 'Pesquisar compras (item ou data)', title: 'Registrar compra', hint: 'Cada linha é uma compra: data, item, quantidade e valor pago.', nameLabel: 'Item', ph: 'Ex.: Base glicerinada',
         aLabel: 'Unidade (g, ml, kg)', bLabel: 'Valor pago (R$)', showB: true, showWhen: true, showQty: true, add: 'Registrar compra' },
  emb: { search: 'Pesquisar embalagens', title: 'Cadastro rápido', hint: 'Cada compra de embalagem ou adesivo entra como despesa do mês, e o estoque baixa quando ela escolhe a embalagem numa venda. Se o nome já existir, a compra é somada ao estoque.',
         nameLabel: 'Nome', ph: 'Ex.: Sacolinha kraft G', aLabel: 'Custo por unidade (R$)', bLabel: '', showB: false, showWhen: false, showQty: true, add: 'Adicionar' }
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
  $('#lA').textContent = t.aLabel; E('a').placeholder = stockTab === 'mat' ? 'kg' : stockTab === 'sab' ? 'opcional' : '0,00';
  E('a').setAttribute('list', stockTab === 'mat' ? 'units' : ''); E('name').setAttribute('list', stockTab === 'mat' ? 'itemNames' : '');
  $('#lB').textContent = t.bLabel; $('#fB').hidden = !t.showB; $('#fWhen').hidden = !t.showWhen; $('#fQty').hidden = !t.showQty;
  $('#stockSave').textContent = editing ? 'Salvar alterações' : t.add; $('#stockCancel').hidden = !editing;
}
function setTab(tab) {
  stockTab = tab;
  document.querySelectorAll('.stab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#stockSearch').value = ''; $('#stockSearch').placeholder = TAB[tab].search; $('#stockSearch').setAttribute('aria-label', TAB[tab].search);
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
    kpi('Produtos cadastrados', String(products.length)) +
    kpi('Matérias-primas compradas no mês', brl(dash.compras_mes)) +
    kpi('Embalagens com estoque baixo', String(low), low > 0);
  let heads, rows;
  if (stockTab === 'sab') {
    heads = [{ t: 'Produto' }, { t: 'Custo (opcional)', hs: 1 }, { t: 'Preço' }, { t: 'Margem', hs: 1 }, { t: 'Ações' }];
    rows = products.map(x => ({ id: x.id, cells: [{ t: x.name, fw: 700 }, { t: x.cost == null ? '—' : brl(x.cost), hs: 1 }, { t: brl(x.sale_price) },
      { t: x.cost == null || !(x.sale_price > 0) ? '—' : num((x.sale_price - x.cost) / x.sale_price * 100, 0) + '%', hs: 1 }] }));
  } else if (stockTab === 'mat') {
    heads = [{ t: 'Data' }, { t: 'Item' }, { t: 'Quantidade' }, { t: 'Valor pago' }, { t: 'Ações' }];
    rows = purchases.map(x => ({ id: x.id, cells: [dateH(x.purchased_at), { t: x.name, fw: 700 }, { t: num(x.quantity) + ' ' + x.unit }, { t: brl(x.total_price) }] }));
  } else {
    heads = [{ t: 'Item' }, { t: 'Em estoque' }, { t: 'Custo por unidade', hs: 1 }, { t: 'Valor em estoque', hs: 1 }, { t: 'Ações' }];
    rows = packs.map(x => ({ id: x.id, cells: [{ t: x.name, fw: 700 }, { t: num(x.stock) + ' un', low: x.stock <= dash.limites.emb }, { t: brl(x.cost) + '/un', hs: 1 }, { t: brl(x.stock * x.cost), hs: 1 }] }));
  }
  $('#stockHead').innerHTML = head(heads);
  $('#stockRows').innerHTML = rows.length
    ? rows.map(r => `<tr data-row>${r.cells.map(cell).join('')}${actions(r.id)}</tr>`).join('')
    : `<tr><td colspan="${heads.length}">Nada cadastrado nesta aba ainda. Use o formulário acima.</td></tr>`;
  filterRows($('#stockRows'), $('#stockSearch').value);
});
$('#stockSearch').oninput = () => filterRows($('#stockRows'), $('#stockSearch').value);

onTable('#stockRows', {
  edit: id => {
    resetStockForm(); editing = id;
    if (stockTab === 'sab') { const x = products.find(p => p.id === id); E('name').value = x.name; E('a').value = x.cost == null ? '' : x.cost; E('b').value = x.sale_price; }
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
  if (stockTab === 'sab') { body = { name, sale_price: parse(E('b').value), cost: E('a').value.trim() === '' ? '' : parse(E('a').value) }; text = `"${name}" ${editing ? 'atualizado' : 'adicionado'}.`; }
  else if (stockTab === 'mat') { body = { name, unit: E('a').value.trim() || 'un', quantity: parse(E('qty').value), total_price: parse(E('b').value), purchased_at: E('when').value || today() }; text = editing ? 'Compra atualizada.' : 'Compra registrada.'; }
  else { body = editing ? { name, cost: parse(E('a').value), quantity: qSend } : { name, quantity: parse(E('qty').value), cost: parse(E('a').value) }; }
  const r = await api(url, { method, body });
  if (stockTab === 'emb') text = editing ? `"${name}" atualizada.` : r.merged ? `Compra somada ao estoque de "${name}". Despesa de ${brl(r.expense)} registrada.` : `"${name}" adicionada. Despesa de ${brl(r.expense)} registrada.`;
  say(text); resetStockForm(); loadStock();
});

loaders.stock = async (o = {}) => { if (o.tab) setTab(o.tab); else resetStockForm(); await loadStock(); };

/* ======================== VENDAS ======================== */
// Uma venda pode ter vários produtos (cart). Cliente e forma de pagamento são opcionais.
// pays: formas de pagamento escolhidas; com mais de uma, cada uma tem seu valor (amount, texto digitado)
const PAYS = ['Pix', 'Dinheiro', 'Cartão', 'Outro'];
const FOLD = 10; // acima disso, a lista de vendas pode ser recolhida
let cart = [], pays = [], packSel = new Set(), editingSale = null, sales = [], expenses = [], editingExp = null, salesOpen = false;
const pickQ = $('#pickSearch');
const dateEl = $('#saleDate'), custEl = $('#saleCustomer');
const priceStr = v => String(v).replace('.', ',');
const cartTotal = () => cart.reduce((t, c) => t + c.quantity * (parse(c.price) || 0), 0);

const pickList = () => products.filter(x => matches(x.name, pickQ.value));
function paintPicks() {
  const list = pickList(), q = pickQ.value.trim();
  $('#picks').innerHTML = list.map(x => `<button class="pick sm${cart.some(c => c.product_id === x.id) ? ' on' : ''}" data-id="${x.id}"><strong>${esc(x.name)}</strong><br><span class="muted-sm">${brl(x.sale_price)}</span></button>`).join('')
    || (products.length ? `<p class="hint">Nenhum produto com “${esc(q)}”.</p>` : '<p class="hint">Cadastre os produtos na aba Estoque para vender.</p>');
}
// ---- formas de pagamento: com mais de uma, pede o valor de cada (a que ficar em branco recebe o que falta)
const r2 = v => Math.round(v * 100) / 100;
const payAmount = p => String(p.amount).trim() === '' ? null : parse(p.amount);
function paintPay() {
  $('#payPicks').innerHTML = PAYS.map(p => `<button class="pick sm${pays.some(x => x.method === p) ? ' on' : ''}" data-p="${p}">${p}</button>`).join('');
  const box = $('#paySplit'); box.hidden = pays.length < 2;
  box.innerHTML = pays.length < 2 ? '' : pays.map((p, i) => `<div class="prow"><label for="pay${i}">Valor em ${p.method} (R$)</label><input id="pay${i}" data-i="${i}" inputmode="decimal" placeholder="0,00" value="${esc(p.amount)}"></div>`).join('')
    + '<div class="left" id="payLeft" aria-live="polite"></div>';
  payLeft();
}
function payLeft() {
  const el = $('#payLeft'); if (!el) return;
  const total = cartTotal(), blanks = pays.filter(p => payAmount(p) === null);
  const rest = r2(total - pays.reduce((t, p) => t + (payAmount(p) || 0), 0));
  let text, cls = '';
  if (blanks.length === 1) { text = rest > 0 ? `${brl(rest)} vai em ${blanks[0].method} (o que falta).` : 'Os outros valores já cobrem o total da venda.'; cls = rest > 0 ? 'good' : 'bad'; }
  else if (blanks.length) text = `Informe quanto foi pago em cada forma. Total da venda: ${brl(total)}.`;
  else if (rest === 0) { text = 'Os valores batem com o total da venda.'; cls = 'good'; }
  else { text = rest > 0 ? `Faltam ${brl(rest)} para o total da venda.` : `Passou ${brl(-rest)} do total da venda.`; cls = 'bad'; }
  el.textContent = text; el.className = 'left ' + cls;
  pays.forEach((p, i) => { const inp = $('#pay' + i); if (inp) inp.placeholder = blanks.length === 1 && blanks[0] === p && rest > 0 ? priceStr(rest.toFixed(2)) : '0,00'; });
}
function paintSale() {
  paintPicks();
  $('#saleCart').innerHTML = cart.length ? cart.map((c, i) => `<div class="scart-row">
      <div class="nm"><strong>${esc(c.name)}</strong></div>
      <div class="ctl"><button class="step" data-a="dec" data-i="${i}" aria-label="Diminuir">−</button><strong class="q">${c.quantity}</strong><button class="step" data-a="inc" data-i="${i}" aria-label="Aumentar">+</button></div>
      <label class="muted-sm">Valor unitário (R$)<br><input class="pr" data-i="${i}" inputmode="decimal" value="${esc(c.price)}"></label>
      <div class="ctl"><button class="mini danger" data-a="rm" data-i="${i}">Remover</button></div></div>`).join('')
    : '<div class="scart-empty">Nenhum item ainda.</div>';
  paintPay();
  $('#packPicks').innerHTML = packs.map(x => `<button class="pick sm${packSel.has(x.id) ? ' on' : ''}" data-id="${x.id}">${esc(x.name)}<br><span class="muted-sm">${num(x.stock)} em estoque</span></button>`).join('')
    || '<p class="hint">Nenhuma embalagem cadastrada.</p>';
  $('#saleTotal').textContent = brl(cartTotal());
  $('#saleTitle').textContent = editingSale ? 'Editar venda' : 'Nova venda';
  $('#saleSave').textContent = editingSale ? 'Salvar venda' : 'Registrar venda'; $('#saleCancel').hidden = !editingSale;
  $('#saleHint').textContent = !products.length ? 'Você ainda não cadastrou nenhum produto. Cadastre na aba Estoque antes de vender.' : '';
}
function resetSale() {
  cart = []; pays = []; packSel = new Set(); editingSale = null; custEl.value = ''; dateEl.value = today(); pickQ.value = ''; paintSale();
}
function addToCart(p) {
  const c = cart.find(x => x.product_id === p.id);
  if (c) c.quantity++; else cart.push({ product_id: p.id, name: p.name, quantity: 1, price: priceStr(p.sale_price) });
  $('#msg').textContent = ''; paintSale();
}
$('#picks').onclick = e => { const b = e.target.closest('.pick'); if (b) addToCart(products.find(x => x.id === +b.dataset.id)); };
pickQ.oninput = paintPicks;
// Enter na pesquisa adiciona o primeiro produto encontrado e limpa a pesquisa
pickQ.onkeydown = e => {
  if (e.key !== 'Enter') return; e.preventDefault();
  const first = pickQ.value.trim() && pickList()[0]; if (!first) return;
  pickQ.value = ''; addToCart(first);
};
$('#saleCart').onclick = e => {
  const b = e.target.closest('button[data-a]'); if (!b) return; const i = +b.dataset.i;
  if (b.dataset.a === 'inc') cart[i].quantity++;
  else if (b.dataset.a === 'dec') cart[i].quantity = Math.max(1, cart[i].quantity - 1);
  else cart.splice(i, 1);
  paintSale();
};
$('#saleCart').oninput = e => { const el = e.target.closest('input.pr'); if (!el) return; cart[+el.dataset.i].price = el.value; $('#saleTotal').textContent = brl(cartTotal()); payLeft(); };
$('#payPicks').onclick = e => {
  const b = e.target.closest('.pick'); if (!b) return; const m = b.dataset.p;
  pays = pays.some(x => x.method === m) ? pays.filter(x => x.method !== m) : [...pays, { method: m, amount: '' }];
  if (pays.length < 2) pays.forEach(x => { x.amount = ''; }); // uma forma só recebe o total
  paintPay();
};
$('#paySplit').oninput = e => { const el = e.target.closest('input[data-i]'); if (!el) return; pays[+el.dataset.i].amount = el.value; payLeft(); };
$('#packPicks').onclick = e => { const b = e.target.closest('.pick'); if (!b) return; const id = +b.dataset.id; packSel.has(id) ? packSel.delete(id) : packSel.add(id); paintSale(); };
$('#saleCancel').onclick = resetSale;

$('#saleSave').onclick = guard(async () => {
  if (!cart.length) return say('Adicione pelo menos um produto à venda.', false);
  const payments = pays.map(p => ({ method: p.method, amount: pays.length > 1 ? payAmount(p) : '' }));
  if (payments.length > 1) {
    const blanks = payments.filter(p => p.amount === null);
    const rest = r2(cartTotal() - payments.reduce((t, p) => t + (p.amount || 0), 0));
    if (blanks.length > 1) return say('Informe quanto foi pago em cada forma de pagamento (pode deixar só uma em branco).', false);
    if (blanks.length === 1) { if (!(rest > 0)) return say('Os outros valores já cobrem o total: desmarque a forma de pagamento que ficou em branco ou ajuste os valores.', false); blanks[0].amount = rest; }
    else if (rest !== 0) return say(rest > 0 ? `Os valores das formas de pagamento estão faltando ${brl(rest)} para o total da venda.` : `Os valores das formas de pagamento passaram ${brl(-rest)} do total da venda.`, false);
  }
  const body = { sold_at: dateEl.value || today(), customer: custEl.value.trim(), payments, packaging: [...packSel],
    items: cart.map(c => ({ product_id: c.product_id, quantity: c.quantity, unit_price: String(c.price).trim() === '' ? '' : parse(c.price) })) };
  const n = cart.reduce((t, c) => t + c.quantity, 0), total = brl(cartTotal()), wasEditing = !!editingSale;
  await api('/sales' + (editingSale ? '/' + editingSale : ''), { method: editingSale ? 'PUT' : 'POST', body });
  resetSale(); await loadSales();
  say((wasEditing ? 'Venda atualizada: ' : 'Venda registrada: ') + `${n} item(ns), ${total}.`);
});

onTable('#saleRows', {
  edit: id => {
    const s = sales.find(x => x.id === id); resetSale();
    editingSale = id; cart = s.items.map(i => ({ product_id: i.product_id, name: i.name, quantity: i.quantity, price: priceStr(i.unit_price) }));
    const ps = (s.payments || []).filter(p => PAYS.includes(p.method));
    pays = ps.map(p => ({ method: p.method, amount: ps.length > 1 ? priceStr(p.amount) : '' }));
    custEl.value = s.customer || ''; dateEl.value = s.sold_at.slice(0, 10);
    packSel = new Set(s.packaging.map(k => k.packaging_id).filter(pid => packs.some(p => p.id === pid)));
    paintSale(); $('#sales').scrollIntoView({ behavior: 'smooth' });
  },
  del: async id => {
    const s = sales.find(x => x.id === id);
    if (!askDelete(`a venda de ${fmtDate(s.sold_at)} (${brl(s.total)})`)) return;
    await api('/sales/' + id, { method: 'DELETE' });
    if (editingSale === id) resetSale();
    say('Venda excluída: as embalagens voltaram ao estoque.'); loadSales();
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
    kpi('Despesas (embalagens e adesivos)', brl(dash.despesas_mes)) + kpi(prejuizo ? 'Prejuízo do mês' : 'Lucro do mês', brl(dash.lucro_mes), prejuizo, semCusto(dash.vendas_sem_custo));
  $('#saleRows').innerHTML = sales.length ? sales.map(s => {
    const itens = s.items.map(i => `${i.quantity}× ${esc(i.name)}`).join(' + ');
    const ps = s.payments || [], payTxt = ps.length > 1 ? ps.map(p => `${p.method} ${brl(p.amount)}`).join(' + ') : s.payment_method;
    const extra = [s.customer, payTxt].filter(Boolean).map(esc).join(' · ');
    return `<tr data-row>${[dateH(s.sold_at), { t: s.customer || '—', hs: 1 }, { h: itens + (extra ? `<small class="muted-sm show-sm">${extra}</small>` : '') }, { t: payTxt || '—', hs: 1 }, { t: brl(s.total) },
      { h: esc(brl(s.profit)) + (s.no_cost ? '<span class="chip">sem custo</span>' : ''), hs: 1 }].map(cell).join('')}${actions(s.id)}</tr>`;
  }).join('') : '<tr><td colspan="7">Nenhuma venda registrada ainda.</td></tr>';
  $('#expRows').innerHTML = expenses.length ? expenses.map(x => `<tr data-row>${[dateH(x.spent_at), { t: x.description }, { t: brl(x.amount) }].map(cell).join('')}${actions(x.id)}</tr>`).join('')
    : '<tr><td colspan="4">Nenhuma despesa neste mês.</td></tr>';
  paintSalesList(); filterRows($('#expRows'), $('#expSearch').value);
  if (!dateEl.value) dateEl.value = today();
  paintSale();
});
// Lista de vendas: com mais de FOLD (10) vendas, mostra só as 10 mais recentes até ela pedir "Ver todas".
// Pesquisando, mostra todas as que batem.
function paintSalesList() {
  const q = $('#saleSearch').value.trim(), many = sales.length > FOLD && !q;
  filterRows($('#saleRows'), q, salesOpen ? Infinity : FOLD);
  const [top, foot] = document.querySelectorAll('#salesCard [data-fold]');
  top.hidden = !many || !salesOpen; top.textContent = 'Recolher ▲';
  foot.hidden = !many; foot.textContent = salesOpen ? 'Recolher lista ▲' : `Ver todas as ${sales.length} vendas ▼`;
  foot.parentElement.hidden = !many;
  [top, foot].forEach(b => b.setAttribute('aria-expanded', salesOpen));
}
document.querySelectorAll('#salesCard [data-fold]').forEach(b => b.onclick = () => {
  salesOpen = !salesOpen; paintSalesList();
  if (!salesOpen && $('#salesCard').getBoundingClientRect().top < 0) $('#salesCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#saleSearch').oninput = paintSalesList;
$('#expSearch').oninput = () => filterRows($('#expRows'), $('#expSearch').value);
loaders.sales = async () => { resetSale(); await loadSales(); };

// ---- ao abrir o sistema
resetStockForm();
showPanel('home');
