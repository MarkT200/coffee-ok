const bcrypt = require('bcryptjs');
const db = require('./db');

// Фото: бесплатный сток Unsplash. Замените ID на свои в админке или здесь.
const U = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=400&q=70`;

const MENU = [
  ['V60 · Эфиопия Иргачефф', 'жасмин, бергамот, персик · мытая обработка', 'V60', 420, U('photo-1495474472287-4d71bcdd2085')],
  ['V60 · Кения АА', 'чёрная смородина, грейпфрут · мытая обработка', 'V60', 450, U('photo-1509042239860-f550ce710b93')],
  ['V60 · Колумбия Уила', 'красное яблоко, карамель · хани', 'V60', 400, U('photo-1511920170033-f8396924c348')],
  ['V60 · Бразилия Сантос', 'орех, какао, мягкая кислотность · натуральная', 'V60', 380, U('photo-1447933601403-0c6688de566e')],
  ['Эспрессо', 'густой, сладкий, тёмный шоколад', 'Классика', 230, U('photo-1514432324607-a09d9b4aefdd')],
  ['Флэт уайт', 'двойной эспрессо, шёлковое молоко', 'Классика', 340, U('photo-1461023058943-07fcbe16d735')],
  ['Матча', 'церемониальная, молоко по желанию', 'Чай', 370, ''],
  ['Хойдзича', 'обжаренный зелёный чай, без кофеина', 'Чай', 300, ''],
];

function seed() {
  if (!db.prepare('SELECT 1 FROM menu_items LIMIT 1').get()) {
    const ins = db.prepare('INSERT INTO menu_items (name,description,category,price,image,sort) VALUES (?,?,?,?,?,?)');
    MENU.forEach((m, i) => ins.run(...m, i));
  }
  const user = db.prepare('INSERT OR IGNORE INTO users (name,email,password_hash,role) VALUES (?,?,?,?)');
  if (!db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get()) {
    const email = process.env.ADMIN_EMAIL || 'admin@coffee.ok';
    const pass = process.env.ADMIN_PASSWORD || 'change-me-please';
    user.run('Администратор', email, bcrypt.hashSync(pass, 10), 'admin');
    console.log(`[seed] админ: ${email}`);
    if (pass === 'change-me-please') console.warn('[seed] ЗАДАЙТЕ ADMIN_PASSWORD в .env и пересоздайте базу!');
  }
  if (process.env.SEED_DEMO !== '0' && !db.prepare("SELECT 1 FROM users WHERE role='barista' LIMIT 1").get()) {
    user.run('Бариста', 'barista@coffee.ok', bcrypt.hashSync('barista123', 10), 'barista');
    console.log('[seed] демо-бариста: barista@coffee.ok / barista123');
  }
}
module.exports = { seed };
