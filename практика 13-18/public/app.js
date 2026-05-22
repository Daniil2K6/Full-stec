const contentDiv = document.getElementById('app-content');
const homeBtn = document.getElementById('home-btn');
const aboutBtn = document.getElementById('about-btn');
const enablePushBtn = document.getElementById('enable-push');
const disablePushBtn = document.getElementById('disable-push');
const pushStatusEl = document.getElementById('push-status');

const API_BASE = window.location.origin;
const socket = io(API_BASE);

const REMINDER_DB = 'notes-reminders-db';
const REMINDER_STORE = 'scheduled';
const DEBUG_LS_KEY = 'reminders-debug';

let vapidPublicKey = '';
let swRegistration = null;
const clientTimers = new Map();
const recentlyFiredIds = new Set();

// ——— IndexedDB (видно в DevTools → Application → IndexedDB) ———

function openReminderDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(REMINDER_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(REMINDER_STORE)) {
        db.createObjectStore(REMINDER_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbPutReminder(record) {
  const db = await openReminderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REMINDER_STORE, 'readwrite');
    tx.objectStore(REMINDER_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGetAllReminders() {
  const db = await openReminderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REMINDER_STORE, 'readonly');
    const req = tx.objectStore(REMINDER_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbDeleteReminder(id) {
  const db = await openReminderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REMINDER_STORE, 'readwrite');
    tx.objectStore(REMINDER_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function updateDebugStorage(payload) {
  localStorage.setItem(
    DEBUG_LS_KEY,
    JSON.stringify({ ...payload, updatedAt: new Date().toISOString() })
  );
}

// ——— UI: toast и панель напоминаний ———

function showReminderToast(text, title = 'Напоминание') {
  const existing = document.querySelector('.reminder-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'reminder-toast';
  toast.setAttribute('role', 'alert');
  toast.innerHTML = `<strong>${title}:</strong> ${text}`;
  document.body.prepend(toast);
  setTimeout(() => toast.remove(), 8000);
}

async function showBrowserNotification(title, body, reminderId) {
  if (Notification.permission !== 'granted') return;

  try {
    const reg = await getServiceWorkerRegistration();
    await reg.showNotification(title, {
      body,
      icon: '/icons/favicon-128x128.png',
      badge: '/icons/favicon-48x48.png',
      tag: `reminder-${reminderId}`,
      data: { reminderId },
      requireInteraction: true,
    });
  } catch {
    new Notification(title, { body, icon: '/icons/favicon-128x128.png', tag: `reminder-${reminderId}` });
  }
}

async function updateRemindersPanel() {
  const summary = document.getElementById('reminders-summary');
  const listEl = document.getElementById('active-reminders-list');
  if (!summary || !listEl) return;

  const records = (await dbGetAllReminders()).filter((r) => r.status === 'pending');
  const now = Date.now();

  if (records.length === 0) {
    summary.textContent = 'Нет запланированных напоминаний';
    listEl.innerHTML = '';
    return;
  }

  summary.textContent = `Запланировано: ${records.length} (таймеры активны)`;
  listEl.innerHTML = records
    .sort((a, b) => a.reminderTime - b.reminderTime)
    .map((r) => {
      const sec = Math.max(0, Math.round((r.reminderTime - now) / 1000));
      const when = new Date(r.reminderTime).toLocaleString();
      return `<li class="card" style="margin-bottom:0.35rem;padding:0.4rem;">
        <strong>${r.text}</strong><br>
        <small>${when} · через ${sec} сек · id ${r.id}</small>
      </li>`;
    })
    .join('');
}

// ——— Планирование напоминаний ———

async function fireReminder(reminder, source = 'client') {
  const { id, text } = reminder;

  if (recentlyFiredIds.has(id)) return;
  recentlyFiredIds.add(id);
  setTimeout(() => recentlyFiredIds.delete(id), 10000);

  if (clientTimers.has(id)) {
    clearTimeout(clientTimers.get(id));
    clientTimers.delete(id);
  }

  await dbPutReminder({
    id,
    text,
    reminderTime: reminder.reminderTime,
    status: 'fired',
    firedAt: Date.now(),
    source,
  });

  updateDebugStorage({
    lastFired: { id, text, at: Date.now(), source },
    pendingCount: (await dbGetAllReminders()).filter((r) => r.status === 'pending').length,
    status: 'reminders-working',
  });

  showReminderToast(text);
  await showBrowserNotification('Напоминание', text, id);
  await updateRemindersPanel();

  console.log('[Reminders] Сработало:', text, `(источник: ${source})`);
}

async function scheduleReminder(reminder, { notifyServer = true } = {}) {
  const { id, text, reminderTime } = reminder;
  const delay = reminderTime - Date.now();
  if (delay <= 0) return;

  if (clientTimers.has(id)) {
    clearTimeout(clientTimers.get(id));
  }

  await dbPutReminder({
    id,
    text,
    reminderTime,
    status: 'pending',
    scheduledAt: Date.now(),
  });

  const timeoutId = setTimeout(() => {
    fireReminder(reminder, 'client-timer');
  }, delay);

  clientTimers.set(id, timeoutId);

  const pending = (await dbGetAllReminders()).filter((r) => r.status === 'pending');
  updateDebugStorage({
    lastScheduled: { id, text, reminderTime, delayMs: delay },
    pendingCount: pending.length,
    status: 'reminders-scheduled',
  });

  if (notifyServer) {
    socket.emit('newReminder', { id, text, reminderTime });
  }

  await updateRemindersPanel();
  console.log(`[Reminders] Запланировано #${id} через ${Math.round(delay / 1000)} сек:`, text);
}

async function restoreAllReminders() {
  const existing = await dbGetAllReminders();
  const pendingInDb = new Set(
    existing.filter((r) => r.status === 'pending').map((r) => r.id)
  );
  const notes = JSON.parse(localStorage.getItem('notes') || '[]');

  for (const note of notes) {
    if (!note.reminder || note.reminder <= Date.now()) continue;
    await scheduleReminder(
      { id: note.id, text: note.text, reminderTime: note.reminder },
      { notifyServer: !pendingInDb.has(note.id) }
    );
  }
  await updateRemindersPanel();
}

async function ensureNotificationPermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

// ——— Заметки ———

function setPushStatus(message, isError = false) {
  if (!pushStatusEl) return;
  pushStatusEl.textContent = message;
  pushStatusEl.style.color = isError ? '#c62828' : '#2e7d32';
}

function setPushButtons(subscribed) {
  if (!enablePushBtn || !disablePushBtn) return;
  enablePushBtn.style.display = subscribed ? 'none' : 'inline-block';
  disablePushBtn.style.display = subscribed ? 'inline-block' : 'none';
}

function setActiveButton(activeId) {
  [homeBtn, aboutBtn].forEach((btn) => btn.classList.remove('active'));
  document.getElementById(activeId).classList.add('active');
}

async function loadContent(page) {
  try {
    const response = await fetch(`/content/${page}.html`);
    const html = await response.text();
    contentDiv.innerHTML = html;
    if (page === 'home') initNotes();
  } catch (err) {
    contentDiv.innerHTML =
      '<p class="is-center text-error">Ошибка загрузки страницы. Проверьте сеть.</p>';
    console.error(err);
  }
}

homeBtn.addEventListener('click', () => {
  setActiveButton('home-btn');
  loadContent('home');
});

aboutBtn.addEventListener('click', () => {
  setActiveButton('about-btn');
  loadContent('about');
});

function initNotes() {
  const form = document.getElementById('note-form');
  const input = document.getElementById('note-input');
  const reminderForm = document.getElementById('reminder-form');
  const reminderText = document.getElementById('reminder-text');
  const reminderTime = document.getElementById('reminder-time');
  const list = document.getElementById('notes-list');

  const minLocal = new Date(Date.now() + 60 * 1000);
  minLocal.setSeconds(0, 0);
  reminderTime.min = minLocal.toISOString().slice(0, 16);

  function loadNotes() {
    const notes = JSON.parse(localStorage.getItem('notes') || '[]');
    list.innerHTML = notes
      .map((note) => {
        let reminderInfo = '';
        if (note.reminder) {
          const date = new Date(note.reminder);
          const pending = date > Date.now();
          reminderInfo = `<br><small>Напоминание: ${date.toLocaleString()}${pending ? ' (ожидает)' : ' (сработало)'}</small>`;
        }
        return `<li class="card" style="margin-bottom: 0.5rem; padding: 0.5rem;">${note.text}${reminderInfo}</li>`;
      })
      .join('');
  }

  async function addNote(text, reminderTimestamp = null) {
    const notes = JSON.parse(localStorage.getItem('notes') || '[]');
    const newNote = { id: Date.now(), text, reminder: reminderTimestamp };
    notes.push(newNote);
    localStorage.setItem('notes', JSON.stringify(notes));
    loadNotes();

    if (reminderTimestamp) {
      await scheduleReminder({
        id: newNote.id,
        text,
        reminderTime: reminderTimestamp,
      });
    } else {
      socket.emit('newTask', { text, timestamp: Date.now() });
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text) {
      addNote(text);
      input.value = '';
    }
  });

  reminderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = reminderText.value.trim();
    const datetime = reminderTime.value;
    if (!text || !datetime) return;

    const timestamp = new Date(datetime).getTime();
    if (timestamp <= Date.now()) {
      alert('Дата напоминания должна быть в будущем (минимум через 1 минуту)');
      return;
    }

    const granted = await ensureNotificationPermission();
    if (!granted) {
      const ok = confirm(
        'Без разрешения уведомлений напоминание покажется только на странице. Разрешить сейчас?'
      );
      if (ok) await ensureNotificationPermission();
    }

    await addNote(text, timestamp);
    reminderText.value = '';
    reminderTime.value = '';
    setPushStatus('Напоминание запланировано. Сработает в указанное время.');
  });

  loadNotes();
  updateRemindersPanel();
}

// ——— Push ———

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function fetchVapidKey() {
  if (vapidPublicKey) return vapidPublicKey;
  const res = await fetch(`${API_BASE}/api/vapid-public-key`);
  if (!res.ok) throw new Error('Не удалось получить VAPID-ключ с сервера');
  const data = await res.json();
  if (!data.publicKey) throw new Error('Сервер не вернул публичный VAPID-ключ');
  vapidPublicKey = data.publicKey;
  return vapidPublicKey;
}

async function getServiceWorkerRegistration() {
  if (swRegistration) return swRegistration;
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service Worker не поддерживается в этом браузере');
  }
  swRegistration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return swRegistration;
}

async function subscribeToPush() {
  if (!('PushManager' in window)) {
    throw new Error(
      'Push API недоступен. Откройте сайт в Chrome или Edge по адресу http://localhost:3001'
    );
  }

  const registration = await getServiceWorkerRegistration();
  const key = await fetchVapidKey();

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    });
  }

  const res = await fetch(`${API_BASE}/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subscription),
  });
  if (!res.ok) throw new Error('Сервер не принял подписку на push');

  return subscription;
}

async function unsubscribeFromPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;

  const registration = await getServiceWorkerRegistration();
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  await fetch(`${API_BASE}/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}

async function refreshPushUi() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    setPushStatus(
      'Push недоступен в этом браузере. Используйте Chrome/Edge на localhost:3001',
      true
    );
    enablePushBtn.disabled = true;
    return;
  }

  try {
    const registration = await getServiceWorkerRegistration();
    const subscription = await registration.pushManager.getSubscription();
    setPushButtons(!!subscription);
    if (subscription) {
      setPushStatus('Уведомления включены (push + напоминания на странице)');
    } else {
      setPushStatus('Включите уведомления для push. Напоминания на странице работают и без push.');
    }
  } catch (err) {
    setPushStatus(`Ошибка Service Worker: ${err.message}`, true);
  }
}

async function handleEnablePush() {
  enablePushBtn.disabled = true;
  setPushStatus('Подключаем уведомления…');

  try {
    if (Notification.permission === 'denied') {
      throw new Error('Уведомления запрещены. Разрешите их в настройках браузера для localhost');
    }
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error('Нужно разрешить уведомления в диалоге браузера');
      }
    }

    await subscribeToPush();
    setPushButtons(true);
    setPushStatus('Уведомления успешно включены');
  } catch (err) {
    console.error('Push subscribe error:', err);
    setPushButtons(false);
    setPushStatus(err.message || 'Не удалось включить уведомления', true);
  } finally {
    enablePushBtn.disabled = false;
  }
}

async function handleDisablePush() {
  disablePushBtn.disabled = true;
  setPushStatus('Отключаем уведомления…');

  try {
    await unsubscribeFromPush();
    setPushButtons(false);
    setPushStatus('Push отключён. Напоминания на странице всё ещё работают.');
  } catch (err) {
    console.error('Push unsubscribe error:', err);
    setPushStatus(err.message || 'Не удалось отключить уведомления', true);
  } finally {
    disablePushBtn.disabled = false;
  }
}

function initPushControls() {
  enablePushBtn.addEventListener('click', handleEnablePush);
  disablePushBtn.addEventListener('click', handleDisablePush);
  refreshPushUi();
}

socket.on('taskAdded', (task) => {
  const notification = document.createElement('div');
  notification.className = 'ws-toast';
  notification.textContent = `Новая задача: ${task.text}`;
  document.body.appendChild(notification);
  setTimeout(() => notification.remove(), 3000);
});

socket.on('reminderFired', (payload) => {
  fireReminder(
    {
      id: payload.id,
      text: payload.text,
      reminderTime: payload.reminderTime || Date.now(),
    },
    payload.snoozed ? 'server-snooze' : 'server'
  );
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'REMINDER_FIRED') {
      showReminderToast(event.data.text, event.data.title || 'Напоминание');
    }
  });
}

initPushControls();
loadContent('home');
restoreAllReminders();
updateDebugStorage({ status: 'reminders-initialized', pendingCount: 0 });
