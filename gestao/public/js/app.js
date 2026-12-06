const FRONT_VERSION = '1.5.0'; // mantenha igual à versão do package.json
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

// ---- menu lateral: aberto ao entrar; recolhe no computador, vira gaveta no celular (não guarda a escolha)
const app = $('.app');
const mobile = () => matchMedia('(max-width: 860px)').matches;
function setDrawer(open) { app.classList.toggle('drawer-open', open); $('#openMenu').setAttribute('aria-expanded', open); }
$('#openMenu').onclick = () => setDrawer(true);
$('#scrim').onclick = () => setDrawer(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape') setDrawer(false); });
$('#toggleSide').onclick = () => {
  if (mobile()) return setDrawer(false);
  const min = app.classList.toggle('side-min');
  $('#toggleSide').setAttribute('aria-expanded', !min);
};

const navBtns = document.querySelectorAll('.nav[data-panel]');
navBtns.forEach(b => b.onclick = () => {
  navBtns.forEach(x => {
    const on = x === b;
    x.classList.toggle('on', on);
    if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  });
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === b.dataset.panel));
  $('#pageTitle').textContent = b.dataset.title;
  if (mobile()) setDrawer(false);
  window.scrollTo({ top: 0 });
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
    kpi('Sabonetes prontos em estoque', d.produtos_em_estoque == null ? '—' : num(d.produtos_em_estoque, 0));
  $('#lowStock').innerHTML = d.estoque_baixo.length
    ? `<div class="warn"><strong>Estoque baixo:</strong> ${d.estoque_baixo.map(m => `${esc(m.name)} (${num(m.stock)} ${m.unit})`).join(', ')}</div>` : '';
});

loadSummary();

$('#ver').textContent = 'versão ' + FRONT_VERSION;
(async () => {
  let msg = '';
  try {
    const r = await fetch('/api/version');
    const v = r.ok ? (await r.json()).version : null;
    if (v !== FRONT_VERSION) msg = v
      ? `O servidor está na versão ${v} e a tela na ${FRONT_VERSION}.`
      : 'O servidor que está rodando é mais antigo que a tela.';
  } catch { msg = 'Não foi possível falar com o servidor.'; }
  if (msg) $('#versionWarn').textContent = msg + ' Pare o servidor (Ctrl+C), confirme que copiou TODOS os arquivos do projeto (principalmente server.js e a pasta routes) e rode npm run dev de novo. Depois aperte Ctrl+F5.';
})();
