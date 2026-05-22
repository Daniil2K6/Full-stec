# Практика 13-18 — PWA «Заметки» (Контрольная работа №3)

Автономный проект: прогрессивное веб-приложение для заметок с офлайн-режимом, установкой на устройство, WebSocket и push-напоминаниями.

> Практики 13–18 — **отдельный проект** от магазина (практика 7-11). Практика 18 — оформление и сдача итоговой контрольной работы №3.

## Практики

| № | Тема | Реализация |
|---|------|------------|
| 13 | Service Worker | `public/sw.js` — кэш статики, офлайн-загрузка |
| 14 | Web App Manifest | `public/manifest.json`, иконки в `public/icons/` |
| 15 | HTTPS + App Shell | каркас `index.html`, контент `content/*.html`, Network First для контента |
| 16 | WebSocket + Push | `server.js` — Socket.io, VAPID, `/subscribe`, `/unsubscribe` |
| 17 | Детализация Push | напоминания `datetime-local`, `setTimeout`, snooze `/snooze` |
| 18 | Контрольная работа №3 | итоговая сборка 13–17, README, тестирование |

## Структура

```
практика 13-18/
├── server.js           # Express + Socket.io + web-push
├── package.json
├── public/
│   ├── index.html      # App Shell
│   ├── app.js          # логика, localStorage, SW, push
│   ├── sw.js           # Service Worker
│   ├── manifest.json
│   ├── content/
│   │   ├── home.html
│   │   └── about.html
│   └── icons/
├── scripts/
│   ├── generate-icons.js
│   └── test-api.js
└── certs/              # mkcert (опционально, для HTTPS)
```

## Быстрый запуск

```bash
cd "практика 13-18"
npm install
npm run generate-icons
npm start
```

Откройте **http://localhost:3001**

### HTTPS (практика 15)

```bash
brew install mkcert   # macOS
mkcert -install
mkdir -p certs && cd certs
mkcert localhost 127.0.0.1 ::1
mv localhost+2.pem ../certs/localhost.pem
mv localhost+2-key.pem ../certs/localhost-key.pem
cd ..
npm run start:https
```

Откройте **https://localhost:3001** (Service Worker требует HTTPS или localhost).

## Проверка функций

1. **Офлайн (13):** DevTools → Application → Service Workers; Network → Offline → обновить страницу.
2. **PWA (14):** Application → Manifest; кнопка «Установить» в Chrome.
3. **App Shell (15):** Cache Storage — `notes-app-shell-v5` и `dynamic-content-v1`.
4. **WebSocket (16):** две вкладки — добавить заметку → toast во второй вкладке.
5. **Push (16–17):** «Включить уведомления» → подтвердить в диалоге браузера (нужен **Chrome/Edge**, `localhost:3001`). Статус отображается над кнопкой.
6. **Напоминания (17):** форма «С напоминанием» → в указанное время оранжевая полоса сверху страницы + уведомление ОС. На главной — блок «Активные напоминания».
7. **DevTools → Application:** IndexedDB `notes-reminders-db`, Local Storage `reminders-debug`, раздел Notifications.
8. **Snooze (17):** в push-уведомлении кнопка «Отложить на 5 минут».

```bash
npm test   # проверка API (сервер должен быть запущен)
```

## API

| Метод | Путь | Описание |
|-------|------|----------|
| GET | /api/health | статус сервера |
| GET | /api/reminders | активные напоминания на сервере |
| GET | /api/vapid-public-key | публичный VAPID-ключ |
| POST | /subscribe | подписка на push |
| POST | /unsubscribe | отписка |
| POST | /snooze?reminderId= | отложить напоминание на 5 мин |

Socket.io: `newTask`, `taskAdded`, `newReminder`.

## Репозиторий

https://github.com/Daniil2K6/Full-stec
