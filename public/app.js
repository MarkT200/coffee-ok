'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { new: 'Принят', brewing: 'Готовится', ready: 'Готов — заберите', done: 'Выдан', cancelled: 'Отменён' };
const RST = { pending: 'Ожидает', confirmed: 'Подтверждена', cancelled: 'Отменена' };
const ROLE = { user: 'Гость кофейни', barista: 'Бариста', admin: 'Администратор' };
const HERO_IMG = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=70';

const S = { user: null, menu: [], learn: [], sel: {}, mine: [], myRes: [], q: [], qRes: [], users: [], stats: null,
  authMode: 'login', placed: null, loaded: false };

async function api(url, method = 'GET', body) {
  const r = await fetch('/api' + url, { method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Ошибка запроса');
  return j;
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3200); }
const isStaff = () => S.user && ['barista', 'admin'].includes(S.user.role);
const isAdmin = () => S.user && S.user.role === 'admin';
const view = () => (location.hash.replace('#/', '') || 'menu');

function nav() {
  const t = [['menu', 'Меню'], ['learn', 'Знания'], ['orders', 'Заказ'], ['book', 'Столик'], ['me', S.user ? 'Я' : 'Вход']];
  if (isStaff()) t.push(['staff', 'Бариста']);
  if (isAdmin()) t.push(['admin', 'Админ']);
  $('#nav').innerHTML = t.map(([k, n]) => `<button data-a="go" data-v="${k}" class="${view() === k ? 'on' : ''}">${n}</button>`).join('');
}
const hero = () => `<div class="hero"><div class="kanji" aria-hidden="true">珈琲</div><h1>Coffee<i>.</i>Ok</h1><p>ПРОСТО · ЧИСТО · НЕ СПЕША</p></div>`;
const thumb = (i) => `<div class="th">${i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy">` : ''}</div>`;
const needLogin = (what) => `<div class="card"><p>Чтобы ${what}, войдите в аккаунт.</p><button class="fill" data-a="go" data-v="me">Войти или зарегистрироваться</button></div>`;
const items = (o) => esc(o.items.map((i) => `${i.name} × ${i.qty}`).join(', '));

function vMenu() {
  const cats = [...new Set(S.menu.map((i) => i.category))];
  const n = Object.values(S.sel).reduce((a, b) => a + b, 0);
  let h = hero() + `<div class="band"><img src="${HERO_IMG}" alt="" fetchpriority="high"></div>`;
  cats.forEach((c) => {
    h += `<h2>${esc(c)}</h2>`;
    S.menu.filter((i) => i.category === c).forEach((i) => {
      const q = S.sel[i.id] || 0, off = !i.available;
      h += `<div class="row ${off ? 'off' : ''}"><div class="l">${thumb(i)}<div><b>${esc(i.name)}</b><small>${esc(i.description)}</small></div></div>
      <div class="qty"><span class="price">${i.price} ₽</span>${off ? '<span class="note">нет</span>' :
        `${q ? `<button class="sq" data-a="dec" data-v="${i.id}" aria-label="Меньше">−</button><span>${q}</span>` : ''}<button class="sq" data-a="inc" data-v="${i.id}" aria-label="Добавить">＋</button>`}</div></div>`;
    });
  });
  h += `<p class="note" style="margin-top:26px">Оплата в приложении не нужна: выберите напитки, получите номер и заберите заказ на стойке.</p>`;
  if (n) h += `<div class="sticky"><span>Выбрано: ${n}</span><button data-a="place">Получить номер</button></div>`;
  return h;
}
function vLearn() {
  return `<h2 style="margin-top:8px">Кофейная энциклопедия</h2><p class="sub">Способы приготовления, зерно, кислотность и вкус.</p>` +
    S.learn.map((k) => `<details><summary>${esc(k.title)}</summary>${k.html}</details>`).join('') +
    `<p class="note" style="margin-top:20px">Основано на общих данных Specialty Coffee Association и отраслевых руководствах по завариванию и химии кофе.</p>`;
}
function vOrders() {
  let h = `<h2 style="margin-top:8px">Мои заказы</h2><p class="sub">Номер выдаётся сразу. Статус обновляется сам.</p>`;
  if (!S.user) return h + needLogin('сделать заказ');
  const p = S.placed && S.mine.find((o) => o.id === S.placed);
  if (p) h += `<div class="card" style="text-align:center"><div class="note">ВАШ НОМЕР</div><div class="num">${esc(p.number)}</div><span class="tag ${p.status}">${ST[p.status]}</span></div>`;
  if (!S.mine.length) h += `<p class="note">Заказов пока нет. Выберите напитки в меню.</p>`;
  S.mine.forEach((o) => {
    if (p && o.id === p.id) return;
    h += `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><span class="num" style="font-size:28px">${esc(o.number)}</span><span class="tag ${o.status}">${ST[o.status]}</span></div>
    <div class="note">${items(o)}</div>${o.status === 'new' ? `<p><button data-a="ocancel" data-v="${o.id}">Отменить</button></p>` : ''}</div>`;
  });
  return h;
}
function vBook() {
  let h = `<h2 style="margin-top:8px">Бронь столика</h2><p class="sub">Работаем ежедневно 08:00–21:00. Столик держим 90 минут.</p>`;
  if (!S.user) return h + needLogin('забронировать столик');
  const d = new Date().toLocaleDateString('sv-SE');
  h += `<div class="card"><label for="rd">Дата</label><input type="date" id="rd" min="${d}" value="${d}">
  <label for="rt">Время</label><input type="time" id="rt" value="12:00" min="08:00" max="20:30">
  <label for="rg">Гостей</label><select id="rg">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option>${n}</option>`).join('')}</select>
  <label for="rn">Пожелание</label><input id="rn" maxlength="200" placeholder="у окна, тихое место…"><button class="fill" data-a="book">Забронировать</button></div><h2>Мои брони</h2>`;
  if (!S.myRes.length) h += `<p class="note">Пока нет.</p>`;
  S.myRes.forEach((r) => {
    h += `<div class="row"><div><b>${esc(r.date)} · ${esc(r.time)}</b><small>${r.guests} гост. ${esc(r.note)}</small></div>
    <div><span class="tag ${r.status}">${RST[r.status]}</span> ${r.status !== 'cancelled' ? `<button class="sq" data-a="rcancel" data-v="${r.id}" aria-label="Отменить">×</button>` : ''}</div></div>`;
  });
  return h;
}
function vMe() {
  const th = `<p style="margin-top:24px"><button data-a="theme">Светлая / тёмная тема</button></p>`;
  if (!S.user) {
    const reg = S.authMode === 'register';
    return `<h2 style="margin-top:8px">${reg ? 'Регистрация' : 'Вход'}</h2><div class="tabs"><button data-a="mode" data-v="login" class="${reg ? '' : 'on'}">Вход</button><button data-a="mode" data-v="register" class="${reg ? 'on' : ''}">Регистрация</button></div>
    <div class="card">${reg ? `<label for="an">Имя</label><input id="an" autocomplete="name" maxlength="60">` : ''}<label for="ae">Email</label><input id="ae" type="email" autocomplete="email">
    <label for="ap">Пароль${reg ? ' (от 8 символов)' : ''}</label><input id="ap" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}">
    <button class="fill" data-a="auth">${reg ? 'Создать аккаунт' : 'Войти'}</button></div>` + th;
  }
  const u = S.user;
  return `<h2 style="margin-top:8px">Аккаунт</h2><div class="card"><label for="un">Имя</label><input id="un" value="${esc(u.name)}" maxlength="60">
  <label for="up">Телефон</label><input id="up" value="${esc(u.phone)}" inputmode="tel" maxlength="30"><p class="note">${esc(u.email)} · ${ROLE[u.role]}</p>
  <button class="fill" data-a="prof">Сохранить</button> <button data-a="logout">Выйти</button></div>` + th;
}
function vStaff() {
  let h = `<h2 style="margin-top:8px">Очередь заказов</h2><p class="sub">Активных: ${S.q.length}</p>`;
  if (!S.q.length) h += `<p class="note">Тихо. Самое время для чая.</p>`;
  S.q.forEach((o) => {
    const nx = { new: ['brewing', 'Начать'], brewing: ['ready', 'Готов'], ready: ['done', 'Выдан'] }[o.status];
    h += `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><span class="num" style="font-size:32px">${esc(o.number)}</span><span class="tag ${o.status}">${ST[o.status]}</span></div>
    <p>${items(o)}</p><div class="note">${esc(o.customer)}</div><p><button class="fill" data-a="ost" data-v="${o.id}" data-n="${nx[0]}">${nx[1]}</button> <button data-a="ost" data-v="${o.id}" data-n="cancelled">Отмена</button></p></div>`;
  });
  h += `<h2>Брони</h2>`;
  if (!S.qRes.length) h += `<p class="note">Ближайших броней нет.</p>`;
  S.qRes.forEach((r) => {
    h += `<div class="row"><div><b>${esc(r.date)} · ${esc(r.time)} · ${r.guests} чел.</b><small>${esc(r.customer)} ${esc(r.phone)} ${esc(r.note)}</small></div>
    <div><span class="tag ${r.status}">${RST[r.status]}</span> ${r.status === 'pending' ? `<button class="sq" data-a="rst" data-v="${r.id}" data-n="confirmed" aria-label="Подтвердить">✓</button>` : ''} <button class="sq" data-a="rst" data-v="${r.id}" data-n="cancelled" aria-label="Отменить">×</button></div></div>`;
  });
  return h;
}
function vAdmin() {
  const s = S.stats || { top: [] };
  let h = `<h2 style="margin-top:8px">Администратор</h2><div class="grid"><div><b>${s.ordersToday ?? '—'}</b>заказов сегодня</div><div><b>${s.orders7d ?? '—'}</b>за 7 дней</div><div><b>${s.clients ?? '—'}</b>клиентов</div><div><b>${s.pendingRes ?? '—'}</b>новых броней</div></div>`;
  if (s.top.length) h += `<p class="note">Топ за 30 дней: ${esc(s.top.map((t) => `${t.name} (${t.qty})`).join(' · '))}</p>`;
  h += `<h2>Позиции меню</h2>`;
  S.menu.forEach((i) => {
    h += `<div class="row ${i.available ? '' : 'off'}"><div class="l">${thumb(i)}<div><b>${esc(i.name)}</b><small>${i.price} ₽ · ${esc(i.category)}</small></div></div>
    <div class="qty"><button data-a="mtg" data-v="${i.id}">${i.available ? 'Скрыть' : 'Вернуть'}</button><button class="sq" data-a="mdel" data-v="${i.id}" aria-label="Удалить">×</button></div></div>`;
  });
  h += `<div class="card"><label>Новая позиция</label><input id="mn" placeholder="Название"><input id="md" placeholder="Описание вкуса"><input id="mc" placeholder="Категория (V60, Классика…)">
  <input id="mp" type="number" inputmode="numeric" placeholder="Цена, ₽"><input id="mi" placeholder="Ссылка на фото (Unsplash)"><button class="fill" data-a="madd">Добавить</button></div><h2>Клиенты и роли</h2>`;
  S.users.forEach((u) => {
    h += `<div class="row"><div><b>${esc(u.name)}</b><small>${esc(u.email)} · заказов: ${u.orders}</small></div>${u.id === S.user.id ? '<span class="tag">вы</span>' :
      `<select data-a="role" data-v="${u.id}" style="width:auto;margin:0">${['user', 'barista', 'admin'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select>`}</div>`;
  });
  return h;
}

const V = { menu: vMenu, learn: vLearn, orders: vOrders, book: vBook, me: vMe, staff: vStaff, admin: vAdmin };
function render(force) {
  const a = document.activeElement;
  if (!force && a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && $('#app').contains(a)) return;
  let v = view();
  if (!V[v] || (v === 'staff' && !isStaff()) || (v === 'admin' && !isAdmin())) v = 'menu';
  nav();
  const y = scrollY;
  $('#app').innerHTML = V[v]();
  scrollTo(0, y);
}
async function load() {
  const v = view();
  try {
    if (!S.loaded) { [S.menu, S.learn] = await Promise.all([api('/menu'), fetch('/knowledge.json').then((r) => r.json())]); S.loaded = true; }
    if (S.user) {
      if (v === 'orders') S.mine = await api('/orders/mine');
      if (v === 'book') S.myRes = await api('/reservations/mine');
      if (v === 'staff' && isStaff()) [S.q, S.qRes] = await Promise.all([api('/orders'), api('/reservations')]);
      if (v === 'admin' && isAdmin()) [S.stats, S.users, S.menu] = await Promise.all([api('/admin/stats'), api('/admin/users'), api('/menu')]);
    }
  } catch (e) { toast(e.message); }
  render();
}
const val = (id) => ($('#' + id)?.value || '').trim();
async function act(a, v, el) {
  try {
    if (a === 'go') { location.hash = '#/' + v; return; }
    if (a === 'inc') { S.sel[v] = (S.sel[v] || 0) + 1; return render(true); }
    if (a === 'dec') { S.sel[v] = Math.max(0, (S.sel[v] || 0) - 1); if (!S.sel[v]) delete S.sel[v]; return render(true); }
    if (a === 'theme') { const r = document.documentElement; r.dataset.theme = getComputedStyle(r).colorScheme === 'dark' ? 'light' : 'dark'; return; }
    if (a === 'mode') { S.authMode = v; return render(true); }
    if (a === 'auth') {
      const reg = S.authMode === 'register';
      const r = await api(reg ? '/auth/register' : '/auth/login', 'POST', { name: val('an'), email: val('ae'), password: val('ap') });
      S.user = r.user; toast('Добро пожаловать, ' + S.user.name); location.hash = '#/menu'; return load();
    }
    if (a === 'logout') { await api('/auth/logout', 'POST'); S.user = null; S.mine = []; location.hash = '#/menu'; return load(); }
    if (a === 'prof') { S.user = (await api('/me', 'PATCH', { name: val('un'), phone: val('up') })).user; toast('Сохранено'); return render(true); }
    if (a === 'place') {
      if (!S.user) { toast('Сначала войдите в аккаунт'); location.hash = '#/me'; return; }
      const o = await api('/orders', 'POST', { items: Object.entries(S.sel).map(([id, qty]) => ({ id: +id, qty })) });
      S.sel = {}; S.placed = o.id; location.hash = '#/orders'; return load();
    }
    if (a === 'ocancel') { await api(`/orders/${v}/status`, 'PATCH', { status: 'cancelled' }); S.placed = null; }
    if (a === 'ost') await api(`/orders/${v}/status`, 'PATCH', { status: el.dataset.n });
    if (a === 'book') { await api('/reservations', 'POST', { date: val('rd'), time: val('rt'), guests: val('rg'), note: val('rn') }); toast('Бронь отправлена'); }
    if (a === 'rcancel') await api(`/reservations/${v}`, 'PATCH', { status: 'cancelled' });
    if (a === 'rst') await api(`/reservations/${v}`, 'PATCH', { status: el.dataset.n });
    if (a === 'mtg') { const i = S.menu.find((x) => x.id == v); await api(`/menu/${v}`, 'PATCH', { available: i.available ? 0 : 1 }); }
    if (a === 'mdel' && confirm('Удалить позицию?')) await api(`/menu/${v}`, 'DELETE');
    if (a === 'madd') { await api('/menu', 'POST', { name: val('mn'), description: val('md'), category: val('mc'), price: val('mp'), image: val('mi') }); }
    document.activeElement?.blur(); await load();
  } catch (e) { toast(e.message); }
}
document.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b) act(b.dataset.a, b.dataset.v, b); });
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset?.a === 'role') try { await api(`/admin/users/${t.dataset.v}/role`, 'PATCH', { role: t.value }); toast('Роль обновлена'); } catch (x) { toast(x.message); }
});
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
addEventListener('hashchange', () => { scrollTo(0, 0); load(); });
setInterval(() => { if (!document.hidden && ['orders', 'staff'].includes(view())) load(); }, 6000);
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
(async () => { try { S.user = (await api('/me')).user; } catch {} load(); })();
