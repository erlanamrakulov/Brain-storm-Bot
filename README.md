# Brain Storm Bot

O‘zbek tilidagi mantiqiy fikrlash Telegram boti. Node.js 18+, Telegraf va JSON fayl omboridan foydalanadi.

## O‘rnatish

1. Node.js 18 yoki undan yuqori versiyasini o‘rnating.
2. Ushbu papkada terminal oching.
3. `npm install` buyrug‘ini bajaring.
4. `.env.example` faylidan nusxa olib `.env` nomlang.
5. `.env` ichiga BotFather bergan token va admin Telegram raqamli ID sini kiriting:

```env
BOT_TOKEN=123456:ABC...
ADMIN_ID=123456789
```

6. `npm start` yoki `node bot.js` bilan ishga tushiring.

## Funksiyalar

- 5, 10, 15 yoki 20 savollik test.
- Oson, o‘rtacha, qiyin va aralash darajalar.
- Har savolga server tomonidan boshqariladigan 30 soniya.
- To‘g‘ri javob tezligiga qarab 0–10 ball.
- Profil, kunlik ball va umumiy reyting.
- `/admin` orqali ID bilan himoyalangan statistika va backup boshqaruvi.
- JSON ma’lumotlarni vaqtinchalik faylga yozib, atomik almashtirish.
- Har 6 soatda, ishga tushganda, to‘xtashda va admin so‘rovi bilan backup; eng oxirgi 30 tasi saqlanadi.

## Fayllar

- `bot.js` — bot logikasi.
- `question.json` — 2000 ta savol.
- `data/data.json` — foydalanuvchi statistikasi.
- `backup/` — avtomatik backup fayllari.

## Muhim eslatmalar

- Faol test sessiyalari xotirada yuritiladi; bot qayta ishga tushsa faol test davom etmaydi. Foydalanuvchi profili va yig‘ilgan statistikasi JSON faylda saqlanadi.
- Savollar javob indekslari va format bo‘yicha ishga tushishda tekshiriladi.
- `data/data.json` ni qo‘lda tahrirlashdan oldin backup oling.
- Botni uzluksiz ishlatish uchun kompyuter yoki server o‘chiq bo‘lmasligi kerak.
