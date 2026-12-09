// Быстрая проверка API: node server/smoke-test.js (использует временную базу)
process.env.DATA_DIR = require('fs').mkdtempSync(require('os').tmpdir() + '/coffee-');
process.env.SEED_DEMO = '1';
const assert = require('assert');
const app = require('./index');

const srv = app.listen(0, async () => {
  const base = `http://127.0.0.1:${srv.address().port}`;
  const jar = {};
  const call = async (who, method, url, body) => {
    const r = await fetch(base + url, {
      method, headers: { 'Content-Type': 'application/json', ...(jar[who] ? { Cookie: jar[who] } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const c = r.headers.get('set-cookie');
    if (c) jar[who] = c.split(';')[0];
    return { status: r.status, json: await r.json() };
  };
  try {
    let r = await call('g', 'GET', '/api/menu');
    assert.equal(r.status, 200); assert(r.json.length >= 8, 'меню засеяно');
    r = await call('u', 'POST', '/api/auth/register', { name: 'Тест', email: 'T@t.io', password: '12345678' });
    assert.equal(r.status, 200); assert.equal(r.json.user.role, 'user');
    r = await call('u', 'POST', '/api/orders', { items: [{ id: 1, qty: 2 }, { id: 5, qty: 1 }] });
    assert.equal(r.status, 200); assert.equal(r.json.number, '001');
    const oid = r.json.id;
    r = await call('u', 'POST', '/api/orders', { items: [{ id: 1, qty: 1 }] });
    assert.equal(r.json.number, '002', 'номера растут');
    r = await call('u', 'GET', '/api/orders'); assert.equal(r.status, 403, 'гость не видит очередь');
    r = await call('b', 'POST', '/api/auth/login', { email: 'barista@coffee.ok', password: 'barista123' });
    assert.equal(r.json.user.role, 'barista');
    r = await call('b', 'GET', '/api/orders'); assert.equal(r.json.length, 2);
    r = await call('b', 'PATCH', `/api/orders/${oid}/status`, { status: 'ready' }); assert.equal(r.status, 200);
    r = await call('b', 'GET', '/api/admin/stats'); assert.equal(r.status, 403, 'бариста не админ');
    const date = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE');
    for (let i = 0; i < 6; i++) { r = await call('u', 'POST', '/api/reservations', { date, time: '12:00', guests: 2 }); assert.equal(r.status, 200); }
    r = await call('u', 'POST', '/api/reservations', { date, time: '12:30', guests: 2 });
    assert.equal(r.status, 409, 'седьмая бронь отклонена: столиков 6');
    r = await call('a', 'POST', '/api/auth/login', { email: 'admin@coffee.ok', password: 'change-me-please' });
    assert.equal(r.json.user.role, 'admin');
    r = await call('a', 'GET', '/api/admin/stats'); assert.equal(r.json.ordersToday, 2);
    r = await call('a', 'GET', '/api/admin/users'); assert(r.json.length >= 3);
    r = await call('a', 'PATCH', `/api/admin/users/${r.json.find((x) => x.email === 't@t.io').id}/role`, { role: 'barista' });
    assert.equal(r.status, 200);
    console.log('OK: все проверки пройдены');
    srv.close(); process.exit(0);
  } catch (e) { console.error('FAIL:', e.message); srv.close(); process.exit(1); }
});
