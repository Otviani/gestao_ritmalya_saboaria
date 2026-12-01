// Utilidades compartilhadas por todas as páginas
const session = {
  get token() { return localStorage.getItem('gestao_token'); },
  get user() { try { return JSON.parse(localStorage.getItem('gestao_user')); } catch { return null; } },
  save(token, user) { localStorage.setItem('gestao_token', token); localStorage.setItem('gestao_user', JSON.stringify(user)); },
  clear() { localStorage.removeItem('gestao_token'); localStorage.removeItem('gestao_user'); }
};

async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = 'Bearer ' + session.token;
  let payload;
  if (form) payload = form;
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch('/api' + path, { method, headers, body: payload });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && session.token) session.clear();
    throw new Error(data.error || 'Algo deu errado. Tente novamente.');
  }
  return data;
}

const brl = n => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
