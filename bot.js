
// 'use strict';

// require('dotenv').config();

// const fs = require('fs');
// const path = require('path');
// const { Telegraf, Markup } = require('telegraf');

// // ==================== CONFIG ====================

// const BOT_TOKEN = process.env.BOT_TOKEN;

// const ADMIN_IDS = (process.env.ADMIN_IDS || '')
//   .split(',')
//   .map(id => id.trim())
//   .filter(id => /^\d+$/.test(id));

// if (!BOT_TOKEN) {
//   console.error('BOT_TOKEN .env faylida mavjud emas.');
//   process.exit(1);
// }

// if (ADMIN_IDS.length === 0) {
//   console.error('ADMIN_IDS .env faylida kamida bitta to‘g‘ri Telegram ID bo‘lishi kerak.');
//   process.exit(1);
// }

// const ROOT = __dirname;
// const DATA_DIR = path.join(ROOT, 'data');
// const BACKUP_DIR = path.join(ROOT, 'backup');
// const DATA_FILE = path.join(DATA_DIR, 'data.json');
// const QUESTIONS_FILE = path.join(ROOT, 'question.json');

// const TIME_LIMIT_MS = 30_000;
// const BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
// const TZ = 'Asia/Tashkent';

// for (const dir of [DATA_DIR, BACKUP_DIR]) {
//   fs.mkdirSync(dir, { recursive: true });
// }

// // ==================== JSON ====================

// function readJson(file, fallback) {
//   try {
//     if (!fs.existsSync(file)) return fallback;
//     return JSON.parse(fs.readFileSync(file, 'utf8'));
//   } catch (err) {
//     console.error(`JSON o‘qishda xato (${path.basename(file)}):`, err.message);
//     throw err;
//   }
// }

// function validateQuestions(items) {
//   if (!Array.isArray(items) || items.length !== 2000) {
//     throw new Error('question.json aynan 2000 ta savol bo‘lishi kerak.');
//   }

//   const ids = new Set();
//   const texts = new Set();

//   for (const q of items) {
//     if (
//       !q ||
//       !Number.isInteger(q.id) ||
//       ids.has(q.id) ||
//       typeof q.question !== 'string' ||
//       !q.question.trim() ||
//       texts.has(q.question)
//     ) {
//       throw new Error(`Savol ID yoki matn takrorlangan/noto‘g‘ri: ${q?.id}`);
//     }

//     if (!['easy', 'medium', 'hard'].includes(q.difficulty)) {
//       throw new Error(`Savol darajasi noto‘g‘ri: ${q.id}`);
//     }

//     if (
//       !Array.isArray(q.options) ||
//       q.options.length !== 4 ||
//       q.options.some(option => typeof option !== 'string') ||
//       new Set(q.options).size !== 4 ||
//       !Number.isInteger(q.answer) ||
//       q.answer < 0 ||
//       q.answer > 3 ||
//       typeof q.explanation !== 'string' ||
//       !q.explanation.trim()
//     ) {
//       throw new Error(`Savol formati noto‘g‘ri: ${q.id}`);
//     }

//     ids.add(q.id);
//     texts.add(q.question);
//   }
// }

// const questions = readJson(QUESTIONS_FILE, []);
// validateQuestions(questions);

// let db = readJson(DATA_FILE, { users: {}, meta: {} });

// if (!db || typeof db !== 'object' || !db.users || typeof db.users !== 'object') {
//   db = { users: {}, meta: {} };
// }

// db.meta ||= {};

// // ==================== DATE ====================

// function tashkentDate(date = new Date()) {
//   return new Intl.DateTimeFormat('en-CA', {
//     timeZone: TZ,
//     year: 'numeric',
//     month: '2-digit',
//     day: '2-digit'
//   }).format(date);
// }

// function weekStart(date = new Date()) {
//   const parts = new Intl.DateTimeFormat('en-US', {
//     timeZone: TZ,
//     weekday: 'short',
//     year: 'numeric',
//     month: '2-digit',
//     day: '2-digit'
//   }).formatToParts(date);

//   const get = type => parts.find(p => p.type === type).value;

//   const d = new Date(
//     `${get('year')}-${get('month')}-${get('day')}T12:00:00+05:00`
//   );

//   const dow = (d.getUTCDay() + 6) % 7;
//   d.setUTCDate(d.getUTCDate() - dow);

//   return d.toISOString().slice(0, 10);
// }

// // ==================== DATABASE ====================

// let writeQueue = Promise.resolve();

// function saveDb() {
//   db.meta.updatedAt = new Date().toISOString();

//   const payload = JSON.stringify(db, null, 2);

//   writeQueue = writeQueue
//     .then(async () => {
//       const temp = `${DATA_FILE}.${process.pid}.tmp`;

//       await fs.promises.writeFile(temp, payload, 'utf8');
//       await fs.promises.rename(temp, DATA_FILE);
//     })
//     .catch(err => {
//       console.error('Ma’lumotlarni saqlashda xato:', err.message);
//     });

//   return writeQueue;
// }

// function ensureUser(from) {
//   const id = String(from.id);

//   if (!db.users[id]) {
//     db.users[id] = {
//       id,
//       name: [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi',
//       username: from.username || null,

//       totalScore: 0,
//       dailyScores: {},
//       dailyStats: {},

//       completedTests: 0,
//       answers: 0,
//       correctAnswers: 0,

//       registeredAt: new Date().toISOString()
//     };
//   } else {
//     const user = db.users[id];

//     user.name =
//       [from.first_name, from.last_name].filter(Boolean).join(' ') ||
//       user.name ||
//       'Foydalanuvchi';

//     user.username = from.username || null;

//     user.totalScore ||= 0;
//     user.dailyScores ||= {};
//     user.dailyStats ||= {};
//     user.completedTests ||= 0;
//     user.answers ||= 0;
//     user.correctAnswers ||= 0;
//   }

//   return db.users[id];
// }

// // Har bir javobni umumiy va kunlik statistikaga yozish.
// function recordAnswer(user, correct) {
//   const today = tashkentDate();

//   user.answers = (user.answers || 0) + 1;

//   if (correct) {
//     user.correctAnswers = (user.correctAnswers || 0) + 1;
//   }

//   user.dailyStats ||= {};

//   user.dailyStats[today] ||= {
//     tests: 0,
//     answers: 0,
//     correct: 0
//   };

//   user.dailyStats[today].answers++;

//   if (correct) {
//     user.dailyStats[today].correct++;
//   }
// }

// // ==================== BOT ====================

// const active = new Map();
// const timers = new Map();

// const bot = new Telegraf(BOT_TOKEN);

// const mainKeyboard = () =>
//   Markup.keyboard([
//     ['🧩 Testni boshlash'],
//     ['👤 Mening profilim']
//   ]).resize();

// const stopKeyboard = () =>
//   Markup.keyboard([
//     ['⏹ Testni to‘xtatish']
//   ]).resize();

// const answerKeyboard = q =>
//   Markup.keyboard([
//     [q.options[0], q.options[1]],
//     [q.options[2], q.options[3]],
//     ['⏹ Testni to‘xtatish']
//   ]).resize();

// const adminKeyboard = () =>
//   Markup.keyboard([
//     ['📊 Umumiy statistika', '📅 Kunlik statistika'],
//     ['🗓 Haftalik statistika', '💾 Backup holati'],
//     ['💾 Hozir backup olish'],
//     ['⬅️ Admin paneldan chiqish']
//   ]).resize();

// // ==================== GAME LOGIC ====================

// function scoreFor(ms) {
//   if (ms <= 3_000) return 10;
//   if (ms <= 6_000) return 9;
//   if (ms <= 9_000) return 8;
//   if (ms <= 12_000) return 7;
//   if (ms <= 15_000) return 6;
//   if (ms <= 18_000) return 5;
//   if (ms <= 21_000) return 4;
//   if (ms <= 24_000) return 3;
//   if (ms <= 27_000) return 2;
//   return 1;
// }

// function clearTimer(id) {
//   const timer = timers.get(String(id));

//   if (timer) clearTimeout(timer);

//   timers.delete(String(id));
// }

// function shuffled(arr) {
//   const a = arr.slice();

//   for (let i = a.length - 1; i > 0; i--) {
//     const j = Math.floor(Math.random() * (i + 1));
//     [a[i], a[j]] = [a[j], a[i]];
//   }

//   return a;
// }

// // ==================== QUESTIONS ====================

// async function sendQuestion(ctx, userId) {
//   const state = active.get(String(userId));

//   if (!state) return;

//   if (state.index >= state.questions.length) {
//     return finishTest(ctx, userId);
//   }

//   clearTimer(userId);

//   const q = state.questions[state.index];

//   state.answeredCurrent = false;
//   state.currentQuestion = q;

//   state.questionStartedAt = Date.now();
//   state.questionDeadline = state.questionStartedAt + TIME_LIMIT_MS;

//   await ctx.reply(
//     `🧠 Savol ${state.index + 1}/${state.questions.length}\n` +
//     `⏳ Vaqt: 30 soniya\n\n${q.question}`,
//     answerKeyboard(q)
//   );

//   const expectedStart = state.questionStartedAt;

//   const timer = setTimeout(async () => {
//     const latest = active.get(String(userId));

//     if (
//       !latest ||
//       latest.questionStartedAt !== expectedStart ||
//       latest.answeredCurrent
//     ) {
//       return;
//     }

//     latest.answeredCurrent = true;

//     latest.answers.push({
//       questionId: q.id,
//       correct: false,
//       score: 0,
//       timedOut: true
//     });

//     // Vaqti tugagan savol ham statistika hisobiga kiradi.
//     const user = ensureUser(ctx.from);
//     recordAnswer(user, false);

//     latest.index++;

//     await saveDb();

//     try {
//       await ctx.telegram.sendMessage(
//         userId,
//         `⌛ Vaqt tugadi!\n` +
//         `To‘g‘ri javob: ${q.options[q.answer]}\n` +
//         `💡 ${q.explanation}`
//       );

//       await sendQuestion(ctx, userId);
//     } catch (err) {
//       console.error('Timer xabarida xato:', err.message);
//     }
//   }, TIME_LIMIT_MS);

//   timers.set(String(userId), timer);
// }

// // ==================== FINISH TEST ====================

// async function finishTest(ctx, userId) {
//   userId = String(userId);

//   clearTimer(userId);

//   const state = active.get(userId);

//   if (!state) return;

//   active.delete(userId);

//   const user = db.users[userId];

//   const correct = state.answers.filter(a => a.correct).length;

//   const gained = state.answers.reduce(
//     (sum, a) => sum + a.score,
//     0
//   );

//   user.totalScore = (user.totalScore || 0) + gained;
//   user.completedTests = (user.completedTests || 0) + 1;

//   const day = tashkentDate();

//   user.dailyScores ||= {};
//   user.dailyStats ||= {};

//   user.dailyScores[day] = (user.dailyScores[day] || 0) + gained;

//   user.dailyStats[day] ||= {
//     tests: 0,
//     answers: 0,
//     correct: 0
//   };

//   // Test yakunlangan kun hisoblanadi.
//   user.dailyStats[day].tests++;

//   await saveDb();

//   const ranking = Object.values(db.users).sort(
//     (a, b) =>
//       (b.totalScore || 0) - (a.totalScore || 0) ||
//       a.registeredAt.localeCompare(b.registeredAt)
//   );

//   const place = ranking.findIndex(u => u.id === userId) + 1;

//   const wrong = state.answers.length - correct;

//   await ctx.reply(
//     `🏁 Test yakunlandi!\n\n` +
//     `🧩 Jami savollar: ${state.questions.length}\n` +
//     `✅ To‘g‘ri javoblar: ${correct}\n` +
//     `❌ Noto‘g‘ri javoblar: ${wrong}\n` +
//     `⭐ Ushbu test ballari: ${gained}\n` +
//     `🏆 Umumiy ball: ${user.totalScore}\n` +
//     `📍 Reytingdagi o‘rin: ${place}`,
//     mainKeyboard()
//   );
// }

// // ==================== BACKUP ====================

// async function createBackup(reason = 'manual') {
//   try {
//     await writeQueue;

//     const stamp = new Date().toISOString().replace(/[:.]/g, '-');

//     const file = path.join(
//       BACKUP_DIR,
//       `backup-${stamp}-${reason}.json`
//     );

//     await fs.promises.copyFile(DATA_FILE, file);

//     const files = (await fs.promises.readdir(BACKUP_DIR))
//       .filter(name => name.endsWith('.json'))
//       .sort()
//       .reverse();

//     for (const old of files.slice(30)) {
//       await fs.promises.unlink(path.join(BACKUP_DIR, old));
//     }

//     console.log(`Backup yaratildi: ${path.basename(file)}`);

//     return file;
//   } catch (err) {
//     console.error('Backup xatosi:', err.message);
//     return null;
//   }
// }

// function backupFiles() {
//   try {
//     return fs.readdirSync(BACKUP_DIR)
//       .filter(name => name.endsWith('.json'))
//       .sort()
//       .reverse();
//   } catch {
//     return [];
//   }
// }

// // ==================== START ====================

// bot.start(async ctx => {
//   ensureUser(ctx.from);
//   await saveDb();

//   const current = active.get(String(ctx.from.id));

//   if (current?.stage === 'running' && current.currentQuestion) {
//     return ctx.reply(
//       'Sizda faol test bor. Javob berish yoki testni to‘xtatish orqali davom eting.',
//       answerKeyboard(current.currentQuestion)
//     );
//   }

//   if (current) {
//     const keyboard = current.stage === 'count'
//       ? Markup.keyboard([
//           ['5 ta', '10 ta'],
//           ['15 ta', '20 ta'],
//           ['⬅️ Asosiy menyu']
//         ]).resize()
//       : Markup.keyboard([
//           ['🟢 Oson', '🟡 O‘rtacha'],
//           ['🔴 Qiyin', '🎲 Aralash'],
//           ['⬅️ Asosiy menyu']
//         ]).resize();

//     return ctx.reply(
//       'Test sozlamalarini yakunlang yoki asosiy menyuga qayting.',
//       keyboard
//     );
//   }

//   await ctx.reply(
//     `🧠 Brain Storm Bot\n\n` +
//     `Salom, ${ctx.from.first_name || 'foydalanuvchi'}! 👋\n\n` +
//     `Mantiqiy fikrlashingizni sinab ko‘rishga tayyormisiz?`,
//     mainKeyboard()
//   );
// });

// // ==================== TEST START ====================

// bot.hears('🧩 Testni boshlash', async ctx => {
//   const id = String(ctx.from.id);

//   ensureUser(ctx.from);
//   await saveDb();

//   if (active.has(id)) {
//     const current = active.get(id);

//     return ctx.reply(
//       'Sizda allaqachon faol test bor. Uni yakunlang yoki to‘xtating.',
//       current.stage === 'running' && current.currentQuestion
//         ? answerKeyboard(current.currentQuestion)
//         : stopKeyboard()
//     );
//   }

//   active.set(id, { stage: 'count' });

//   await ctx.reply(
//     'Nechta savol ishlamoqchisiz?',
//     Markup.keyboard([
//       ['5 ta', '10 ta'],
//       ['15 ta', '20 ta'],
//       ['⬅️ Asosiy menyu']
//     ]).resize()
//   );
// });

// // ==================== QUESTION COUNT ====================

// bot.hears(['5 ta', '10 ta', '15 ta', '20 ta'], async ctx => {
//   const id = String(ctx.from.id);
//   const state = active.get(id);

//   if (!state || state.stage !== 'count') return;

//   state.count = parseInt(ctx.message.text, 10);
//   state.stage = 'difficulty';

//   await ctx.reply(
//     'Savollar darajasini tanlang:',
//     Markup.keyboard([
//       ['🟢 Oson', '🟡 O‘rtacha'],
//       ['🔴 Qiyin', '🎲 Aralash'],
//       ['⬅️ Asosiy menyu']
//     ]).resize()
//   );
// });

// // ==================== DIFFICULTY ====================

// const difficultyMap = {
//   '🟢 Oson': 'easy',
//   '🟡 O‘rtacha': 'medium',
//   '🔴 Qiyin': 'hard',
//   '🎲 Aralash': 'mixed'
// };

// bot.hears(Object.keys(difficultyMap), async ctx => {
//   const id = String(ctx.from.id);
//   const state = active.get(id);

//   if (!state || state.stage !== 'difficulty') return;

//   const difficulty = difficultyMap[ctx.message.text];

//   const pool = difficulty === 'mixed'
//     ? questions
//     : questions.filter(q => q.difficulty === difficulty);

//   if (pool.length < state.count) {
//     active.delete(id);

//     return ctx.reply(
//       'Tanlangan darajada yetarli savol mavjud emas.',
//       mainKeyboard()
//     );
//   }

//   const selected = shuffled(pool).slice(0, state.count);

//   active.set(id, {
//     stage: 'running',
//     questions: selected,
//     index: 0,
//     answers: [],
//     answeredCurrent: false
//   });

//   await sendQuestion(ctx, id);
// });

// // ==================== STOP TEST ====================

// bot.hears('⏹ Testni to‘xtatish', async ctx => {
//   const id = String(ctx.from.id);

//   if (!active.has(id)) {
//     return ctx.reply('Hozir faol test mavjud emas.', mainKeyboard());
//   }

//   clearTimer(id);
//   active.delete(id);

//   await ctx.reply(
//     'Test to‘xtatildi. Bu test uchun ball qo‘shilmadi.',
//     mainKeyboard()
//   );
// });

// // ==================== MAIN MENU ====================

// bot.hears('⬅️ Asosiy menyu', async ctx => {
//   const id = String(ctx.from.id);

//   clearTimer(id);
//   active.delete(id);

//   await ctx.reply('Asosiy menyu.', mainKeyboard());
// });

// // ==================== PROFILE ====================

// bot.hears('👤 Mening profilim', async ctx => {
//   const current = active.get(String(ctx.from.id));

//   if (current?.stage === 'running' && current.currentQuestion) {
//     return ctx.reply(
//       'Faol test tugagach profilingizni ko‘rishingiz mumkin.',
//       answerKeyboard(current.currentQuestion)
//     );
//   }

//   const user = ensureUser(ctx.from);

//   await saveDb();

//   const ranking = Object.values(db.users).sort(
//     (a, b) =>
//       (b.totalScore || 0) - (a.totalScore || 0) ||
//       a.registeredAt.localeCompare(b.registeredAt)
//   );

//   const place = ranking.findIndex(u => u.id === user.id) + 1;
//   const daily = user.dailyScores[tashkentDate()] || 0;

//   await ctx.reply(
//     `👤 Mening profilim\n\n` +
//     `Ism: ${user.name}\n\n` +
//     `🏆 Umumiy ball: ${user.totalScore}\n` +
//     `📅 Kunlik ball: ${daily}\n` +
//     `📍 O‘rin: ${place}`,
//     mainKeyboard()
//   );
// });

// // ==================== ANSWER HANDLING ====================

// bot.on('text', async (ctx, next) => {
//   const id = String(ctx.from.id);
//   const state = active.get(id);

//   if (!state || state.stage !== 'running') {
//     return next();
//   }

//   if (ctx.message.text === '⏹ Testni to‘xtatish') {
//     return next();
//   }

//   const q = state.currentQuestion;

//   if (!q || state.answeredCurrent) {
//     return next();
//   }

//   const optionIndex = q.options.indexOf(ctx.message.text);

//   if (optionIndex < 0) {
//     return next();
//   }

//   const now = Date.now();

//   if (now > state.questionDeadline) {
//     return next();
//   }

//   state.answeredCurrent = true;

//   clearTimer(id);

//   const correct = optionIndex === q.answer;
//   const elapsed = now - state.questionStartedAt;
//   const points = correct ? scoreFor(elapsed) : 0;

//   state.answers.push({
//     questionId: q.id,
//     correct,
//     score: points,
//     timedOut: false
//   });

//   const user = ensureUser(ctx.from);

//   recordAnswer(user, correct);

//   await saveDb();

//   await ctx.reply(
//     correct
//       ? `✅ To‘g‘ri! +${points} ball\n💡 ${q.explanation}`
//       : `❌ Noto‘g‘ri. To‘g‘ri javob: ${q.options[q.answer]}\n💡 ${q.explanation}`
//   );

//   state.index++;
//   state.answeredCurrent = false;

//   await sendQuestion(ctx, id);
// });

// // ==================== ADMIN ====================

// function isAdmin(ctx) {
//   return ADMIN_IDS.includes(String(ctx.from.id));
// }

// bot.command('admin', async ctx => {
//   if (!isAdmin(ctx)) {
//     return ctx.reply('⛔ Sizda admin panelga kirish huquqi yo‘q.');
//   }

//   await ctx.reply('🛠 Admin panel', adminKeyboard());
// });

// // ==================== STATISTICS ====================

// function statsText(scope = 'all') {
//   const users = Object.values(db.users);

//   // UMUMIY STATISTIKA
//   if (scope === 'all') {
//     const totalPoints = users.reduce(
//       (sum, user) => sum + (user.totalScore || 0), 0
//     );

//     const totalTests = users.reduce(
//       (sum, user) => sum + (user.completedTests || 0), 0
//     );

//     const totalAnswers = users.reduce(
//       (sum, user) => sum + (user.answers || 0), 0
//     );

//     const totalCorrect = users.reduce(
//       (sum, user) => sum + (user.correctAnswers || 0), 0
//     );

//     return `📊 UMUMIY STATISTIKA

// 👥 Jami foydalanuvchilar: ${users.length}

// 🏆 Jami to‘plangan ballar: ${totalPoints}

// 🏁 Yakunlangan testlar: ${totalTests}

// 📝 Jami javoblar: ${totalAnswers}

// ✅ To‘g‘ri javoblar: ${totalCorrect}

// ❌ Noto‘g‘ri javoblar: ${totalAnswers - totalCorrect}

// 🧩 Savollar bazasi: ${questions.length}`;
//   }

//   // KUNLIK STATISTIKA
//   if (scope === 'day') {
//     const today = tashkentDate();

//     const dailyPoints = users.reduce(
//       (sum, user) => sum + (user.dailyScores?.[today] || 0), 0
//     );

//     const dailyTests = users.reduce(
//       (sum, user) => sum + (user.dailyStats?.[today]?.tests || 0), 0
//     );

//     const dailyAnswers = users.reduce(
//       (sum, user) => sum + (user.dailyStats?.[today]?.answers || 0), 0
//     );

//     const dailyCorrect = users.reduce(
//       (sum, user) => sum + (user.dailyStats?.[today]?.correct || 0), 0
//     );

//     const activeUsers = users.filter(user => {
//       const stat = user.dailyStats?.[today];

//       return stat && (
//         stat.tests > 0 ||
//         stat.answers > 0
//       );
//     }).length;

//     return `📅 KUNLIK STATISTIKA

// 📆 Sana: ${today}

// 👥 Jami foydalanuvchilar: ${users.length}

// 🟢 Bugun faol foydalanuvchilar: ${activeUsers}

// ⭐ Bugungi ballar: ${dailyPoints}

// 🧩 Yakunlangan testlar: ${dailyTests}

// 📝 Javoblar soni: ${dailyAnswers}

// ✅ To‘g‘ri javoblar: ${dailyCorrect}

// ❌ Noto‘g‘ri javoblar: ${dailyAnswers - dailyCorrect}`;
//   }

//   // HAFTALIK STATISTIKA
//   if (scope === 'week') {
//     const start = weekStart();
//     const today = tashkentDate();

//     let weeklyPoints = 0;
//     let weeklyTests = 0;
//     let weeklyAnswers = 0;
//     let weeklyCorrect = 0;
//     let weeklyActiveUsers = 0;

//     for (const user of users) {
//       const scoreDays = Object.keys(user.dailyScores || {});
//       const statDays = Object.keys(user.dailyStats || {});

//       let userActive = false;

//       for (const day of scoreDays) {
//         if (day >= start && day <= today) {
//           weeklyPoints += user.dailyScores[day] || 0;
//         }
//       }

//       for (const day of statDays) {
//         if (day < start || day > today) continue;

//         const stat = user.dailyStats[day];

//         weeklyTests += stat.tests || 0;
//         weeklyAnswers += stat.answers || 0;
//         weeklyCorrect += stat.correct || 0;

//         if ((stat.tests || 0) > 0 || (stat.answers || 0) > 0) {
//           userActive = true;
//         }
//       }

//       if (userActive) weeklyActiveUsers++;
//     }

//     return `🗓 HAFTALIK STATISTIKA

// 📆 Davr: ${start} — ${today}

// 👥 Jami foydalanuvchilar: ${users.length}

// 🟢 Haftalik faol foydalanuvchilar: ${weeklyActiveUsers}

// ⭐ Haftalik to‘plangan ballar: ${weeklyPoints}

// 🧩 Yakunlangan testlar: ${weeklyTests}

// 📝 Javoblar soni: ${weeklyAnswers}

// ✅ To‘g‘ri javoblar: ${weeklyCorrect}

// ❌ Noto‘g‘ri javoblar: ${weeklyAnswers - weeklyCorrect}`;
//   }

//   return 'Statistika turi topilmadi.';
// }

// // ==================== ADMIN HANDLERS ====================

// bot.hears('📊 Umumiy statistika', async ctx => {
//   if (!isAdmin(ctx)) return;

//   await ctx.reply(statsText('all'), adminKeyboard());
// });

// bot.hears('📅 Kunlik statistika', async ctx => {
//   if (!isAdmin(ctx)) return;

//   await ctx.reply(statsText('day'), adminKeyboard());
// });

// bot.hears('🗓 Haftalik statistika', async ctx => {
//   if (!isAdmin(ctx)) return;

//   await ctx.reply(statsText('week'), adminKeyboard());
// });

// bot.hears('💾 Backup holati', async ctx => {
//   if (!isAdmin(ctx)) return;

//   const files = backupFiles();

//   await ctx.reply(
//     `💾 Backup holati\n\n` +
//     `Saqlangan backup: ${files.length}/30\n` +
//     `Oxirgi backup: ${files[0] || 'Hali mavjud emas'}`,
//     adminKeyboard()
//   );
// });

// bot.hears('💾 Hozir backup olish', async ctx => {
//   if (!isAdmin(ctx)) return;

//   const file = await createBackup('admin');

//   await ctx.reply(
//     file
//       ? `✅ Backup yaratildi: ${path.basename(file)}`
//       : '❌ Backup yaratilmadi. Terminal jurnalini tekshiring.',
//     adminKeyboard()
//   );
// });

// bot.hears('⬅️ Admin paneldan chiqish', async ctx => {
//   if (!isAdmin(ctx)) return;

//   await ctx.reply('Admin panel yopildi.', mainKeyboard());
// });

// // ==================== ERROR HANDLING ====================

// bot.catch((err, ctx) => {
//   console.error(
//     `Telegram update xatosi (${ctx.updateType}):`,
//     err
//   );
// });

// process.on('unhandledRejection', err => {
//   console.error('Kutilmagan Promise xatosi:', err);
// });

// process.on('uncaughtException', err => {
//   console.error('Kutilmagan xato:', err);
// });

// // ==================== START BOT ====================

// (async () => {
//   db.meta.createdAt ||= new Date().toISOString();

//   await saveDb();
//   await createBackup('startup');

//   await bot.launch();

//   console.log('Brain Storm Bot ishga tushdi.');

//   setInterval(() => {
//     createBackup('auto');
//   }, BACKUP_INTERVAL_MS).unref();
// })();

// // ==================== SHUTDOWN ====================

// async function shutdown(signal) {
//   console.log(`${signal}: bot to‘xtatilmoqda...`);

//   for (const id of timers.keys()) {
//     clearTimer(id);
//   }

//   try {
//     await saveDb();
//     await createBackup('shutdown');
//   } finally {
//     bot.stop(signal);
//     process.exit(0);
//   }
// }

// process.once('SIGINT', () => shutdown('SIGINT'));
// process.once('SIGTERM', () => shutdown('SIGTERM'));




'use strict';

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Telegraf, Markup } = require('telegraf');

// Brain Storm Bot — Node.js 18+ / Telegraf 4
const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_IDS = (process.env.ADMIN_IDS || '').split(',').map(x => x.trim()).filter(x => /^\d+$/.test(x));

if (!BOT_TOKEN) throw new Error('BOT_TOKEN .env faylida mavjud emas.');
if (!ADMIN_IDS.length) throw new Error('ADMIN_IDS .env faylida kamida bitta Telegram ID bo‘lishi kerak.');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(ROOT, 'backup');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const QUESTIONS_FILE = path.join(ROOT, 'question.json');
const TIME_LIMIT_MS = 30_000;
const BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
const TZ = 'Asia/Tashkent';

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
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
      throw new Error(`Savol ID yoki matni noto‘g‘ri/takrorlangan: ${q?.id}`);
    }

    if (!['easy', 'medium', 'hard'].includes(q.difficulty)) {
      throw new Error(`Savol darajasi noto‘g‘ri: ${q.id}`);
    }

    if (
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      q.options.some(x => typeof x !== 'string') ||
      new Set(q.options).size !== 4 ||
      !Number.isInteger(q.answer) ||
      q.answer < 0 ||
      q.answer > 3 ||
      typeof q.explanation !== 'string'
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
  throw new Error('data/data.json tuzilmasi noto‘g‘ri. Avval faylning backupini oling.');
}

db.meta ||= {};
db.rooms ||= {};
db.sessions ||= {};

const tashkentDate = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);

function weekStart(date = new Date()) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const get = t => p.find(x => x.type === t).value;
  const d = new Date(`${get('year')}-${get('month')}-${get('day')}T12:00:00+05:00`);

  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

let writeQueue = Promise.resolve();

function saveDb() {
  db.meta.updatedAt = new Date().toISOString();
  const payload = JSON.stringify(db, null, 2);

  writeQueue = writeQueue.then(async () => {
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, payload, 'utf8');
    await fs.promises.rename(tmp, DATA_FILE);
  }).catch(err => console.error('DB saqlash xatosi:', err));

  return writeQueue;
}

function ensureUser(from) {
  const id = String(from.id);
  const old = db.users[id];

  if (!old) {
    db.users[id] = {
      id,
      name: [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi',
      username: from.username || null,
      totalScore: 0,
      soloScore: 0,
      multiplayerScore: 0,
      dailyScores: {},
      dailyStats: {},
      completedTests: 0,
      answers: 0,
      correctAnswers: 0,
      usedQuestionIds: [],
      registeredAt: new Date().toISOString(),
      blocked: false
    };
  }

  const u = db.users[id];

  u.name = [from.first_name, from.last_name].filter(Boolean).join(' ') || u.name || 'Foydalanuvchi';
  u.username = from.username || null;

  if (!Number.isFinite(u.soloScore)) u.soloScore = Number(u.totalScore) || 0;
  if (!Number.isFinite(u.multiplayerScore)) u.multiplayerScore = 0;
  if (!Number.isFinite(u.totalScore)) u.totalScore = u.soloScore + u.multiplayerScore;

  u.dailyScores ||= {};
  u.dailyStats ||= {};
  u.completedTests ||= 0;
  u.answers ||= 0;
  u.correctAnswers ||= 0;
  u.usedQuestionIds ||= [];
  u.blocked ||= false;

  return u;
}

function recordAnswer(user, correct) {
  const day = tashkentDate();

  user.answers = (user.answers || 0) + 1;

  if (correct) user.correctAnswers = (user.correctAnswers || 0) + 1;

  user.dailyStats ||= {};
  user.dailyStats[day] ||= { tests: 0, answers: 0, correct: 0 };
  user.dailyStats[day].answers++;

  if (correct) user.dailyStats[day].correct++;
}

function scoreFor(ms) {
  return Math.max(1, 10 - Math.floor(Math.max(0, ms - 1) / 3000));
}

function shuffled(a) {
  const x = a.slice();

  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }

  return x;
}

const bot = new Telegraf(BOT_TOKEN);
const timers = new Map();

const mainKeyboard = () =>
  Markup.keyboard([
    ['🧠 Solo o‘yin'],
    ['👥 Do‘stlar bilan'],
    ['👤 Mening profilim']
  ]).resize();

const adminKeyboard = () =>
  Markup.keyboard([
    ['📊 Umumiy statistika', '📅 Kunlik statistika'],
    ['🗓 Haftalik statistika', '👥 Foydalanuvchilar'],
    ['🔎 Foydalanuvchini qidirish', '📣 Xabar yuborish'],
    ['💾 Backup holati', '💾 Hozir backup olish'],
    ['❓ Savollar holati', '⬅️ Admin paneldan chiqish']
  ]).resize();

const stopKeyboard = () =>
  Markup.keyboard([
    ['⏹ O‘yinni to‘xtatish'],
    ['⬅️ Asosiy menyu']
  ]).resize();

const difficultyMap = {
  '🟢 Oson': 'easy',
  '🟡 O‘rtacha': 'medium',
  '🔴 Qiyin': 'hard',
  '🎲 Aralash': 'mixed'
};

const diffKeyboard = () =>
  Markup.keyboard([
    ['🟢 Oson', '🟡 O‘rtacha'],
    ['🔴 Qiyin', '🎲 Aralash'],
    ['⬅️ Asosiy menyu']
  ]).resize();

const countKeyboard = () =>
  Markup.keyboard([
    ['5 ta', '10 ta'],
    ['15 ta', '20 ta'],
    ['⬅️ Asosiy menyu']
  ]).resize();

const isAdmin = ctx => ADMIN_IDS.includes(String(ctx.from?.id));
const isBlocked = ctx => !!db.users[String(ctx.from?.id)]?.blocked;

function clearTimer(key) {
  const t = timers.get(String(key));
  if (t) clearTimeout(t);
  timers.delete(String(key));
}

function rankOf(userId, mode = 'totalScore') {
  const arr = Object.values(db.users).sort(
    (a, b) => (Number(b[mode]) || 0) - (Number(a[mode]) || 0)
  );

  return arr.findIndex(u => String(u.id) === String(userId)) + 1;
}

function availableQuestions(user, difficulty, count) {
  const used = new Set(user.usedQuestionIds || []);

  const pool = questions.filter(
    q => (difficulty === 'mixed' || q.difficulty === difficulty) && !used.has(q.id)
  );

  return pool.length >= count ? shuffled(pool).slice(0, count) : null;
}

// SOLO

async function sendSoloQuestion(userId) {
  userId = String(userId);

  const s = db.sessions[userId];
  if (!s || s.type !== 'solo') return;

  if (s.index >= s.questions.length) return finishSolo(userId);

  clearTimer(`solo:${userId}`);

  const q = s.questions[s.index];

  s.currentQuestionId = q.id;
  s.startedAt = Date.now();
  s.deadline = s.startedAt + TIME_LIMIT_MS;
  s.answered = false;

  await bot.telegram.sendMessage(
    userId,
    `🧠 Savol ${s.index + 1}/${s.questions.length}\n⏳ 30 soniya\n\n${q.question}`,
    Markup.keyboard([
      [q.options[0], q.options[1]],
      [q.options[2], q.options[3]],
      ['⏹ O‘yinni to‘xtatish']
    ]).resize()
  );

  const expected = s.startedAt;

  timers.set(`solo:${userId}`, setTimeout(async () => {
    const latest = db.sessions[userId];

    if (!latest || latest.startedAt !== expected || latest.answered) return;

    latest.answered = true;
    latest.answers.push({
      questionId: q.id,
      correct: false,
      score: 0,
      timedOut: true
    });

    recordAnswer(db.users[userId], false);
    latest.index++;

    await saveDb();

    await bot.telegram.sendMessage(
      userId,
      `⌛ Vaqt tugadi!\nTo‘g‘ri javob: ${q.options[q.answer]}\n💡 ${q.explanation}`
    );

    await sendSoloQuestion(userId);
  }, TIME_LIMIT_MS));

  await saveDb();
}

async function finishSolo(userId) {
  userId = String(userId);

  clearTimer(`solo:${userId}`);

  const s = db.sessions[userId];
  if (!s) return;

  delete db.sessions[userId];

  const u = db.users[userId];
  const correct = s.answers.filter(a => a.correct).length;
  const gained = s.answers.reduce((n, a) => n + a.score, 0);
  const day = tashkentDate();

  u.soloScore = (u.soloScore || 0) + gained;
  u.totalScore = (u.soloScore || 0) + (u.multiplayerScore || 0);
  u.completedTests = (u.completedTests || 0) + 1;

  u.dailyScores[day] = (u.dailyScores[day] || 0) + gained;
  u.dailyStats[day] ||= { tests: 0, answers: 0, correct: 0 };
  u.dailyStats[day].tests++;

  await saveDb();

  await bot.telegram.sendMessage(
    userId,
    `🏁 Solo o‘yin yakunlandi!\n\n🧩 Savollar: ${s.questions.length}\n✅ To‘g‘ri: ${correct}\n❌ Noto‘g‘ri/vaqt tugadi: ${s.answers.length - correct}\n⭐ O‘yin ballari: ${gained}\n🏆 Solo ball: ${u.soloScore}\n🌟 Jami ball: ${u.totalScore}\n📍 Umumiy reyting: ${rankOf(userId)}`,
    mainKeyboard()
  );
}

async function startSolo(ctx, count, difficulty) {
  const id = String(ctx.from.id);
  const u = ensureUser(ctx.from);

  if (
    db.sessions[id] ||
    Object.values(db.rooms).some(r => r.players?.includes(id) && r.status === 'running')
  ) {
    return ctx.reply('Sizda faol o‘yin mavjud. Avval uni yakunlang.');
  }

  const selected = availableQuestions(u, difficulty, count);

  if (!selected) {
    return ctx.reply(
      'Bu darajada siz hali ishlamagan savollar yetarli emas. Boshqa daraja yoki kamroq savol tanlang.',
      mainKeyboard()
    );
  }

  for (const q of selected) {
    if (!u.usedQuestionIds.includes(q.id)) u.usedQuestionIds.push(q.id);
  }

  db.sessions[id] = {
    type: 'solo',
    stage: 'running',
    questions: selected,
    index: 0,
    answers: [],
    answered: false
  };

  await saveDb();
  await sendSoloQuestion(id);
}

// MULTIPLAYER

function roomForPlayer(id) {
  return Object.values(db.rooms).find(
    r => r.players.includes(String(id)) && ['waiting', 'running'].includes(r.status)
  );
}

async function roomMessage(room, text) {
  for (const id of room.players) {
    try {
      await bot.telegram.sendMessage(id, text);
    } catch (e) {
      console.error('Room xabar xatosi:', e.message);
    }
  }
}

function roomCode() {
  let c;

  do {
    c = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (db.rooms[c]);

  return c;
}

async function sendRoomQuestion(code) {
  const r = db.rooms[code];

  if (!r || r.status !== 'running') return;

  clearTimer(`room:${code}`);

  if (r.index >= r.questions.length) return finishRoom(code);

  const q = r.questions[r.index];

  r.currentQuestionId = q.id;
  r.startedAt = Date.now();
  r.deadline = r.startedAt + TIME_LIMIT_MS;
  r.answers ||= {};
  r.answers[q.id] ||= {};

  await saveDb();

  for (const id of r.players) {
    const kb = Markup.keyboard([
      [q.options[0], q.options[1]],
      [q.options[2], q.options[3]],
      ['⏹ O‘yinni to‘xtatish']
    ]).resize();

    try {
      await bot.telegram.sendMessage(
        id,
        `👥 Xona ${code}\nSavol ${r.index + 1}/${r.questions.length}\n⏳ 30 soniya\n\n${q.question}`,
        kb
      );
    } catch (e) {
      console.error(e.message);
    }
  }

  const expected = r.startedAt;

  timers.set(`room:${code}`, setTimeout(async () => {
    const room = db.rooms[code];

    if (!room || room.status !== 'running' || room.startedAt !== expected) return;

    const qq = room.questions[room.index];
    room.answers[qq.id] ||= {};

    for (const pid of room.players) {
      if (!room.answers[qq.id][pid]) {
        room.answers[qq.id][pid] = {
          correct: false,
          score: 0,
          timedOut: true
        };

        recordAnswer(db.users[pid], false);
      }
    }

    room.index++;

    await saveDb();

    await roomMessage(
      room,
      `⌛ Vaqt tugadi. To‘g‘ri javob: ${qq.options[qq.answer]}\n💡 ${qq.explanation}`
    );

    await sendRoomQuestion(code);
  }, TIME_LIMIT_MS));
}

async function finishRoom(code) {
  clearTimer(`room:${code}`);

  const r = db.rooms[code];
  if (!r || r.status !== 'running') return;

  r.status = 'finished';

  const rows = r.players.map(id => ({
    id,
    name: db.users[id]?.name || id,
    score: r.scores[id] || 0,
    correct: r.correct[id] || 0
  })).sort((a, b) => b.score - a.score || b.correct - a.correct);

  for (const row of rows) {
    const u = db.users[row.id];

    u.multiplayerScore = (u.multiplayerScore || 0) + row.score;
    u.totalScore = (u.soloScore || 0) + u.multiplayerScore;
    u.completedTests = (u.completedTests || 0) + 1;

    const day = tashkentDate();

    u.dailyScores[day] = (u.dailyScores[day] || 0) + row.score;
    u.dailyStats[day] ||= { tests: 0, answers: 0, correct: 0 };
    u.dailyStats[day].tests++;
  }

  await saveDb();

  const board = rows.map(
    (x, i) => `${i + 1}. ${x.name} — ${x.score} ball (${x.correct} to‘g‘ri)`
  ).join('\n');

  await roomMessage(
    r,
    `🏁 Xona ${code} yakunlandi!\n\n${board}\n\nBu faqat ushbu o‘yin natijasi. Shaxsiy profillar boshqalarga ko‘rsatilmaydi.`
  );

  for (const id of r.players) {
    try {
      await bot.telegram.sendMessage(id, 'Asosiy menyu', mainKeyboard());
    } catch {}
  }
}

async function beginRoom(code) {
  const r = db.rooms[code];

  if (!r || r.status !== 'waiting') return;

  if (r.players.length < 2) {
    return bot.telegram.sendMessage(r.owner, 'Boshlash uchun kamida 2 o‘yinchi kerak.');
  }

  const count = r.count || 10;

  const usedByRoom = new Set(
    r.players.flatMap(id => db.users[id]?.usedQuestionIds || [])
  );

  const usedPool = questions.filter(
    q => (r.difficulty === 'mixed' || q.difficulty === r.difficulty) && !usedByRoom.has(q.id)
  );

  if (usedPool.length < count) {
    return roomMessage(
      r,
      'Ishtirokchilarning ishlatilmagan savollari yetarli emas. Boshqa daraja tanlang yoki yangi xona yarating.'
    );
  }

  r.questions = shuffled(usedPool).slice(0, count);

  for (const id of r.players) {
    const u = db.users[id];
    u.usedQuestionIds ||= [];

    for (const q of r.questions) {
      if (!u.usedQuestionIds.includes(q.id)) u.usedQuestionIds.push(q.id);
    }
  }

  r.index = 0;
  r.status = 'running';
  r.scores = {};
  r.correct = {};
  r.answers = {};

  for (const id of r.players) {
    r.scores[id] = 0;
    r.correct[id] = 0;
  }

  await saveDb();

  await roomMessage(r, `🎮 O‘yin boshlandi! Xona: ${code}\nBarchaga bir xil savollar beriladi.`);

  await sendRoomQuestion(code);
}

// STATISTICS AND BACKUP

function statsText(scope = 'all') {
  const users = Object.values(db.users);
  const today = tashkentDate();

  if (scope === 'all') {
    return `📊 UMUMIY STATISTIKA\n\n👥 Foydalanuvchilar: ${users.length}\n🏆 Jami ball: ${users.reduce((s, u) => s + (u.totalScore || 0), 0)}\n🧠 Yakunlangan o‘yinlar: ${users.reduce((s, u) => s + (u.completedTests || 0), 0)}\n📝 Javoblar: ${users.reduce((s, u) => s + (u.answers || 0), 0)}\n❓ Savollar bazasi: ${questions.length}`;
  }

  const start = scope === 'day' ? today : weekStart();

  let active = 0;
  let points = 0;
  let tests = 0;
  let answers = 0;
  let correct = 0;

  for (const u of users) {
    let ua = false;

    for (const [d, v] of Object.entries(u.dailyStats || {})) {
      if (d >= start && d <= today) {
        tests += v.tests || 0;
        answers += v.answers || 0;
        correct += v.correct || 0;

        if ((v.tests || 0) + (v.answers || 0) > 0) ua = true;
      }
    }

    for (const [d, v] of Object.entries(u.dailyScores || {})) {
      if (d >= start && d <= today) points += v || 0;
    }

    if (ua) active++;
  }

  return `${scope === 'day' ? '📅 KUNLIK' : '🗓 HAFTALIK'} STATISTIKA\n\n📆 ${start} — ${today}\n👥 Ro‘yxatdan o‘tganlar: ${users.length}\n🟢 Faol: ${active}\n⭐ Ball: ${points}\n🎮 O‘yinlar: ${tests}\n📝 Javoblar: ${answers}\n✅ To‘g‘ri: ${correct}\n❌ Noto‘g‘ri: ${answers - correct}`;
}

async function createBackup(reason = 'manual') {
  try {
    await writeQueue;

    if (!fs.existsSync(DATA_FILE)) await saveDb();

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(BACKUP_DIR, `backup-${stamp}-${reason}.json`);

    await fs.promises.copyFile(DATA_FILE, file);

    const list = (await fs.promises.readdir(BACKUP_DIR))
      .filter(x => x.endsWith('.json'))
      .sort()
      .reverse();

    for (const f of list.slice(30)) {
      await fs.promises.unlink(path.join(BACKUP_DIR, f));
    }

    return file;
  } catch (e) {
    console.error('Backup xatosi:', e);
    return null;
  }
}

// MIDDLEWARE AND USER COMMANDS

bot.use(async (ctx, next) => {
  if (ctx.from && !isAdmin(ctx)) {
    const u = ensureUser(ctx.from);

    if (u.blocked) {
      return ctx.reply('⛔ Hisobingiz administrator tomonidan vaqtincha bloklangan.');
    }
  }

  return next();
});

bot.start(async ctx => {
  ensureUser(ctx.from);
  await saveDb();

  const id = String(ctx.from.id);
  const s = db.sessions[id];

  if (s?.type === 'solo' && s.stage === 'running') {
    const q = s.questions[s.index];

    if (q) {
      s.startedAt = Date.now();
      s.deadline = s.startedAt + TIME_LIMIT_MS;
      s.answered = false;

      await saveDb();
      return sendSoloQuestion(id);
    }
  }

  const r = roomForPlayer(id);

  if (r?.status === 'running') {
    return ctx.reply(`Siz ${r.code} xonasidagi o‘yindasiz.`, stopKeyboard());
  }

  await ctx.reply(
    `🧠 Brain Storm Bot\nSalom, ${ctx.from.first_name || 'foydalanuvchi'}!`,
    mainKeyboard()
  );
});

bot.hears('🧠 Solo o‘yin', async ctx => {
  const id = String(ctx.from.id);

  if (db.sessions[id] || roomForPlayer(id)?.status === 'running') {
    return ctx.reply('Sizda faol o‘yin bor.');
  }

  db.sessions[id] = { type: 'setup', stage: 'count' };

  await saveDb();
  await ctx.reply('Nechta savol ishlaysiz?', countKeyboard());
});

bot.hears(['5 ta', '10 ta', '15 ta', '20 ta'], async ctx => {
  const id = String(ctx.from.id);
  const s = db.sessions[id];
  const r = roomForPlayer(id);

  if (s?.type === 'setup' && s.stage === 'count') {
    s.count = Number.parseInt(ctx.message.text, 10);
    s.stage = 'difficulty';

    await saveDb();

    return ctx.reply('Savollar darajasini tanlang:', diffKeyboard());
  }

  if (r?.owner === id && r.status === 'waiting' && r.stage === 'count') {
    r.count = Number.parseInt(ctx.message.text, 10);
    r.stage = 'ready';

    await saveDb();

    return ctx.reply(
      `Xona ${r.code}: ${r.players.length}/10 ishtirokchi. Do‘stlaringiz qo‘shilgach, “▶️ O‘yinni boshlash”ni bosing.`,
      Markup.keyboard([
        ['▶️ O‘yinni boshlash'],
        ['⬅️ Asosiy menyu']
      ]).resize()
    );
  }
});

bot.hears(Object.keys(difficultyMap), async ctx => {
  const id = String(ctx.from.id);
  const s = db.sessions[id];
  const d = difficultyMap[ctx.message.text];

  if (s?.type === 'setup' && s.stage === 'difficulty') {
    return startSolo(ctx, s.count, d);
  }

  const r = roomForPlayer(id);

  if (r?.owner === id && r.status === 'waiting' && r.stage === 'difficulty') {
    r.difficulty = d;
    r.stage = 'count';

    await saveDb();

    return ctx.reply('Xona uchun savollar sonini tanlang:', countKeyboard());
  }
});

bot.hears('👥 Do‘stlar bilan', async ctx => {
  const id = String(ctx.from.id);

  if (db.sessions[id] || roomForPlayer(id)) {
    return ctx.reply('Avval joriy o‘yinni yakunlang.');
  }

  await ctx.reply(
    'Multiplayer: xona yaratish yoki kod orqali qo‘shilish.',
    Markup.keyboard([
      ['➕ Xona yaratish', '🔑 Xonaga qo‘shilish'],
      ['⬅️ Asosiy menyu']
    ]).resize()
  );
});

bot.hears('➕ Xona yaratish', async ctx => {
  const id = String(ctx.from.id);

  if (db.sessions[id] || roomForPlayer(id)) {
    return ctx.reply('Sizda faol o‘yin mavjud.');
  }

  const code = roomCode();

  db.rooms[code] = {
    code,
    owner: id,
    players: [id],
    status: 'waiting',
    stage: 'difficulty',
    createdAt: new Date().toISOString(),
    count: 10
  };

  await saveDb();

  await ctx.reply(
    `✅ Xona yaratildi!\n🔑 Kod: ${code}\n\nAvval savollar darajasini tanlang. Keyin do‘stlaringiz kod orqali qo‘shilishi mumkin.`,
    diffKeyboard()
  );
});

bot.hears('🔑 Xonaga qo‘shilish', async ctx => {
  db.meta.pendingJoin ||= {};
  db.meta.pendingJoin[String(ctx.from.id)] = true;

  await saveDb();

  await ctx.reply('Xona kodini yuboring (masalan: A1B2C3).');
});

bot.hears('⬅️ Asosiy menyu', async ctx => {
  const id = String(ctx.from.id);

  if (db.sessions[id]?.type === 'setup') {
    delete db.sessions[id];
  }

  await saveDb();
  await ctx.reply('Asosiy menyu.', mainKeyboard());
});

bot.hears('⏹ O‘yinni to‘xtatish', async ctx => {
  const id = String(ctx.from.id);

  if (db.sessions[id]) {
    clearTimer(`solo:${id}`);
    delete db.sessions[id];

    await saveDb();

    return ctx.reply('Solo o‘yin to‘xtatildi. Ball berilmadi.', mainKeyboard());
  }

  const r = roomForPlayer(id);

  if (r?.status === 'running') {
    return ctx.reply(
      'Multiplayer o‘yini boshlanganidan keyin uni bir kishi to‘xtata olmaydi. Javob bermasangiz vaqt tugagach davom etadi.'
    );
  }

  return ctx.reply('Faol o‘yin yo‘q.', mainKeyboard());
});

bot.hears('👤 Mening profilim', async ctx => {
  const u = ensureUser(ctx.from);

  await saveDb();

  const day = tashkentDate();

  await ctx.reply(
    `👤 Mening profilim\n\n${u.name}\n🧠 Solo ball: ${u.soloScore}\n👥 Multiplayer ball: ${u.multiplayerScore}\n🏆 Jami ball: ${u.totalScore}\n🎮 Yakunlangan o‘yinlar: ${u.completedTests}\n📝 Javoblar: ${u.answers}\n✅ To‘g‘ri javoblar: ${u.correctAnswers}\n📅 Bugungi ball: ${u.dailyScores[day] || 0}\n📍 Reyting: ${rankOf(u.id)}`,
    mainKeyboard()
  );
});

// TEXT ANSWERS AND ROOM JOIN

bot.on('text', async (ctx, next) => {
  const id = String(ctx.from.id);
  const text = ctx.message.text;

  if (db.meta.pendingJoin?.[id] && /^[A-F0-9]{6}$/i.test(text)) {
    delete db.meta.pendingJoin[id];

    const r = db.rooms[text.toUpperCase()];

    if (!r || r.status !== 'waiting') {
      return ctx.reply('Bunday faol xona topilmadi.');
    }

    if (r.players.includes(id)) {
      return ctx.reply('Siz bu xonadasiz.');
    }

    if (r.players.length >= 10) {
      return ctx.reply('Xona to‘la (maksimum 10 o‘yinchi).');
    }

    if (db.sessions[id] || roomForPlayer(id)) {
      return ctx.reply('Avval boshqa o‘yinni yakunlang.');
    }

    r.players.push(id);

    await saveDb();

    await roomMessage(
      r,
      `👤 ${db.users[id]?.name || ctx.from.first_name} xonaga qo‘shildi. Ishtirokchilar: ${r.players.length}/10`
    );

    return ctx.reply(
      `Xonaga qo‘shildingiz: ${r.code}. Xona egasi o‘yinni boshlaydi.`,
      Markup.keyboard([
        ['▶️ O‘yinni boshlash'],
        ['⬅️ Asosiy menyu']
      ]).resize()
    );
  }

  const s = db.sessions[id];

  if (s?.type === 'solo' && s.stage === 'running' && !s.answered) {
    const q = s.questions[s.index];

    if (!q || q.id !== s.currentQuestionId) return;

    const oi = q.options.indexOf(text);

    if (oi < 0) return next();
    if (Date.now() > s.deadline) return;

    s.answered = true;

    clearTimer(`solo:${id}`);

    const correct = oi === q.answer;
    const pts = correct ? scoreFor(Date.now() - s.startedAt) : 0;

    s.answers.push({
      questionId: q.id,
      correct,
      score: pts,
      timedOut: false
    });

    recordAnswer(db.users[id], correct);

    s.index++;

    await saveDb();

    await ctx.reply(
      correct
        ? `✅ To‘g‘ri! +${pts} ball\n💡 ${q.explanation}`
        : `❌ Noto‘g‘ri. Javob: ${q.options[q.answer]}\n💡 ${q.explanation}`
    );

    return sendSoloQuestion(id);
  }

  const r = roomForPlayer(id);

  if (r?.status === 'running') {
    const q = r.questions[r.index];

    if (!q || r.answers[q.id]?.[id] || Date.now() > r.deadline) return;

    const oi = q.options.indexOf(text);

    if (oi < 0) return next();

    const correct = oi === q.answer;
    const pts = correct ? scoreFor(Date.now() - r.startedAt) : 0;

    r.answers[q.id][id] = {
      correct,
      score: pts,
      timedOut: false
    };

    r.scores[id] = (r.scores[id] || 0) + pts;

    if (correct) {
      r.correct[id] = (r.correct[id] || 0) + 1;
    }

    recordAnswer(db.users[id], correct);

    await saveDb();

    await ctx.reply(correct ? `✅ To‘g‘ri! +${pts} ball` : '❌ Noto‘g‘ri javob.');

    if (r.players.every(pid => r.answers[q.id]?.[pid])) {
      clearTimer(`room:${r.code}`);

      r.index++;

      await roomMessage(
        r,
        `Barcha javob berdi. To‘g‘ri javob: ${q.options[q.answer]}\n💡 ${q.explanation}`
      );

      await sendRoomQuestion(r.code);
    }

    return;
  }

  return next();
});

bot.hears('▶️ O‘yinni boshlash', async ctx => {
  const r = roomForPlayer(String(ctx.from.id));

  if (!r || r.owner !== String(ctx.from.id)) {
    return ctx.reply('Faqat xona egasi o‘yinni boshlashi mumkin.');
  }

  if (r.stage !== 'ready') {
    return ctx.reply('Avval xona sozlamalarini tugating.');
  }

  await beginRoom(r.code);
});

// ADMIN PANEL

bot.command('admin', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('⛔ Ruxsat yo‘q.');

  await ctx.reply('🛠 Admin panel', adminKeyboard());
});

bot.hears('📊 Umumiy statistika', async ctx => {
  if (isAdmin(ctx)) await ctx.reply(statsText('all'), adminKeyboard());
});

bot.hears('📅 Kunlik statistika', async ctx => {
  if (isAdmin(ctx)) await ctx.reply(statsText('day'), adminKeyboard());
});

bot.hears('🗓 Haftalik statistika', async ctx => {
  if (isAdmin(ctx)) await ctx.reply(statsText('week'), adminKeyboard());
});

bot.hears('👥 Foydalanuvchilar', async ctx => {
  if (!isAdmin(ctx)) return;

  const list = Object.values(db.users).sort(
    (a, b) => Date.parse(b.registeredAt || 0) - Date.parse(a.registeredAt || 0)
  );

  const page = list.slice(0, 15).map(
    (u, i) => `${i + 1}. ${u.name} | ID: ${u.id} | @${u.username || 'yo‘q'} | ${u.totalScore || 0} ball${u.blocked ? ' | BLOK' : ''}`
  ).join('\n');

  await ctx.reply(
    `👥 Foydalanuvchilar: ${list.length}\n\n${page || 'Hozircha foydalanuvchi yo‘q'}\n\nBatafsil: /user TELEGRAM_ID`,
    adminKeyboard()
  );
});

bot.hears('🔎 Foydalanuvchini qidirish', async ctx => {
  if (!isAdmin(ctx)) return;

  db.meta.adminAction = 'search';

  await ctx.reply('Foydalanuvchi ismi yoki Telegram ID sini yuboring.');
});

bot.hears('📣 Xabar yuborish', async ctx => {
  if (!isAdmin(ctx)) return;

  db.meta.adminAction = 'broadcast';

  await ctx.reply('Barcha foydalanuvchilarga yuboriladigan xabar matnini yuboring. Bekor qilish: /cancel');
});

bot.command('cancel', async ctx => {
  if (isAdmin(ctx)) {
    delete db.meta.adminAction;

    await saveDb();

    await ctx.reply('Amal bekor qilindi.', adminKeyboard());
  }
});

bot.command('user', async ctx => {
  if (!isAdmin(ctx)) return;

  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();
  const u = db.users[id];

  if (!u) return ctx.reply('Foydalanuvchi topilmadi.');

  await ctx.reply(
    `👤 ${u.name}\nID: ${u.id}\nUsername: @${u.username || 'yo‘q'}\nRo‘yxatdan o‘tgan: ${u.registeredAt}\nJami: ${u.totalScore}\nSolo: ${u.soloScore}\nMultiplayer: ${u.multiplayerScore}\nTestlar: ${u.completedTests}\nJavoblar: ${u.answers}\nHolat: ${u.blocked ? 'Bloklangan' : 'Faol'}\n\nBuyruqlar:\n/block ${id}\n/unblock ${id}\n/score ${id} +10 yoki /score ${id} -10`
  );
});

bot.command('block', async ctx => {
  if (!isAdmin(ctx)) return;

  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();

  if (!db.users[id]) return ctx.reply('Foydalanuvchi topilmadi.');

  db.users[id].blocked = true;

  await saveDb();

  await ctx.reply('Foydalanuvchi bloklandi.');
});

bot.command('unblock', async ctx => {
  if (!isAdmin(ctx)) return;

  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();

  if (!db.users[id]) return ctx.reply('Foydalanuvchi topilmadi.');

  db.users[id].blocked = false;

  await saveDb();

  await ctx.reply('Blokdan chiqarildi.');
});

bot.command('score', async ctx => {
  if (!isAdmin(ctx)) return;

  const [, id, deltaRaw] = ctx.message.text.trim().split(/\s+/);
  const delta = Number(deltaRaw);

  if (!db.users[id] || !Number.isInteger(delta)) {
    return ctx.reply('Format: /score TELEGRAM_ID +10');
  }

  const u = db.users[id];

  u.soloScore = Math.max(0, (u.soloScore || 0) + delta);
  u.totalScore = u.soloScore + (u.multiplayerScore || 0);

  await saveDb();

  await ctx.reply(`Yangi jami ball: ${u.totalScore}`);
});

bot.hears('❓ Savollar holati', async ctx => {
  if (isAdmin(ctx)) {
    await ctx.reply(
      `Savollar: ${questions.length}\nEasy: ${questions.filter(q => q.difficulty === 'easy').length}\nMedium: ${questions.filter(q => q.difficulty === 'medium').length}\nHard: ${questions.filter(q => q.difficulty === 'hard').length}\nSavollar question.json faylidan o‘qiladi; ushbu panel faylni avtomatik tahrirlamaydi.`,
      adminKeyboard()
    );
  }
});

bot.hears('💾 Backup holati', async ctx => {
  if (!isAdmin(ctx)) return;

  const files = fs.readdirSync(BACKUP_DIR)
    .filter(x => x.endsWith('.json'))
    .sort()
    .reverse();

  await ctx.reply(
    `💾 Backup: ${files.length}/30\nOxirgisi: ${files[0] || 'mavjud emas'}`,
    adminKeyboard()
  );
});

bot.hears('💾 Hozir backup olish', async ctx => {
  if (!isAdmin(ctx)) return;

  const f = await createBackup('admin');

  await ctx.reply(
    f ? `✅ Backup yaratildi: ${path.basename(f)}` : '❌ Backup yaratilmadi.',
    adminKeyboard()
  );
});

bot.hears('⬅️ Admin paneldan chiqish', async ctx => {
  if (isAdmin(ctx)) {
    await ctx.reply('Admin panel yopildi.', mainKeyboard());
  }
});

// ADMIN TEXT INPUT

bot.on('text', async (ctx, next) => {
  if (!isAdmin(ctx)) return next();

  const action = db.meta.adminAction;
  const value = ctx.message.text;

  if (action === 'search' && !value.startsWith('/')) {
    delete db.meta.adminAction;

    const matches = Object.values(db.users)
      .filter(u =>
        String(u.id).includes(value) ||
        u.name.toLowerCase().includes(value.toLowerCase())
      )
      .slice(0, 20);

    await saveDb();

    return ctx.reply(
      matches.length
        ? matches.map(u => `${u.name} | ${u.id} | ${u.totalScore} ball`).join('\n')
        : 'Mos foydalanuvchi topilmadi.',
      adminKeyboard()
    );
  }

  if (action === 'broadcast' && !value.startsWith('/')) {
    delete db.meta.adminAction;

    await saveDb();

    let ok = 0;
    let fail = 0;

    for (const u of Object.values(db.users)) {
      try {
        await bot.telegram.sendMessage(
          u.id,
          `📢 Administrator xabari:\n\n${value}`
        );

        ok++;
      } catch {
        fail++;
      }
    }

    return ctx.reply(
      `Yuborildi: ${ok}\nYetkazilmadi: ${fail}`,
      adminKeyboard()
    );
  }

  return next();
});

// RESTORE AND START

bot.catch((err, ctx) =>
  console.error(`Telegram update xatosi (${ctx.updateType}):`, err)
);

process.on('unhandledRejection', e =>
  console.error('Unhandled rejection:', e)
);

async function restoreSessions() {
  for (const [id, s] of Object.entries(db.sessions)) {
    if (s.type === 'solo' && s.stage === 'running' && s.questions?.length) {
      s.startedAt = Date.now();
      s.deadline = s.startedAt + TIME_LIMIT_MS;
      s.answered = false;

      await sendSoloQuestion(id);
    } else if (s.type === 'setup') {
      delete db.sessions[id];
    }
  }

  for (const [code, r] of Object.entries(db.rooms)) {
    if (r.status === 'running') {
      r.startedAt = Date.now();
      r.deadline = r.startedAt + TIME_LIMIT_MS;
      r.answers ||= {};

      await sendRoomQuestion(code);
    }
  }

  await saveDb();
}

(async () => {
  // Non-destructive migration for existing records.
  for (const u of Object.values(db.users)) {
    if (!Number.isFinite(u.soloScore)) {
      u.soloScore = Number(u.totalScore) || 0;
    }

    if (!Number.isFinite(u.multiplayerScore)) {
      u.multiplayerScore = 0;
    }

    u.totalScore = u.soloScore + u.multiplayerScore;
    u.usedQuestionIds ||= [];
    u.blocked ||= false;
  }

  await saveDb();
  await createBackup('startup');
  await bot.launch();
  await restoreSessions();

  console.log('Brain Storm Bot ishga tushdi.');

  setInterval(
    () => createBackup('auto'),
    BACKUP_INTERVAL_MS
  ).unref();
})().catch(err => {
  console.error('Botni ishga tushirishda xato:', err);
  process.exit(1);
});

async function shutdown(signal) {
  console.log(`${signal}: bot to‘xtatilmoqda...`);

  for (const k of timers.keys()) {
    clearTimer(k);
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