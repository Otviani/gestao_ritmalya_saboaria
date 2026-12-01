if (!session.token) location.href = '/login.html';
$('#who').textContent = session.user?.name || '';
$('#logout').onclick = () => { session.clear(); location.href = '/login.html'; };

const num = (n, d = 3) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
function say(text, ok = true) {
  const m = $('#msg'); m.className = 'msg ' + (ok ? 'ok' : 'err'); m.textContent = text;
  if (ok) setTimeout(() => { if (m.textContent === text) m.textContent = ''; }, 3000);
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { say(e.message, false); if (/sessão|Entre/.test(e.message)) location.href = '/login.html'; } };

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === b.dataset.panel));
});

const loadSummary = guard(async () => {
  const d = await api('/dashboard');
  const kpi = (label, value, neg) => `<div class="kpi ${neg ? 'neg' : ''}"><small>${label}</small><strong>${value}</strong></div>`;
  $('#kpis').innerHTML =
    kpi('Total investido', brl(d.investimento_total)) +
    kpi('Vendas no mês', d.vendas_mes) +
    kpi('Receita no mês', brl(d.receita_mes)) +
    kpi(d.lucro_mes < 0 ? 'Prejuízo no mês' : 'Lucro no mês', brl(d.lucro_mes), d.lucro_mes < 0) +
    kpi('Matéria-prima em estoque', brl(d.valor_estoque_materias));
  $('#lowStock').innerHTML = d.estoque_baixo.length
    ? `<div class="warn"><strong>Estoque baixo:</strong> ${d.estoque_baixo.map(m => `${esc(m.name)} (${num(m.stock)} ${m.unit})`).join(', ')}</div>` : '';
});

const loadMaterials = guard(async () => {
  const list = await api('/materials');
  $('#purchaseForm').material_id.innerHTML = list.map(m => `<option value="${m.id}">${esc(m.name)} (${m.unit})</option>`).join('');
  $('#materialRows').innerHTML = list.length ? list.map(m => `
    <tr><td><strong>${esc(m.name)}</strong></td><td>${num(m.stock)} ${m.unit}</td><td>${num(m.min_stock)} ${m.unit}</td>
    <td>${brl(m.avg_cost)} / ${m.unit}</td><td>${brl(m.stock * m.avg_cost)}</td></tr>`).join('')
    : '<tr><td colspan="5">Nenhuma matéria-prima ainda. Cadastre a primeira acima.</td></tr>';
});

$('#materialForm').onsubmit = guard(async e => {
  e.preventDefault();
  await api('/materials', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
  e.target.reset(); say('Matéria-prima cadastrada.'); loadMaterials();
});

$('#purchaseForm').onsubmit = guard(async e => {
  e.preventDefault();
  await api('/purchases', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
  e.target.reset(); say('Compra registrada e estoque atualizado.'); loadMaterials(); loadSummary();
});

loadSummary(); loadMaterials();
