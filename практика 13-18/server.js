const express = require('express');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');
const webpush = require('web-push');
const cors = require('cors');

const PORT = process.env.PORT || 3001;
const USE_HTTPS = process.argv.includes('--https') || process.env.USE_HTTPS === '1';

const vapidKeys = {
  publicKey:
    process.env.VAPID_PUBLIC_KEY ||
    'BPAY3jTzKcrYFs-L7KCa1QueYc2y-MB1wpLCgE93gb27rQywd4I5E8qnF9As4Es6cuxetykS-91Pcs6kxReCSfc',
  privateKey:
    process.env.VAPID_PRIVATE_KEY ||
    '0LzRIfag-5cbpASl-AXZk0UsLh2LidUCUmHf4Ghy6_k',
};

webpush.setVapidDetails(
  'mailto:admin@shop.local',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/vapid-public-key', (_req, res) => {
  res.json({ publicKey: vapidKeys.publicKey });
});

let subscriptions = [];
const reminders = new Map();

function attachSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log('Клиент подключён:', socket.id);

    socket.on('newTask', (task) => {
      io.emit('taskAdded', task);
      const payload = JSON.stringify({
        title: 'Новая задача',
        body: task.text,
      });
      subscriptions.forEach((sub) => {
        webpush.sendNotification(sub, payload).catch((err) =>
          console.error('Push error:', err.message)
        );
      });
    });

    socket.on('newReminder', (reminder) => {
      const { id, text, reminderTime } = reminder;
      const delay = reminderTime - Date.now();
      if (delay <= 0) return;

      if (reminders.has(id)) {
        clearTimeout(reminders.get(id).timeoutId);
      }

      const timeoutId = setTimeout(() => {
        io.emit('reminderFired', { id, text, reminderTime });
        const payload = JSON.stringify({
          title: 'Напоминание',
          body: text,
          reminderId: id,
        });
        subscriptions.forEach((sub) => {
          webpush.sendNotification(sub, payload).catch((err) =>
            console.error('Push error:', err.message)
          );
        });
        reminders.delete(id);
        console.log(`Напоминание #${id} сработало: ${text}`);
      }, delay);

      reminders.set(id, { timeoutId, text, reminderTime });
      console.log(
        `Напоминание #${id} через ${Math.round(delay / 1000)} сек`
      );
    });

    socket.on('disconnect', () => {
      console.log('Клиент отключён:', socket.id);
    });
  });
}

app.post('/subscribe', (req, res) => {
  const exists = subscriptions.some((s) => s.endpoint === req.body.endpoint);
  if (!exists) subscriptions.push(req.body);
  res.status(201).json({ message: 'Подписка сохранена' });
});

app.post('/unsubscribe', (req, res) => {
  const { endpoint } = req.body;
  subscriptions = subscriptions.filter((sub) => sub.endpoint !== endpoint);
  res.status(200).json({ message: 'Подписка удалена' });
});

app.post('/snooze', (req, res) => {
  const reminderId = parseInt(req.query.reminderId, 10);
  if (!reminderId || !reminders.has(reminderId)) {
    return res.status(404).json({ error: 'Reminder not found' });
  }

  const reminder = reminders.get(reminderId);
  clearTimeout(reminder.timeoutId);

  const newDelay = 5 * 60 * 1000;
  const newTimeoutId = setTimeout(() => {
    io.emit('reminderFired', {
      id: reminderId,
      text: reminder.text,
      reminderTime: Date.now(),
      snoozed: true,
    });
    const payload = JSON.stringify({
      title: 'Напоминание (отложено)',
      body: reminder.text,
      reminderId,
    });
    subscriptions.forEach((sub) => {
      webpush.sendNotification(sub, payload).catch((err) =>
        console.error('Push error:', err.message)
      );
    });
    reminders.delete(reminderId);
  }, newDelay);

  reminders.set(reminderId, {
    timeoutId: newTimeoutId,
    text: reminder.text,
    reminderTime: Date.now() + newDelay,
  });

  res.status(200).json({ message: 'Reminder snoozed for 5 minutes' });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    practices: '13-18',
    https: USE_HTTPS,
    subscriptions: subscriptions.length,
    reminders: reminders.size,
  });
});

app.get('/api/reminders', (_req, res) => {
  const list = [...reminders.entries()].map(([id, r]) => ({
    id,
    text: r.text,
    reminderTime: r.reminderTime,
    firesInMs: Math.max(0, r.reminderTime - Date.now()),
  }));
  res.json({ count: list.length, reminders: list });
});

const certDir = path.join(__dirname, 'certs');
const certPath = path.join(certDir, 'localhost.pem');
const keyPath = path.join(certDir, 'localhost-key.pem');
const hasCerts = fs.existsSync(certPath) && fs.existsSync(keyPath);

let listener = http.createServer(app);

if (USE_HTTPS && hasCerts) {
  listener = https.createServer(
    { cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) },
    app
  );
} else if (USE_HTTPS) {
  console.warn(
    'HTTPS: положите localhost.pem и localhost-key.pem в certs/ (mkcert). Запуск HTTP.'
  );
}

const io = new Server(listener, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});
attachSocketHandlers(io);

listener.listen(PORT, () => {
  const proto = USE_HTTPS && hasCerts ? 'https' : 'http';
  console.log(`Сервер: ${proto}://localhost:${PORT}`);
  console.log(`Swagger/docs: DevTools → Application`);
  console.log('Практики 13-18: PWA заметки (КР №3)');
});
