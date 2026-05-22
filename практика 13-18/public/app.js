const contentDiv = document.getElementById('app-content');
const homeBtn = document.getElementById('home-btn');
const aboutBtn = document.getElementById('about-btn');
const enablePushBtn = document.getElementById('enable-push');
const disablePushBtn = document.getElementById('disable-push');
const pushStatusEl = document.getElementById('push-status');

const API_BASE = window.location.origin;
const socket = io(API_BASE);

let vapidPublicKey = '';
let swRegistration = null;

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

  function loadNotes() {
    const notes = JSON.parse(localStorage.getItem('notes') || '[]');
    list.innerHTML = notes
      .map((note) => {
        let reminderInfo = '';
        if (note.reminder) {
          const date = new Date(note.reminder);
          reminderInfo = `<br><small>Напоминание: ${date.toLocaleString()}</small>`;
        }
        return `<li class="card" style="margin-bottom: 0.5rem; padding: 0.5rem;">${note.text}${reminderInfo}</li>`;
      })
      .join('');
  }

  function addNote(text, reminderTimestamp = null) {
    const notes = JSON.parse(localStorage.getItem('notes') || '[]');
    const newNote = { id: Date.now(), text, reminder: reminderTimestamp };
    notes.push(newNote);
    localStorage.setItem('notes', JSON.stringify(notes));
    loadNotes();

    if (reminderTimestamp) {
      socket.emit('newReminder', {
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

  reminderForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = reminderText.value.trim();
    const datetime = reminderTime.value;
    if (text && datetime) {
      const timestamp = new Date(datetime).getTime();
      if (timestamp > Date.now()) {
        addNote(text, timestamp);
        reminderText.value = '';
        reminderTime.value = '';
      } else {
        alert('Дата напоминания должна быть в будущем');
      }
    }
  });

  loadNotes();
}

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
      setPushStatus('Уведомления включены');
    } else {
      setPushStatus('Нажмите кнопку, чтобы включить push-уведомления');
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
    setPushStatus('Уведомления отключены');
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

initPushControls();
loadContent('home');
