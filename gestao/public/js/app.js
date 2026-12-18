const FRONT_VERSION = '2.2.0'; // mantenha igual à versão do package.json
if (!session.token) location.href = '/login.html';
$('#who').textContent = session.user?.name || '';
$('#ver').textContent = 'versão ' + FRONT_VERSION;
$('#logout').onclick = () => { session.clear(); location.href = '/login.html'; };

const num = (n, d = 3) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const parse = v => parseFloat(String(v).replace(',', '.')); // aceita vírgula
const fmtDate = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '';
const today = () => new Date().toLocaleDateString('en-CA'); // AAAA-MM-DD no horário local
const kpi = (label, value, neg, note) => `<div class="kpi ${neg ? 'neg' : ''}"><small>${label}</small><strong>${value}</strong>${note ? `<em>${note}</em>` : ''}</div>`;
// aviso do lucro: produtos sem custo informado entram com custo zero, então o lucro fica maior que o real
const semCusto = n => n > 0 ? `Inclui ${n} venda${n > 1 ? 's' : ''} sem custo informado: lucro maior que o real.` : '';

function say(text, ok = true) {
  const m = $('#msg'); m.className = 'msg ' + (ok ? 'ok' : 'err'); m.textContent = text;
  m.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (ok) setTimeout(() => { if (m.textContent === text) m.textContent = ''; }, 4500);
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { say(e.message, false); if (/sessão|Entre/.test(e.message)) location.href = '/login.html'; } };

// ---- menu lateral: fixo, abre expandido; recolhe no computador, vira gaveta no celular (não guarda a escolha)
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

// ---- telas: Início, Estoque e Vendas
const loaders = {}; // cada tela registra aqui como carregar seus dados
function showPanel(name, opts = {}) {
  document.querySelectorAll('.nav[data-panel]').forEach(x => {
    const on = x.dataset.panel === name;
    x.classList.toggle('on', on);
    if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  });
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === name));
  $('#msg').textContent = '';
  if (mobile()) setDrawer(false);
  window.scrollTo({ top: 0 });
  loaders[name]?.(opts);
}
document.querySelectorAll('.nav[data-panel]').forEach(b => b.onclick = () => showPanel(b.dataset.panel));
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => showPanel(b.dataset.go, { tab: b.dataset.tab }));

// ---- Início
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
loaders.home = guard(async () => {
  const d = await api('/dashboard');
  $('#today').textContent = cap(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  $('#homeKpis').innerHTML =
    kpi('Receita do mês', brl(d.receita_mes)) +
    kpi(d.lucro_mes < 0 ? 'Prejuízo do mês' : 'Lucro do mês', brl(d.lucro_mes), d.lucro_mes < 0, semCusto(d.vendas_sem_custo)) +
    kpi('Despesas (embalagens)', brl(d.despesas_mes)) +
    kpi('Matéria-prima comprada no mês', brl(d.compras_mes));
  const max = Math.max(...d.meses.map(m => m.value), 1);
  $('#chart').innerHTML = d.meses.map((m, i) => `
    <div class="col"><span>${brl(m.value)}</span>
      <div class="bar-v" style="height:${Math.max(4, Math.round(m.value / max * 110))}px;background:${i === d.meses.length - 1 ? 'var(--hibiscus)' : 'var(--green)'}"></div>
      <span>${MESES[Number(m.ym.slice(5)) - 1]}</span></div>`).join('');
  $('#alerts').innerHTML = d.alertas.length
    ? `<div class="list-rows">${d.alertas.map(a => `<div class="row-line"><span><strong>${esc(a.name)}</strong> <span class="muted-sm">· ${a.kind}</span></span><span class="chip" style="margin:0">${num(a.qty)} un</span></div>`).join('')}</div>`
    : '<p class="hint">Tudo em ordem: nenhuma embalagem está acabando.</p>';
  $('#top').innerHTML = d.mais_vendidos.length
    ? `<div class="list-rows">${d.mais_vendidos.map(t => `<div><div class="row-line" style="border:0;padding:0"><strong>${esc(t.name)}</strong><span class="muted-sm">${t.qty} un</span></div><div class="hbar" style="width:${Math.round(t.qty / d.mais_vendidos[0].qty * 100)}%"></div></div>`).join('')}</div>`
    : '<p class="hint">Ainda não há vendas neste mês.</p>';
  $('#lastSales').innerHTML = d.ultimas.length
    ? `<div class="list-rows">${d.ultimas.map(s => `<div class="row-line"><span>${fmtDate(s.sold_at).slice(0, 5)} · ${esc(s.items)}</span><strong>${brl(s.value)}</strong></div>`).join('')}</div>`
    : '<p class="hint">Nenhuma venda registrada ainda.</p>';
});

// ---- confere se o servidor é da mesma versão da tela (evita NaN, 404 e telas vazias por arquivos desatualizados)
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
