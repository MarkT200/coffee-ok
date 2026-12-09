require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { seed } = require('./seed');

const PORT = +process.env.PORT || 3000;
const TABLES = +process.env.TABLES || 6;
const SLOT_MIN = 90;
let SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('[warn] JWT_SECRET не задан: сессии сбросятся после перезапуска');
}

seed();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; base-uri 'self'; form-action 'self'",
  });
  next();
});

const today = () => new Date().toLocaleDateString('sv-SE');
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- auth ----------
app.use((req, res, next) => {
  const t = req.cookies.tok;
  if (t) {
    try {
      const p = jwt.verify(t, SECRET);
      req.user = db.prepare('SELECT id,name,email,phone,role FROM users WHERE id=?').get(p.id);
    } catch { /* невалидный токен */ }
  }
  next();
});
const need = (...roles) => (req, res, next) => {
  if (!req.user) return bad(res, 'Требуется вход', 401);
  if (roles.length && !roles.includes(req.user.role)) return bad(res, 'Нет доступа', 403);
  next();
};
const staff = need('barista', 'admin');
const admin = need('admin');
const setTok = (res, id) =>
  res.cookie('tok', jwt.sign({ id }, SECRET, { expiresIn: '30d' }), {
    httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1', maxAge: 30 * 864e5,
  });
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

app.post('/api/auth/register', authLimit, async (req, res) => {
  const name = str(req.body.name, 60), email = str(req.body.email, 120).toLowerCase(), pw = String(req.body.password || '');
  if (name.length < 2) return bad(res, 'Укажите имя');
  if (!EMAIL.test(email)) return bad(res, 'Некорректный email');
  if (pw.length < 8) return bad(res, 'Пароль не короче 8 символов');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return bad(res, 'Этот email уже зарегистрирован', 409);
  const id = db.prepare('INSERT INTO users (name,email,phone,password_hash) VALUES (?,?,?,?)')
    .run(name, email, str(req.body.phone, 30), await bcrypt.hash(pw, 10)).lastInsertRowid;
  setTok(res, id);
  res.json({ user: db.prepare('SELECT id,name,email,phone,role FROM users WHERE id=?').get(id) });
});
app.post('/api/auth/login', authLimit, async (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(str(req.body.email, 120).toLowerCase());
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) return bad(res, 'Неверный email или пароль', 401);
  setTok(res, u.id);
  res.json({ user: { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role } });
});
app.post('/api/auth/logout', (req, res) => { res.clearCookie('tok'); res.json({ ok: true }); });
app.get('/api/me', (req, res) => res.json({ user: req.user || null }));
app.patch('/api/me', need(), (req, res) => {
  const name = str(req.body.name, 60);
  if (name.length < 2) return bad(res, 'Укажите имя');
  db.prepare('UPDATE users SET name=?, phone=? WHERE id=?').run(name, str(req.body.phone, 30), req.user.id);
  res.json({ user: db.prepare('SELECT id,name,email,phone,role FROM users WHERE id=?').get(req.user.id) });
});

// ---------- меню ----------
app.get('/api/menu', (req, res) => {
  const all = req.user?.role === 'admin';
  res.json(db.prepare(`SELECT * FROM menu_items ${all ? '' : 'WHERE available=1'} ORDER BY sort,id`).all());
});
const menuBody = (b) => ({
  name: str(b.name, 80), description: str(b.description, 200), category: str(b.category, 30) || 'Новое',
  price: Math.max(0, Math.floor(+b.price || 0)), image: str(b.image, 400), available: b.available === 0 || b.available === false ? 0 : 1,
});
app.post('/api/menu', admin, (req, res) => {
  const m = menuBody(req.body);
  if (!m.name) return bad(res, 'Укажите название');
  const id = db.prepare('INSERT INTO menu_items (name,description,category,price,image,available,sort) VALUES (@name,@description,@category,@price,@image,@available,(SELECT COALESCE(MAX(sort),0)+1 FROM menu_items))').run(m).lastInsertRowid;
  res.json(db.prepare('SELECT * FROM menu_items WHERE id=?').get(id));
});
app.patch('/api/menu/:id', admin, (req, res) => {
  const cur = db.prepare('SELECT * FROM menu_items WHERE id=?').get(+req.params.id);
  if (!cur) return bad(res, 'Не найдено', 404);
  const m = menuBody({ ...cur, ...req.body });
  db.prepare('UPDATE menu_items SET name=@name,description=@description,category=@category,price=@price,image=@image,available=@available WHERE id=@id').run({ ...m, id: cur.id });
  res.json(db.prepare('SELECT * FROM menu_items WHERE id=?').get(cur.id));
});
app.delete('/api/menu/:id', admin, (req, res) => {
  db.prepare('DELETE FROM menu_items WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});

// ---------- заказы ----------
const withItems = (orders) => {
  const q = db.prepare('SELECT name,qty FROM order_items WHERE order_id=?');
  return orders.map((o) => ({ ...o, items: q.all(o.id) }));
};
app.post('/api/orders', need(), (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length || items.length > 20) return bad(res, 'Выберите позиции');
  const rows = [];
  for (const it of items) {
    const qty = Math.floor(+it.qty);
    const m = db.prepare('SELECT id,name FROM menu_items WHERE id=? AND available=1').get(+it.id);
    if (!m || qty < 1 || qty > 10) return bad(res, 'Некорректная позиция');
    rows.push([m, qty]);
  }
  const day = today();
  const create = db.transaction(() => {
    const seq = db.prepare('SELECT COALESCE(MAX(seq),0)+1 n FROM orders WHERE day=?').get(day).n;
    const number = String(seq).padStart(3, '0');
    const id = db.prepare('INSERT INTO orders (user_id,day,seq,number,note) VALUES (?,?,?,?,?)')
      .run(req.user.id, day, seq, number, str(req.body.note, 200)).lastInsertRowid;
    const ins = db.prepare('INSERT INTO order_items (order_id,item_id,name,qty) VALUES (?,?,?,?)');
    rows.forEach(([m, q]) => ins.run(id, m.id, m.name, q));
    return id;
  });
  const id = create();
  res.json(withItems([db.prepare('SELECT * FROM orders WHERE id=?').get(id)])[0]);
});
app.get('/api/orders/mine', need(), (req, res) => {
  res.json(withItems(db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id)));
});
app.get('/api/orders', staff, (req, res) => {
  res.json(withItems(db.prepare(`SELECT o.*, u.name AS customer FROM orders o JOIN users u ON u.id=o.user_id
    WHERE o.status IN ('new','brewing','ready') ORDER BY o.id`).all()));
});
app.patch('/api/orders/:id/status', need(), (req, res) => {
  const st = str(req.body.status, 20);
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(+req.params.id);
  if (!o) return bad(res, 'Не найдено', 404);
  const isStaff = ['barista', 'admin'].includes(req.user.role);
  const ownCancel = o.user_id === req.user.id && st === 'cancelled' && o.status === 'new';
  if (!['brewing', 'ready', 'done', 'cancelled'].includes(st) || !(isStaff || ownCancel)) return bad(res, 'Нет доступа', 403);
  db.prepare('UPDATE orders SET status=? WHERE id=?').run(st, o.id);
  res.json({ ok: true });
});

// ---------- брони ----------
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
app.post('/api/reservations', need(), (req, res) => {
  const date = str(req.body.date, 10), time = str(req.body.time, 5), guests = Math.floor(+req.body.guests);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today()) return bad(res, 'Выберите дату не раньше сегодняшней');
  if (!/^\d{2}:\d{2}$/.test(time) || mins(time) < 480 || mins(time) > 1230) return bad(res, 'Время с 08:00 до 20:30');
  if (!(guests >= 1 && guests <= 8)) return bad(res, 'От 1 до 8 гостей');
  const busy = db.prepare("SELECT time FROM reservations WHERE date=? AND status!='cancelled'").all(date)
    .filter((r) => Math.abs(mins(r.time) - mins(time)) < SLOT_MIN).length;
  if (busy >= TABLES) return bad(res, 'На это время все столики заняты, выберите другое', 409);
  const id = db.prepare('INSERT INTO reservations (user_id,date,time,guests,note) VALUES (?,?,?,?,?)')
    .run(req.user.id, date, time, guests, str(req.body.note, 200)).lastInsertRowid;
  res.json(db.prepare('SELECT * FROM reservations WHERE id=?').get(id));
});
app.get('/api/reservations/mine', need(), (req, res) => {
  res.json(db.prepare('SELECT * FROM reservations WHERE user_id=? ORDER BY date DESC,time DESC LIMIT 30').all(req.user.id));
});
app.get('/api/reservations', staff, (req, res) => {
  res.json(db.prepare(`SELECT r.*, u.name AS customer, u.phone FROM reservations r JOIN users u ON u.id=r.user_id
    WHERE r.date>=? AND r.status!='cancelled' ORDER BY r.date,r.time`).all(today()));
});
app.patch('/api/reservations/:id', need(), (req, res) => {
  const st = str(req.body.status, 20);
  const r = db.prepare('SELECT * FROM reservations WHERE id=?').get(+req.params.id);
  if (!r) return bad(res, 'Не найдено', 404);
  const isStaff = ['barista', 'admin'].includes(req.user.role);
  if (!['confirmed', 'cancelled'].includes(st) || !(isStaff || (r.user_id === req.user.id && st === 'cancelled'))) return bad(res, 'Нет доступа', 403);
  db.prepare('UPDATE reservations SET status=? WHERE id=?').run(st, r.id);
  res.json({ ok: true });
});

// ---------- админка ----------
app.get('/api/admin/users', admin, (req, res) => {
  res.json(db.prepare(`SELECT u.id,u.name,u.email,u.phone,u.role,u.created_at,
    (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) AS orders FROM users u ORDER BY u.id`).all());
});
app.patch('/api/admin/users/:id/role', admin, (req, res) => {
  const role = str(req.body.role, 10), id = +req.params.id;
  if (!['user', 'barista', 'admin'].includes(role)) return bad(res, 'Неверная роль');
  if (id === req.user.id) return bad(res, 'Свою роль менять нельзя');
  db.prepare('UPDATE users SET role=? WHERE id=?').run(role, id);
  res.json({ ok: true });
});
app.get('/api/admin/stats', admin, (req, res) => {
  const one = (sql, ...a) => db.prepare(sql).get(...a).n;
  res.json({
    ordersToday: one('SELECT COUNT(*) n FROM orders WHERE day=?', today()),
    orders7d: one("SELECT COUNT(*) n FROM orders WHERE created_at>=datetime('now','-7 day')"),
    clients: one("SELECT COUNT(*) n FROM users WHERE role='user'"),
    pendingRes: one("SELECT COUNT(*) n FROM reservations WHERE status='pending' AND date>=?", today()),
    top: db.prepare(`SELECT oi.name, SUM(oi.qty) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
      WHERE o.created_at>=datetime('now','-30 day') AND o.status!='cancelled' GROUP BY oi.name ORDER BY qty DESC LIMIT 5`).all(),
  });
});

app.use('/api', (req, res) => bad(res, 'Не найдено', 404));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
app.use((err, req, res, next) => { console.error(err); bad(res, 'Ошибка сервера', 500); });

if (require.main === module) {
  app.listen(PORT, () => console.log(`Coffee.Ok: http://localhost:${PORT}`));
}
module.exports = app;
