# AiOffice

Brauzerdə 3D ofis: masa arxasında oturan altı AI işçi. Yanına gedib danışırsan və ya tapşırıq verirsən. Hər işçinin ayrıca söhbəti var; başqası ilə danışanda da işləməyə davam edir. Pulsuz Google Gemini modelləri ilə işləyir.

## Öz kompüterində başlatmaq

Node.js 22.15 və ya daha yeni versiya lazımdır.

1. [Google AI Studio](https://aistudio.google.com/apikey) səhifəsində pulsuz açar yaradın.
2. `.env.example` faylını `.env` adı ilə köçürün və açarı `GEMINI_API_KEY=` sətrinə yazın.
3. `npm install`, sonra `npm start`. Ünvan: http://localhost:5180

Kod üzərində işləyəndə `npm run dev`, testlər üçün `npm test`.

## Vercel-də paylaşmaq

1. `npx vercel login`, sonra layihə qovluğunda `npx vercel`. Suallara standart cavab kifayətdir.
2. `npx vercel env add GEMINI_API_KEY production` yazıb açarı yapışdırın.
3. `npx vercel --prod`. Verilən ünvanı paylaşın.

Açar yalnız serverdə qalır, ziyarətçilərə görünmür. Açarı ödəniş qoşulmamış ayrıca Google layihəsində yaradın: onda limit dolanda sadəcə dayanır, pul çıxmır.

## Bilmək lazımdır

- Ortaq açarın pulsuz limiti bütün ziyarətçilər arasında bölünür. Limit dolanda ziyarətçi "Gemini açarı" düyməsi ilə öz pulsuz açarını əlavə edə bilər.
- Söhbətlər və fayllar ziyarətçinin öz brauzerində saxlanır. Tab bağlananda işləyən tapşırıq dayanır.
- Pulsuz rejimdə Google yazışmaları öz xidmətlərini təkmilləşdirmək üçün istifadə edə bilər; giriş ekranında bu barədə xəbərdarlıq var. Gemini şərtlərinə görə xidmət 18 yaşdan yuxarı istifadəçilər üçündür.

## Quruluş

- `shared/agents.js`: işçilərin adı, vəzifəsi və təlimatı.
- `api/chat.js`: Vercel funksiyası. Açarı saxlayır, Gemini-yə ötürür, sorğuları məhdudlaşdırır.
- `src/live.js`: söhbətlər və fayl alətləri. `src/office.js`: otaq və mebel. `src/people.js`: insanlar. `src/render.js`: işıq.

3D materialların müəllifləri: `public/assets/CREDITS.md`.
