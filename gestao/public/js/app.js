if (!session.token) location.href = '/login.html';
$('#who').textContent = session.user?.name || '';
$('#logout').onclick = () => { session.clear(); location.href = '/login.html'; };

const num = (n, d = 3) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const fmtDate = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '';
const today = () => new Date().toLocaleDateString('en-CA'); // AAAA-MM-DD no horário local

function say(text, ok = true) {
  const m = $('#msg'); m.className = 'msg ' + (ok ? 'ok' : 'err'); m.textContent = text;
  m.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (ok) setTimeout(() => { if (m.textContent === text) m.textContent = ''; }, 3500);
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { say(e.message, false); if (/sessão|Entre/.test(e.message)) location.href = '/login.html'; } };

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === b.dataset.panel));
  b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
});

const loadSummary = guard(async () => {
  const d = await api('/dashboard');
  const kpi = (label, value, neg) => `<div class="kpi ${neg ? 'neg' : ''}"><small>${label}</small><strong>${value}</strong></div>`;
  $('#kpis').innerHTML =
    kpi('Total investido', brl(d.investimento_total)) +
    kpi('Vendas no mês', d.vendas_mes) +
    kpi('Receita no mês', brl(d.receita_mes)) +
    kpi(d.lucro_mes < 0 ? 'Prejuízo no mês' : 'Lucro no mês', brl(d.lucro_mes), d.lucro_mes < 0) +
    kpi('Matéria-prima em estoque', brl(d.valor_estoque_materias)) +
    kpi('Sabonetes prontos em estoque', num(d.produtos_em_estoque, 0));
  $('#lowStock').innerHTML = d.estoque_baixo.length
    ? `<div class="warn"><strong>Estoque baixo:</strong> ${d.estoque_baixo.map(m => `${esc(m.name)} (${num(m.stock)} ${m.unit})`).join(', ')}</div>` : '';
});

loadSummary();
