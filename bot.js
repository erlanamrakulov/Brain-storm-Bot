
'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { Telegraf, Markup } = require('telegraf');

// ==================== CONFIG ====================

const BOT_TOKEN = process.env.BOT_TOKEN;

const ADMIN_IDS = (process.env.ADMIN_IDS || '')
  .split(',')
  .map(id => id.trim())
  .filter(id => /^\d+$/.test(id));

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN .env faylida mavjud emas.');
  process.exit(1);
}

if (ADMIN_IDS.length === 0) {
  console.error('ADMIN_IDS .env faylida kamida bitta to‘g‘ri Telegram ID bo‘lishi kerak.');
  process.exit(1);
}

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(ROOT, 'backup');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const QUESTIONS_FILE = path.join(ROOT, 'question.json');

const TIME_LIMIT_MS = 30_000;
const BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
const TZ = 'Asia/Tashkent';

for (const dir of [DATA_DIR, BACKUP_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// ==================== JSON ====================

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`JSON o‘qishda xato (${path.basename(file)}):`, err.message);
    throw err;
  }
}

function validateQuestions(items) {
  if (!Array.isArray(items) || items.length !== 2000) {
    throw new Error('question.json aynan 2000 ta savol bo‘lishi kerak.');
  }

  const ids = new Set();
  const texts = new Set();

  for (const q of items) {
    if (
      !q ||
      !Number.isInteger(q.id) ||
      ids.has(q.id) ||
      typeof q.question !== 'string' ||
      !q.question.trim() ||
      texts.has(q.question)
    ) {
      throw new Error(`Savol ID yoki matn takrorlangan/noto‘g‘ri: ${q?.id}`);
    }

    if (!['easy', 'medium', 'hard'].includes(q.difficulty)) {
      throw new Error(`Savol darajasi noto‘g‘ri: ${q.id}`);
    }

    if (
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      q.options.some(option => typeof option !== 'string') ||
      new Set(q.options).size !== 4 ||
      !Number.isInteger(q.answer) ||
      q.answer < 0 ||
      q.answer > 3 ||
      typeof q.explanation !== 'string' ||
      !q.explanation.trim()
    ) {
      throw new Error(`Savol formati noto‘g‘ri: ${q.id}`);
    }

    ids.add(q.id);
    texts.add(q.question);
  }
}

const questions = readJson(QUESTIONS_FILE, []);
validateQuestions(questions);

let db = readJson(DATA_FILE, { users: {}, meta: {} });

if (!db || typeof db !== 'object' || !db.users || typeof db.users !== 'object') {
  db = { users: {}, meta: {} };
}

db.meta ||= {};

// ==================== DATE ====================

function tashkentDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function weekStart(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const get = type => parts.find(p => p.type === type).value;

  const d = new Date(
    `${get('year')}-${get('month')}-${get('day')}T12:00:00+05:00`
  );

  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);

  return d.toISOString().slice(0, 10);
}

// ==================== DATABASE ====================

let writeQueue = Promise.resolve();

function saveDb() {
  db.meta.updatedAt = new Date().toISOString();

  const payload = JSON.stringify(db, null, 2);

  writeQueue = writeQueue
    .then(async () => {
      const temp = `${DATA_FILE}.${process.pid}.tmp`;

      await fs.promises.writeFile(temp, payload, 'utf8');
      await fs.promises.rename(temp, DATA_FILE);
    })
    .catch(err => {
      console.error('Ma’lumotlarni saqlashda xato:', err.message);
    });

  return writeQueue;
}

function ensureUser(from) {
  const id = String(from.id);

  if (!db.users[id]) {
    db.users[id] = {
      id,
      name: [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi',
      username: from.username || null,

      totalScore: 0,
      dailyScores: {},
      dailyStats: {},

      completedTests: 0,
      answers: 0,
      correctAnswers: 0,

      registeredAt: new Date().toISOString()
    };
  } else {
    const user = db.users[id];

    user.name =
      [from.first_name, from.last_name].filter(Boolean).join(' ') ||
      user.name ||
      'Foydalanuvchi';

    user.username = from.username || null;

    user.totalScore ||= 0;
    user.dailyScores ||= {};
    user.dailyStats ||= {};
    user.completedTests ||= 0;
    user.answers ||= 0;
    user.correctAnswers ||= 0;
  }

  return db.users[id];
}

// Har bir javobni umumiy va kunlik statistikaga yozish.
function recordAnswer(user, correct) {
  const today = tashkentDate();

  user.answers = (user.answers || 0) + 1;

  if (correct) {
    user.correctAnswers = (user.correctAnswers || 0) + 1;
  }

  user.dailyStats ||= {};

  user.dailyStats[today] ||= {
    tests: 0,
    answers: 0,
    correct: 0
  };

  user.dailyStats[today].answers++;

  if (correct) {
    user.dailyStats[today].correct++;
  }
}

// ==================== BOT ====================

const active = new Map();
const timers = new Map();

const bot = new Telegraf(BOT_TOKEN);

const mainKeyboard = () =>
  Markup.keyboard([
    ['🧩 Testni boshlash'],
    ['👤 Mening profilim']
  ]).resize();

const stopKeyboard = () =>
  Markup.keyboard([
    ['⏹ Testni to‘xtatish']
  ]).resize();

const answerKeyboard = q =>
  Markup.keyboard([
    [q.options[0], q.options[1]],
    [q.options[2], q.options[3]],
    ['⏹ Testni to‘xtatish']
  ]).resize();

const adminKeyboard = () =>
  Markup.keyboard([
    ['📊 Umumiy statistika', '📅 Kunlik statistika'],
    ['🗓 Haftalik statistika', '💾 Backup holati'],
    ['💾 Hozir backup olish'],
    ['⬅️ Admin paneldan chiqish']
  ]).resize();

// ==================== GAME LOGIC ====================

function scoreFor(ms) {
  if (ms <= 3_000) return 10;
  if (ms <= 6_000) return 9;
  if (ms <= 9_000) return 8;
  if (ms <= 12_000) return 7;
  if (ms <= 15_000) return 6;
  if (ms <= 18_000) return 5;
  if (ms <= 21_000) return 4;
  if (ms <= 24_000) return 3;
  if (ms <= 27_000) return 2;
  return 1;
}

function clearTimer(id) {
  const timer = timers.get(String(id));

  if (timer) clearTimeout(timer);

  timers.delete(String(id));
}

function shuffled(arr) {
  const a = arr.slice();

  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }

  return a;
}

// ==================== QUESTIONS ====================

async function sendQuestion(ctx, userId) {
  const state = active.get(String(userId));

  if (!state) return;

  if (state.index >= state.questions.length) {
    return finishTest(ctx, userId);
  }

  clearTimer(userId);

  const q = state.questions[state.index];

  state.answeredCurrent = false;
  state.currentQuestion = q;

  state.questionStartedAt = Date.now();
  state.questionDeadline = state.questionStartedAt + TIME_LIMIT_MS;

  await ctx.reply(
    `🧠 Savol ${state.index + 1}/${state.questions.length}\n` +
    `⏳ Vaqt: 30 soniya\n\n${q.question}`,
    answerKeyboard(q)
  );

  const expectedStart = state.questionStartedAt;

  const timer = setTimeout(async () => {
    const latest = active.get(String(userId));

    if (
      !latest ||
      latest.questionStartedAt !== expectedStart ||
      latest.answeredCurrent
    ) {
      return;
    }

    latest.answeredCurrent = true;

    latest.answers.push({
      questionId: q.id,
      correct: false,
      score: 0,
      timedOut: true
    });

    // Vaqti tugagan savol ham statistika hisobiga kiradi.
    const user = ensureUser(ctx.from);
    recordAnswer(user, false);

    latest.index++;

    await saveDb();

    try {
      await ctx.telegram.sendMessage(
        userId,
        `⌛ Vaqt tugadi!\n` +
        `To‘g‘ri javob: ${q.options[q.answer]}\n` +
        `💡 ${q.explanation}`
      );

      await sendQuestion(ctx, userId);
    } catch (err) {
      console.error('Timer xabarida xato:', err.message);
    }
  }, TIME_LIMIT_MS);

  timers.set(String(userId), timer);
}

// ==================== FINISH TEST ====================

async function finishTest(ctx, userId) {
  userId = String(userId);

  clearTimer(userId);

  const state = active.get(userId);

  if (!state) return;

  active.delete(userId);

  const user = db.users[userId];

  const correct = state.answers.filter(a => a.correct).length;

  const gained = state.answers.reduce(
    (sum, a) => sum + a.score,
    0
  );

  user.totalScore = (user.totalScore || 0) + gained;
  user.completedTests = (user.completedTests || 0) + 1;

  const day = tashkentDate();

  user.dailyScores ||= {};
  user.dailyStats ||= {};

  user.dailyScores[day] = (user.dailyScores[day] || 0) + gained;

  user.dailyStats[day] ||= {
    tests: 0,
    answers: 0,
    correct: 0
  };

  // Test yakunlangan kun hisoblanadi.
  user.dailyStats[day].tests++;

  await saveDb();

  const ranking = Object.values(db.users).sort(
    (a, b) =>
      (b.totalScore || 0) - (a.totalScore || 0) ||
      a.registeredAt.localeCompare(b.registeredAt)
  );

  const place = ranking.findIndex(u => u.id === userId) + 1;

  const wrong = state.answers.length - correct;

  await ctx.reply(
    `🏁 Test yakunlandi!\n\n` +
    `🧩 Jami savollar: ${state.questions.length}\n` +
    `✅ To‘g‘ri javoblar: ${correct}\n` +
    `❌ Noto‘g‘ri javoblar: ${wrong}\n` +
    `⭐ Ushbu test ballari: ${gained}\n` +
    `🏆 Umumiy ball: ${user.totalScore}\n` +
    `📍 Reytingdagi o‘rin: ${place}`,
    mainKeyboard()
  );
}

// ==================== BACKUP ====================

async function createBackup(reason = 'manual') {
  try {
    await writeQueue;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');

    const file = path.join(
      BACKUP_DIR,
      `backup-${stamp}-${reason}.json`
    );

    await fs.promises.copyFile(DATA_FILE, file);

    const files = (await fs.promises.readdir(BACKUP_DIR))
      .filter(name => name.endsWith('.json'))
      .sort()
      .reverse();

    for (const old of files.slice(30)) {
      await fs.promises.unlink(path.join(BACKUP_DIR, old));
    }

    console.log(`Backup yaratildi: ${path.basename(file)}`);

    return file;
  } catch (err) {
    console.error('Backup xatosi:', err.message);
    return null;
  }
}

function backupFiles() {
  try {
    return fs.readdirSync(BACKUP_DIR)
      .filter(name => name.endsWith('.json'))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

// ==================== START ====================

bot.start(async ctx => {
  ensureUser(ctx.from);
  await saveDb();

  const current = active.get(String(ctx.from.id));

  if (current?.stage === 'running' && current.currentQuestion) {
    return ctx.reply(
      'Sizda faol test bor. Javob berish yoki testni to‘xtatish orqali davom eting.',
      answerKeyboard(current.currentQuestion)
    );
  }

  if (current) {
    const keyboard = current.stage === 'count'
      ? Markup.keyboard([
          ['5 ta', '10 ta'],
          ['15 ta', '20 ta'],
          ['⬅️ Asosiy menyu']
        ]).resize()
      : Markup.keyboard([
          ['🟢 Oson', '🟡 O‘rtacha'],
          ['🔴 Qiyin', '🎲 Aralash'],
          ['⬅️ Asosiy menyu']
        ]).resize();

    return ctx.reply(
      'Test sozlamalarini yakunlang yoki asosiy menyuga qayting.',
      keyboard
    );
  }

  await ctx.reply(
    `🧠 Brain Storm Bot\n\n` +
    `Salom, ${ctx.from.first_name || 'foydalanuvchi'}! 👋\n\n` +
    `Mantiqiy fikrlashingizni sinab ko‘rishga tayyormisiz?`,
    mainKeyboard()
  );
});

// ==================== TEST START ====================

bot.hears('🧩 Testni boshlash', async ctx => {
  const id = String(ctx.from.id);

  ensureUser(ctx.from);
  await saveDb();

  if (active.has(id)) {
    const current = active.get(id);

    return ctx.reply(
      'Sizda allaqachon faol test bor. Uni yakunlang yoki to‘xtating.',
      current.stage === 'running' && current.currentQuestion
        ? answerKeyboard(current.currentQuestion)
        : stopKeyboard()
    );
  }

  active.set(id, { stage: 'count' });

  await ctx.reply(
    'Nechta savol ishlamoqchisiz?',
    Markup.keyboard([
      ['5 ta', '10 ta'],
      ['15 ta', '20 ta'],
      ['⬅️ Asosiy menyu']
    ]).resize()
  );
});

// ==================== QUESTION COUNT ====================

bot.hears(['5 ta', '10 ta', '15 ta', '20 ta'], async ctx => {
  const id = String(ctx.from.id);
  const state = active.get(id);

  if (!state || state.stage !== 'count') return;

  state.count = parseInt(ctx.message.text, 10);
  state.stage = 'difficulty';

  await ctx.reply(
    'Savollar darajasini tanlang:',
    Markup.keyboard([
      ['🟢 Oson', '🟡 O‘rtacha'],
      ['🔴 Qiyin', '🎲 Aralash'],
      ['⬅️ Asosiy menyu']
    ]).resize()
  );
});

// ==================== DIFFICULTY ====================

const difficultyMap = {
  '🟢 Oson': 'easy',
  '🟡 O‘rtacha': 'medium',
  '🔴 Qiyin': 'hard',
  '🎲 Aralash': 'mixed'
};

bot.hears(Object.keys(difficultyMap), async ctx => {
  const id = String(ctx.from.id);
  const state = active.get(id);

  if (!state || state.stage !== 'difficulty') return;

  const difficulty = difficultyMap[ctx.message.text];

  const pool = difficulty === 'mixed'
    ? questions
    : questions.filter(q => q.difficulty === difficulty);

  if (pool.length < state.count) {
    active.delete(id);

    return ctx.reply(
      'Tanlangan darajada yetarli savol mavjud emas.',
      mainKeyboard()
    );
  }

  const selected = shuffled(pool).slice(0, state.count);

  active.set(id, {
    stage: 'running',
    questions: selected,
    index: 0,
    answers: [],
    answeredCurrent: false
  });

  await sendQuestion(ctx, id);
});

// ==================== STOP TEST ====================

bot.hears('⏹ Testni to‘xtatish', async ctx => {
  const id = String(ctx.from.id);

  if (!active.has(id)) {
    return ctx.reply('Hozir faol test mavjud emas.', mainKeyboard());
  }

  clearTimer(id);
  active.delete(id);

  await ctx.reply(
    'Test to‘xtatildi. Bu test uchun ball qo‘shilmadi.',
    mainKeyboard()
  );
});

// ==================== MAIN MENU ====================

bot.hears('⬅️ Asosiy menyu', async ctx => {
  const id = String(ctx.from.id);

  clearTimer(id);
  active.delete(id);

  await ctx.reply('Asosiy menyu.', mainKeyboard());
});

// ==================== PROFILE ====================

bot.hears('👤 Mening profilim', async ctx => {
  const current = active.get(String(ctx.from.id));

  if (current?.stage === 'running' && current.currentQuestion) {
    return ctx.reply(
      'Faol test tugagach profilingizni ko‘rishingiz mumkin.',
      answerKeyboard(current.currentQuestion)
    );
  }

  const user = ensureUser(ctx.from);

  await saveDb();

  const ranking = Object.values(db.users).sort(
    (a, b) =>
      (b.totalScore || 0) - (a.totalScore || 0) ||
      a.registeredAt.localeCompare(b.registeredAt)
  );

  const place = ranking.findIndex(u => u.id === user.id) + 1;
  const daily = user.dailyScores[tashkentDate()] || 0;

  await ctx.reply(
    `👤 Mening profilim\n\n` +
    `Ism: ${user.name}\n\n` +
    `🏆 Umumiy ball: ${user.totalScore}\n` +
    `📅 Kunlik ball: ${daily}\n` +
    `📍 O‘rin: ${place}`,
    mainKeyboard()
  );
});

// ==================== ANSWER HANDLING ====================

bot.on('text', async (ctx, next) => {
  const id = String(ctx.from.id);
  const state = active.get(id);

  if (!state || state.stage !== 'running') {
    return next();
  }

  if (ctx.message.text === '⏹ Testni to‘xtatish') {
    return next();
  }

  const q = state.currentQuestion;

  if (!q || state.answeredCurrent) {
    return next();
  }

  const optionIndex = q.options.indexOf(ctx.message.text);

  if (optionIndex < 0) {
    return next();
  }

  const now = Date.now();

  if (now > state.questionDeadline) {
    return next();
  }

  state.answeredCurrent = true;

  clearTimer(id);

  const correct = optionIndex === q.answer;
  const elapsed = now - state.questionStartedAt;
  const points = correct ? scoreFor(elapsed) : 0;

  state.answers.push({
    questionId: q.id,
    correct,
    score: points,
    timedOut: false
  });

  const user = ensureUser(ctx.from);

  recordAnswer(user, correct);

  await saveDb();

  await ctx.reply(
    correct
      ? `✅ To‘g‘ri! +${points} ball\n💡 ${q.explanation}`
      : `❌ Noto‘g‘ri. To‘g‘ri javob: ${q.options[q.answer]}\n💡 ${q.explanation}`
  );

  state.index++;
  state.answeredCurrent = false;

  await sendQuestion(ctx, id);
});

// ==================== ADMIN ====================

function isAdmin(ctx) {
  return ADMIN_IDS.includes(String(ctx.from.id));
}

bot.command('admin', async ctx => {
  if (!isAdmin(ctx)) {
    return ctx.reply('⛔ Sizda admin panelga kirish huquqi yo‘q.');
  }

  await ctx.reply('🛠 Admin panel', adminKeyboard());
});

// ==================== STATISTICS ====================

function statsText(scope = 'all') {
  const users = Object.values(db.users);

  // UMUMIY STATISTIKA
  if (scope === 'all') {
    const totalPoints = users.reduce(
      (sum, user) => sum + (user.totalScore || 0), 0
    );

    const totalTests = users.reduce(
      (sum, user) => sum + (user.completedTests || 0), 0
    );

    const totalAnswers = users.reduce(
      (sum, user) => sum + (user.answers || 0), 0
    );

    const totalCorrect = users.reduce(
      (sum, user) => sum + (user.correctAnswers || 0), 0
    );

    return `📊 UMUMIY STATISTIKA

👥 Jami foydalanuvchilar: ${users.length}

🏆 Jami to‘plangan ballar: ${totalPoints}

🏁 Yakunlangan testlar: ${totalTests}

📝 Jami javoblar: ${totalAnswers}

✅ To‘g‘ri javoblar: ${totalCorrect}

❌ Noto‘g‘ri javoblar: ${totalAnswers - totalCorrect}

🧩 Savollar bazasi: ${questions.length}`;
  }

  // KUNLIK STATISTIKA
  if (scope === 'day') {
    const today = tashkentDate();

    const dailyPoints = users.reduce(
      (sum, user) => sum + (user.dailyScores?.[today] || 0), 0
    );

    const dailyTests = users.reduce(
      (sum, user) => sum + (user.dailyStats?.[today]?.tests || 0), 0
    );

    const dailyAnswers = users.reduce(
      (sum, user) => sum + (user.dailyStats?.[today]?.answers || 0), 0
    );

    const dailyCorrect = users.reduce(
      (sum, user) => sum + (user.dailyStats?.[today]?.correct || 0), 0
    );

    const activeUsers = users.filter(user => {
      const stat = user.dailyStats?.[today];

      return stat && (
        stat.tests > 0 ||
        stat.answers > 0
      );
    }).length;

    return `📅 KUNLIK STATISTIKA

📆 Sana: ${today}

👥 Jami foydalanuvchilar: ${users.length}

🟢 Bugun faol foydalanuvchilar: ${activeUsers}

⭐ Bugungi ballar: ${dailyPoints}

🧩 Yakunlangan testlar: ${dailyTests}

📝 Javoblar soni: ${dailyAnswers}

✅ To‘g‘ri javoblar: ${dailyCorrect}

❌ Noto‘g‘ri javoblar: ${dailyAnswers - dailyCorrect}`;
  }

  // HAFTALIK STATISTIKA
  if (scope === 'week') {
    const start = weekStart();
    const today = tashkentDate();

    let weeklyPoints = 0;
    let weeklyTests = 0;
    let weeklyAnswers = 0;
    let weeklyCorrect = 0;
    let weeklyActiveUsers = 0;

    for (const user of users) {
      const scoreDays = Object.keys(user.dailyScores || {});
      const statDays = Object.keys(user.dailyStats || {});

      let userActive = false;

      for (const day of scoreDays) {
        if (day >= start && day <= today) {
          weeklyPoints += user.dailyScores[day] || 0;
        }
      }

      for (const day of statDays) {
        if (day < start || day > today) continue;

        const stat = user.dailyStats[day];

        weeklyTests += stat.tests || 0;
        weeklyAnswers += stat.answers || 0;
        weeklyCorrect += stat.correct || 0;

        if ((stat.tests || 0) > 0 || (stat.answers || 0) > 0) {
          userActive = true;
        }
      }

      if (userActive) weeklyActiveUsers++;
    }

    return `🗓 HAFTALIK STATISTIKA

📆 Davr: ${start} — ${today}

👥 Jami foydalanuvchilar: ${users.length}

🟢 Haftalik faol foydalanuvchilar: ${weeklyActiveUsers}

⭐ Haftalik to‘plangan ballar: ${weeklyPoints}

🧩 Yakunlangan testlar: ${weeklyTests}

📝 Javoblar soni: ${weeklyAnswers}

✅ To‘g‘ri javoblar: ${weeklyCorrect}

❌ Noto‘g‘ri javoblar: ${weeklyAnswers - weeklyCorrect}`;
  }

  return 'Statistika turi topilmadi.';
}

// ==================== ADMIN HANDLERS ====================

bot.hears('📊 Umumiy statistika', async ctx => {
  if (!isAdmin(ctx)) return;

  await ctx.reply(statsText('all'), adminKeyboard());
});

bot.hears('📅 Kunlik statistika', async ctx => {
  if (!isAdmin(ctx)) return;

  await ctx.reply(statsText('day'), adminKeyboard());
});

bot.hears('🗓 Haftalik statistika', async ctx => {
  if (!isAdmin(ctx)) return;

  await ctx.reply(statsText('week'), adminKeyboard());
});

bot.hears('💾 Backup holati', async ctx => {
  if (!isAdmin(ctx)) return;

  const files = backupFiles();

  await ctx.reply(
    `💾 Backup holati\n\n` +
    `Saqlangan backup: ${files.length}/30\n` +
    `Oxirgi backup: ${files[0] || 'Hali mavjud emas'}`,
    adminKeyboard()
  );
});

bot.hears('💾 Hozir backup olish', async ctx => {
  if (!isAdmin(ctx)) return;

  const file = await createBackup('admin');

  await ctx.reply(
    file
      ? `✅ Backup yaratildi: ${path.basename(file)}`
      : '❌ Backup yaratilmadi. Terminal jurnalini tekshiring.',
    adminKeyboard()
  );
});

bot.hears('⬅️ Admin paneldan chiqish', async ctx => {
  if (!isAdmin(ctx)) return;

  await ctx.reply('Admin panel yopildi.', mainKeyboard());
});

// ==================== ERROR HANDLING ====================

bot.catch((err, ctx) => {
  console.error(
    `Telegram update xatosi (${ctx.updateType}):`,
    err
  );
});

process.on('unhandledRejection', err => {
  console.error('Kutilmagan Promise xatosi:', err);
});

process.on('uncaughtException', err => {
  console.error('Kutilmagan xato:', err);
});

// ==================== START BOT ====================

(async () => {
  db.meta.createdAt ||= new Date().toISOString();

  await saveDb();
  await createBackup('startup');

  await bot.launch();

  console.log('Brain Storm Bot ishga tushdi.');

  setInterval(() => {
    createBackup('auto');
  }, BACKUP_INTERVAL_MS).unref();
})();

// ==================== SHUTDOWN ====================

async function shutdown(signal) {
  console.log(`${signal}: bot to‘xtatilmoqda...`);

  for (const id of timers.keys()) {
    clearTimer(id);
  }

  try {
    await saveDb();
    await createBackup('shutdown');
  } finally {
    bot.stop(signal);
    process.exit(0);
  }
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
