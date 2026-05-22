# Практика 7-11 — Аутентификация, JWT, RBAC

Продолжение практик 1-6: полноценное клиент-серверное приложение «Магазин».

## Структура

- `backend/` — Node.js + Express API (практики 7-9, 11)
- `frontend/` — React + Vite (практики 10-11)
- `assets/` — статические ресурсы (из практики 1-6)

## Быстрый запуск

### 1. Backend (порт 3010)

```bash
cd "практика 7-11/backend"
npm install
npm start
```

Swagger: http://localhost:3010/api-docs

### 2. Frontend (порт 5173)

В отдельном терминале:

```bash
cd "практика 7-11/frontend"
npm install
npm run dev
```

Сайт: **http://localhost:5173**

### Тестовый администратор

| Email | Пароль |
|-------|--------|
| admin@shop.local | admin123 |

## Практики

| № | Тема | Реализация |
|---|------|------------|
| 7 | bcrypt, регистрация/вход | `/api/auth/register`, `/api/auth/login`, CRUD `/api/products` |
| 8 | JWT access-токен | `authMiddleware`, `/api/auth/me`, защита товаров по id |
| 9 | Refresh-токены | `/api/auth/refresh`, ротация токенов |
| 10 | React + localStorage + axios interceptors | страницы входа, каталог, CRUD товаров |
| 11 | RBAC | роли user/seller/admin, `/api/users`, UI управления пользователями |

## Роли и доступ

| Маршрут | Метод | Доступ |
|---------|-------|--------|
| /api/auth/register | POST | Гость |
| /api/auth/login | POST | Гость |
| /api/auth/refresh | POST | Гость |
| /api/auth/me | GET | Авторизованный |
| /api/users | GET | admin |
| /api/users/:id | GET, PUT | admin |
| /api/users/:id | DELETE | admin (блокировка) |
| /api/products | GET | user, seller, admin |
| /api/products/:id | GET | user, seller, admin |
| /api/products | POST | seller, admin |
| /api/products/:id | PUT | seller, admin |
| /api/products/:id | DELETE | admin |

## Репозиторий

https://github.com/Daniil2K6/Full-stec
