const express = require('express');
const path = require('path');
const bcrypt = require('bcrypt');
const { nanoid } = require('nanoid');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const {
  REFRESH_SECRET,
  refreshTokens,
  generateAccessToken,
  generateRefreshToken,
  authMiddleware,
} = require('./middleware/auth');
const { roleMiddleware } = require('./middleware/roles');
const jwt = require('jsonwebtoken');

const app = express();
const port = process.env.PORT || 3010;

const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Practice 7-11 API',
      version: '1.0.0',
      description: 'Auth, JWT, refresh tokens, RBAC, products',
    },
    servers: [{ url: `http://localhost:${port}` }],
  },
  apis: [path.join(__dirname, 'app.js')],
};
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerJsdoc(swaggerOptions)));

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(express.json());
app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));

const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
if (require('fs').existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
}

let users = [];
let products = [];
let nextProductId = 1;

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

function findUserByEmail(email) {
  return users.find((u) => u.email === email);
}

function findUserById(id) {
  return users.find((u) => u.id === id);
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    role: user.role,
    blocked: user.blocked || false,
  };
}

async function seedData() {
  const adminExists = users.some((u) => u.role === 'admin');
  if (!adminExists) {
    users.push({
      id: nanoid(8),
      email: 'admin@shop.local',
      first_name: 'Админ',
      last_name: 'Системы',
      passwordHash: await hashPassword('admin123'),
      role: 'admin',
      blocked: false,
    });
  }
  if (products.length === 0) {
    products = [
      {
        id: nextProductId++,
        title: 'Умные часы',
        category: 'Гаджеты',
        description: 'Фитнес-трекер и уведомления',
        price: 12990,
      },
      {
        id: nextProductId++,
        title: 'Беспроводные наушники',
        category: 'Аудио',
        description: 'Шумоподавление',
        price: 5990,
      },
      {
        id: nextProductId++,
        title: 'USB-C кабель',
        category: 'Аксессуары',
        description: 'Быстрая зарядка',
        price: 490,
      },
    ];
  }
}

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Регистрация пользователя
 *     tags: [Auth]
 */
app.post('/api/auth/register', async (req, res) => {
  const { email, first_name, last_name, password, role } = req.body;
  if (!email || !password || !first_name || !last_name) {
    return res.status(400).json({
      error: 'email, password, first_name and last_name are required',
    });
  }
  if (findUserByEmail(email)) {
    return res.status(409).json({ error: 'email already exists' });
  }
  const allowedRoles = ['user', 'seller', 'admin'];
  const userRole = allowedRoles.includes(role) ? role : 'user';
  const user = {
    id: nanoid(8),
    email,
    first_name,
    last_name,
    passwordHash: await hashPassword(password),
    role: userRole,
    blocked: false,
  };
  users.push(user);
  res.status(201).json(publicUser(user));
});

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Вход в систему
 *     tags: [Auth]
 */
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }
  const user = findUserByEmail(email);
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (user.blocked) {
    return res.status(403).json({ error: 'User is blocked' });
  }
  const isValid = await verifyPassword(password, user.passwordHash);
  if (!isValid) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  refreshTokens.add(refreshToken);
  res.json({ accessToken, refreshToken });
});

app.post('/api/auth/refresh', (req, res) => {
  const headerToken = (req.headers.authorization || '').split(' ')[1];
  const refreshToken = req.body.refreshToken || headerToken;
  if (!refreshToken) {
    return res.status(400).json({ error: 'refreshToken is required' });
  }
  if (!refreshTokens.has(refreshToken)) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }
  try {
    const payload = jwt.verify(refreshToken, REFRESH_SECRET);
    const user = findUserById(payload.sub);
    if (!user || user.blocked) {
      return res.status(401).json({ error: 'User not found or blocked' });
    }
    refreshTokens.delete(refreshToken);
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);
    refreshTokens.add(newRefreshToken);
    res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const user = findUserById(req.user.sub);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json(publicUser(user));
});

app.get(
  '/api/users',
  authMiddleware,
  roleMiddleware(['admin']),
  (req, res) => {
    res.json(users.map(publicUser));
  }
);

app.get(
  '/api/users/:id',
  authMiddleware,
  roleMiddleware(['admin']),
  (req, res) => {
    const user = findUserById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(publicUser(user));
  }
);

app.put(
  '/api/users/:id',
  authMiddleware,
  roleMiddleware(['admin']),
  async (req, res) => {
    const user = findUserById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { first_name, last_name, role, blocked, password } = req.body;
    if (first_name !== undefined) user.first_name = first_name;
    if (last_name !== undefined) user.last_name = last_name;
    if (role !== undefined && ['user', 'seller', 'admin'].includes(role)) {
      user.role = role;
    }
    if (blocked !== undefined) user.blocked = Boolean(blocked);
    if (password) user.passwordHash = await hashPassword(password);
    res.json(publicUser(user));
  }
);

app.delete(
  '/api/users/:id',
  authMiddleware,
  roleMiddleware(['admin']),
  (req, res) => {
    const user = findUserById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    user.blocked = true;
    res.json({ message: 'User blocked', user: publicUser(user) });
  }
);

app.get(
  '/api/products',
  authMiddleware,
  roleMiddleware(['user', 'seller', 'admin']),
  (req, res) => {
    res.json(products);
  }
);

app.get(
  '/api/products/:id',
  authMiddleware,
  roleMiddleware(['user', 'seller', 'admin']),
  (req, res) => {
    const id = Number(req.params.id);
    const product = products.find((p) => p.id === id);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  }
);

app.post(
  '/api/products',
  authMiddleware,
  roleMiddleware(['seller', 'admin']),
  (req, res) => {
    const { title, category, description, price } = req.body;
    if (!title || !category || price === undefined) {
      return res.status(400).json({
        error: 'title, category and price are required',
      });
    }
    const product = {
      id: nextProductId++,
      title: String(title).trim(),
      category: String(category).trim(),
      description: description ? String(description).trim() : '',
      price: Number(price),
    };
    products.push(product);
    res.status(201).json(product);
  }
);

app.put(
  '/api/products/:id',
  authMiddleware,
  roleMiddleware(['seller', 'admin']),
  (req, res) => {
    const id = Number(req.params.id);
    const product = products.find((p) => p.id === id);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const { title, category, description, price } = req.body;
    if (title !== undefined) product.title = String(title).trim();
    if (category !== undefined) product.category = String(category).trim();
    if (description !== undefined) product.description = String(description).trim();
    if (price !== undefined) product.price = Number(price);
    res.json(product);
  }
);

app.delete(
  '/api/products/:id',
  authMiddleware,
  roleMiddleware(['admin']),
  (req, res) => {
    const id = Number(req.params.id);
    const exists = products.some((p) => p.id === id);
    if (!exists) return res.status(404).json({ error: 'Product not found' });
    products = products.filter((p) => p.id !== id);
    res.status(204).send();
  }
);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', practices: '7-11' });
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  const indexHtml = path.join(frontendDist, 'index.html');
  if (require('fs').existsSync(indexHtml)) {
    return res.sendFile(indexHtml);
  }
  res.send(
    'Practice 7-11 API. Swagger: /api-docs. Frontend: npm run dev in frontend folder.'
  );
});

seedData().then(() => {
  app.listen(port, () => {
    console.log(`API: http://localhost:${port}`);
    console.log(`Swagger: http://localhost:${port}/api-docs`);
    console.log('Test admin: admin@shop.local / admin123');
  });
});
