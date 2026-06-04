const API = '/api';
let token = localStorage.getItem('token');
let currentUser = JSON.parse(localStorage.getItem('user') || 'null');
let currentEventId = null;
let currentCategory = '';
let currentStatusFilter = 'active';
let searchTimer = null;


function fmt(n) { return Math.round(n || 0).toLocaleString('uk-UA'); }
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s);
  return d.toLocaleDateString('uk-UA', { day:'numeric', month:'short', year:'numeric' });
}
function getHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = 'Bearer ' + token;
  return h;
}
function initials(name) {
  if (!name) return '?';
  return name.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
}


function isAdmin() { return currentUser && (currentUser.role === 'admin' || currentUser.role === 'superadmin'); }
function isSuperAdmin() { return currentUser && currentUser.role === 'superadmin'; }

let toastTimer;
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.className = 'toast', 3000);
}


function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + page)?.classList.add('active');
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));

  const tabs = { home: 0, events: 1, map: 2, leaderboard: 3 };
  const navTabs = document.querySelectorAll('.nav-tab');
  if (tabs[page] !== undefined) navTabs[tabs[page]]?.classList.add('active');

  if (page === 'home') { loadStats(); loadHomeEvents(); loadHomeLeaderboard(); }
  if (page === 'events') loadEventsPage();
  if (page === 'map') loadMap();
  if (page === 'leaderboard') loadFullLeaderboard();
  if (page === 'profile') { if (!currentUser) { openModal('login-modal'); return; } loadProfile(); }
  if (page === 'admin') { if (!isAdmin()) return; loadAdmin(); }

  window.scrollTo(0, 0);
}


function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function switchModal(from, to) { closeModal(from); openModal(to); }
function closeOnOverlay(e, id) { if (e.target.id === id) closeModal(id); }

function switchEventTab(btn, tabId) {
  document.querySelectorAll('#event-modal .tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('#event-modal .tab-content').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById(tabId).classList.add('active');
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')); });
async function login() {
  const email = document.getElementById('login-email').value;
  const pass = document.getElementById('login-pass').value;
  const err = document.getElementById('login-error');
  err.style.display = 'none';
  try {
    const res = await fetch(API + '/login', { method:'POST', headers:getHeaders(), body:JSON.stringify({email, password:pass}) });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    token = data.token; currentUser = data.user;
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(currentUser));
    closeModal('login-modal');
    updateAuthUI();
    showToast('Ласкаво просимо, ' + currentUser.name + '! 👋', 'success');
    loadStats();
  } catch { err.textContent = 'Помилка з\'єднання з сервером'; err.style.display = 'block'; }
}

async function register() {
const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const pass = document.getElementById('reg-pass').value;
  const phone = document.getElementById('reg-phone').value.trim();
  const bio = document.getElementById('reg-bio').value.trim();
  const err = document.getElementById('reg-error');
  err.style.display = 'none';

  if (!name || name.length < 2) { err.textContent = 'Ім\'я мінімум 2 символи'; err.style.display = 'block'; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Введіть коректний email (наприклад: ivan@gmail.com)'; err.style.display = 'block'; return; }
  if (pass.length < 6) { err.textContent = 'Пароль мінімум 6 символів'; err.style.display = 'block'; return; }
  if (phone && !/^\+?3?8?(0\d{9})$/.test(phone.replace(/[\s\-\(\)]/g,''))) { err.textContent = 'Невірний формат телефону (наприклад: +380991234567)'; err.style.display = 'block'; return; }

  try {
    const res = await fetch(API + '/register', { method:'POST', headers:getHeaders(), body:JSON.stringify({name, email, password:pass, phone, bio}) });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    closeModal('register-modal');
    showToast('Реєстрація успішна! Тепер увійдіть 🎉', 'success');
    openModal('login-modal');
  } catch { err.textContent = 'Помилка з\'єднання'; err.style.display = 'block'; }
}

function logout() {
  token = null; currentUser = null;
  localStorage.removeItem('token'); localStorage.removeItem('user');
  updateAuthUI();
  showToast('Ви вийшли з системи');
  showPage('home');
}

function updateAuthUI() {
  const authBtns = document.getElementById('auth-buttons');
  const userInfo = document.getElementById('user-info');
  const fab = document.getElementById('fab');
  const adminBtn = document.getElementById('admin-btn');
  const joinBtn = document.getElementById('join-btn');
  if (currentUser) {
    authBtns.style.display = 'none';
    userInfo.style.display = 'flex';
    document.getElementById('user-avatar').textContent = initials(currentUser.name);
    fab.classList.add('visible');
    if (joinBtn) joinBtn.style.display = 'none';
    if (isAdmin()) adminBtn.style.display = 'block';
    else adminBtn.style.display = 'none';
  } else {
    authBtns.style.display = 'flex';
    userInfo.style.display = 'none';
    fab.classList.remove('visible');
    if (joinBtn) joinBtn.style.display = 'inline-flex';
  }
}
function renderEvents(events, containerId) {
  const grid = document.getElementById(containerId);
  if (!events.length) { grid.innerHTML = '<div class="empty-state"><div class="icon">🕊️</div><p>Заходів не знайдено</p></div>'; return; }
  grid.innerHTML = events.map(e => {
    const pct = e.progress || 0;
    const complete = pct >= 100;
    return `
    <div class="event-card" onclick="openEvent(${e.id})">
      <div class="event-card-top">
        <div class="event-category">${e.category || 'загальне'}</div>
        <div class="event-status status-${e.status}">${{active:'Активний',completed:'Завершено',cancelled:'Скасовано'}[e.status]||e.status}</div>
      </div>
      <div class="event-title">${e.title}</div>
      <div class="event-desc">${(e.description||'').slice(0,110)}${(e.description||'').length>110?'...':''}</div>
      <div class="progress-wrap">
        <div class="progress-bar"><div class="progress-fill${complete?' complete':''}" style="width:${pct}%"></div></div>
        <div class="event-amounts">
          <span>Зібрано: <strong>₴${fmt(e.collected_amount)}</strong></span>
          <span style="color:var(--accent);font-weight:600">${pct}%</span>
          <span>₴${fmt(e.goal_amount)}</span>
        </div>
      </div>
      <div class="event-meta">
        <span>👤 ${e.organizer_name||'Анонім'}</span>
        ${e.location ? `<span>📌 ${e.location}</span>` : ''}
        ${e.volunteers_count ? `<span>🙋 ${e.volunteers_count} волонтерів</span>` : ''}
        ${e.deadline ? `<span>⏰ ${fmtDate(e.deadline)}</span>` : ''}
      </div>
    </div>`;
  }).join('');
}

async function loadHomeEvents() {
  const grid = document.getElementById('home-events-grid');
  grid.innerHTML = '<div class="empty-state"><div class="icon">⏳</div><p>Завантаження...</p></div>';
  try {
    const res = await fetch(API + '/events?status=active');
    const events = await res.json();
    renderEvents(events.slice(0,6), 'home-events-grid');
  } catch { grid.innerHTML = '<div class="empty-state"><div class="icon">⚠️</div><p>Помилка завантаження</p></div>'; }
}

async function loadEventsPage(cat = currentCategory, search = '') {
  const grid = document.getElementById('events-grid');
  grid.innerHTML = '<div class="empty-state"><div class="icon">⏳</div><p>Завантаження...</p></div>';
  try {
    let url = API + '/events?status=' + currentStatusFilter;
    if (cat) url += '&category=' + encodeURIComponent(cat);
    if (search) url += '&search=' + encodeURIComponent(search);
    const res = await fetch(url);
    const events = await res.json();
    const label = currentStatusFilter === 'finished' ? ' завершених' : ' активних';
    document.getElementById('events-count').textContent = events.length + label + ' заходів';
    if (!events.length) {
      grid.innerHTML = currentStatusFilter === 'finished'
        ? '<div class="empty-state"><div class="icon">🏁</div><p>Поки немає завершених заходів</p></div>'
        : '<div class="empty-state"><div class="icon">🕊️</div><p>Активних заходів не знайдено</p></div>';
      return;
    }
    renderEvents(events, 'events-grid');
  } catch { grid.innerHTML = '<div class="empty-state"><div class="icon">⚠️</div><p>Помилка завантаження</p></div>'; }
}

function setStatusFilter(btn, status) {
  document.querySelectorAll('#page-events .tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentStatusFilter = status;
  loadEventsPage(currentCategory, document.getElementById('search-input').value);
}

function filterEvents(btn, category) {
  document.querySelectorAll('#page-events .filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentCategory = category;
  loadEventsPage(category, document.getElementById('search-input').value);
}

function searchEvents() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadEventsPage(currentCategory, document.getElementById('search-input').value), 350);
}

async function openEvent(id) {
  currentEventId = id;
  try {
    const res = await fetch(API + '/events/' + id);
    const e = await res.json();

    document.getElementById('em-title').textContent = e.title;
    document.getElementById('em-category').textContent = e.category || 'загальне';
    const statusMap = {active:'Активний',completed:'Завершено',cancelled:'Скасовано'};
    const statusEl = document.getElementById('em-status');
    statusEl.textContent = statusMap[e.status] || e.status;
    statusEl.className = 'event-status status-' + e.status;
    document.getElementById('em-desc').textContent = e.description || '';
    document.getElementById('em-progress').style.width = e.progress + '%';
    document.getElementById('em-progress').className = 'progress-fill' + (e.progress>=100?' complete':'');
    document.getElementById('em-collected').textContent = '₴' + fmt(e.collected_amount);
    document.getElementById('em-goal').textContent = '₴' + fmt(e.goal_amount);
    document.getElementById('em-percent').textContent = e.progress + '%';
    document.getElementById('em-organizer').innerHTML = '👤 ' + (e.organizer_name||'Анонім');
    document.getElementById('em-location').innerHTML = e.location ? '📍 ' + e.location : '';
    document.getElementById('em-deadline').innerHTML = e.deadline ? '⏰ до ' + fmtDate(e.deadline) : '';
    document.getElementById('em-volunteers').innerHTML = e.volunteers_count ? '🙋 ' + e.volunteers_count + ' волонтерів' : '';

    const isActive = e.status === 'active';


    const cancelBanner = document.getElementById('em-cancel-banner');
    const completedBanner = document.getElementById('em-completed-banner');
    if (e.status === 'cancelled') {
      cancelBanner.style.display = 'block';
      document.getElementById('em-cancel-reason').textContent = e.cancel_reason || 'Причину не вказано';
      completedBanner.style.display = 'none';
    } else if (e.status === 'completed') {
      completedBanner.style.display = 'block';
      cancelBanner.style.display = 'none';
    } else {
      cancelBanner.style.display = 'none';
      completedBanner.style.display = 'none';
    }


    const manage = document.getElementById('em-manage');
    const canManage = currentUser && (currentUser.id === e.organizer_id || isAdmin());
    if (canManage) {
      manage.style.display = 'block';

      document.getElementById('em-btn-complete').style.display = isActive ? 'inline-flex' : 'none';
      document.getElementById('em-btn-cancel').style.display = isActive ? 'inline-flex' : 'none';
      document.getElementById('em-btn-reactivate').style.display = isActive ? 'none' : 'inline-flex';
    } else {
      manage.style.display = 'none';
    }


    const dSection = document.getElementById('donate-section');
    const dPrompt = document.getElementById('donate-login-prompt');
    const donateTab = document.querySelector('#event-modal .tab-btn');
    if (!isActive) {

      dSection.style.display = 'none';
      dPrompt.style.display = 'block';
      dPrompt.innerHTML = '<p style="margin:0">' + (e.status === 'completed'
        ? '✅ Збір завершено — донати більше не приймаються.'
        : '⛔ Захід скасовано — донати більше не приймаються.') + '</p>';
    } else if (!currentUser) {
      dSection.style.display='none';
      dPrompt.style.display='block';
      dPrompt.innerHTML = '<p style="margin-bottom:12px">Увійдіть, щоб зробити донат</p><button class="btn btn-primary btn-sm" onclick="closeModal(\'event-modal\');openModal(\'login-modal\')">Увійти</button>';
    } else {
      dSection.style.display='block';
      dPrompt.style.display='none';
    }
    document.getElementById('donate-amount').value = '';
    document.getElementById('donate-msg').value = '';
    document.getElementById('donate-anon').checked = false;
    document.getElementById('donate-error').style.display = 'none';
    document.getElementById('donate-success').style.display = 'none';
    document.querySelectorAll('.amount-pill').forEach(p => p.classList.remove('selected'));


    const dlist = document.getElementById('donations-list');
    if (e.donations && e.donations.length) {
      dlist.innerHTML = e.donations.map(d => `
        <div class="donation-item">
          <div class="donation-who">
            <div class="d-name">${d.donor_name||'Анонім'}</div>
            ${d.message ? `<div class="d-msg">"${d.message}"</div>` : ''}
            <div class="d-time">${fmtDate(d.created_at)}</div>
          </div>
          <div class="donation-amt">+₴${fmt(d.amount)}</div>
        </div>`).join('');
    } else {
      dlist.innerHTML = '<div class="empty-state" style="padding:20px"><p>Поки немає донатів</p></div>';
    }


    const vlist = document.getElementById('volunteers-list');
    const volAction = document.getElementById('volunteer-action');
    if (e.volunteers && e.volunteers.length) {
      vlist.innerHTML = e.volunteers.map(v => `
        <div class="volunteer-item">
          <div class="vol-avatar">${initials(v.user_name)}</div>
          <div class="vol-info">
            <div class="vol-name">${v.user_name||'Анонім'}</div>
            ${v.skills ? `<div class="vol-skills">🛠 ${v.skills}</div>` : ''}
          </div>
        </div>`).join('');
    } else {
      vlist.innerHTML = '<div class="empty-state" style="padding:20px"><p>Поки немає волонтерів</p></div>';
    }
    if (currentUser && e.status === 'active') {
      const isVol = e.volunteers?.some(v => v.user_id === currentUser.id);
      volAction.innerHTML = isVol
        ? `<button class="btn btn-danger btn-sm" onclick="unregisterVolunteer()">✕ Скасувати реєстрацію</button>`
        : `<button class="btn btn-green btn-sm" onclick="openModal('volunteer-modal')">🙋 Стати волонтером</button>`;
    } else { volAction.innerHTML = ''; }


    const rlist = document.getElementById('reports-list');
    const repBtn = document.getElementById('add-report-btn-wrap');
    if (e.reports && e.reports.length) {
      rlist.innerHTML = e.reports.map(r => `
        <div class="report-item">
          <div class="report-title">📊 ${r.title}</div>
          <div class="report-content">${r.content||''}</div>
          ${r.amount_spent ? `<div class="report-amount">Витрачено: ₴${fmt(r.amount_spent)}</div>` : ''}
          <div style="font-size:0.72rem;color:var(--muted);margin-top:6px">${fmtDate(r.created_at)}</div>
        </div>`).join('');
    } else {
      rlist.innerHTML = '<div class="empty-state" style="padding:20px"><p>Звітів ще немає</p></div>';
    }
    if (currentUser && (currentUser.id === e.organizer_id || isAdmin())) {
      repBtn.style.display = 'block';
    } else { repBtn.style.display = 'none'; }


    document.querySelectorAll('#event-modal .tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('#event-modal .tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector('#event-modal .tab-btn').classList.add('active');
    document.getElementById('etab-donate').classList.add('active');

    openModal('event-modal');
  } catch (err) { console.error(err); showToast('Помилка завантаження заходу', 'error'); }
}


async function submitCreateEvent() {
  if (!currentUser) return;
  const title = document.getElementById('ce-title').value.trim();
  const desc = document.getElementById('ce-desc').value.trim();
  const goal = parseFloat(document.getElementById('ce-goal').value) || 0;
  const category = document.getElementById('ce-category').value;
  const location = document.getElementById('ce-location').value.trim();
  const deadline = document.getElementById('ce-deadline').value;
  const err = document.getElementById('ce-error');
  err.style.display = 'none';
  if (!title || title.length < 3) { err.textContent = 'Назва мінімум 3 символи'; err.style.display = 'block'; return; }
if (goal <= 0 || goal > 100000000) { err.textContent = 'Мета збору має бути від 1 до 100 000 000 ₴'; err.style.display = 'block'; return; }
const today = new Date(); today.setHours(0,0,0,0);
if (deadline && new Date(deadline) <= today) { err.textContent = 'Дедлайн має бути в майбутньому'; err.style.display = 'block'; return; }
if (location && location.length < 2) { err.textContent = 'Введіть коректну назву міста (мінімум 2 символи)'; err.style.display = 'block'; return; }
  try {
    const res = await fetch(API + '/events', {
      method:'POST', headers:getHeaders(),
      body:JSON.stringify({title, description:desc, goal_amount:goal, category, location, deadline})
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    closeModal('create-event-modal');
    ['ce-title','ce-desc','ce-goal','ce-location','ce-deadline'].forEach(id => document.getElementById(id).value = '');
    showToast('Захід створено! 🎉', 'success');
    loadHomeEvents(); loadStats();
  } catch { err.textContent = 'Помилка з\'єднання'; err.style.display = 'block'; }
}


async function manageStatus(status) {
  if (status === 'completed' && !confirm('Завершити збір? Після цього донати прийматись не будуть.')) return;
  try {
    const res = await fetch(API + '/events/' + currentEventId + '/status', {
      method:'PATCH', headers:getHeaders(), body:JSON.stringify({status})
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error, 'error'); return; }
    const msgMap = {completed:'Захід завершено ✅', active:'Захід відновлено ↩', cancelled:'Захід скасовано'};
    showToast(msgMap[status] || 'Статус оновлено', status==='cancelled'?'error':'success');
    loadStats();
    openEvent(currentEventId);
  } catch { showToast('Помилка з\'єднання', 'error'); }
}

function openCancelModal() {
  document.getElementById('cancel-reason').value = '';
  document.getElementById('cancel-error').style.display = 'none';
  openModal('cancel-modal');
}

async function confirmCancel() {
  const reason = document.getElementById('cancel-reason').value.trim();
  const err = document.getElementById('cancel-error');
  err.style.display = 'none';
  if (!reason || reason.length < 5) { err.textContent = 'Вкажіть причину (мінімум 5 символів)'; err.style.display = 'block'; return; }
  try {
    const res = await fetch(API + '/events/' + currentEventId + '/status', {
      method:'PATCH', headers:getHeaders(), body:JSON.stringify({status:'cancelled', cancel_reason:reason})
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    closeModal('cancel-modal');
    showToast('Захід скасовано', 'error');
    loadStats();
    openEvent(currentEventId);
  } catch { err.textContent = 'Помилка з\'єднання'; err.style.display = 'block'; }
}


async function loadMap() {
  try {
    const res = await fetch(API + '/events?status=active');
    const events = await res.json();
    const cities = {};
    events.forEach(e => {
      const loc = e.location || 'Невизначено';
      if (!cities[loc]) cities[loc] = [];
      cities[loc].push(e);
    });
    const grid = document.getElementById('map-grid');
    grid.innerHTML = Object.entries(cities).map(([city, evs]) => `
      <div class="map-city" onclick="filterByCity('${city}')">
        <div class="map-city-name">📍 ${city}</div>
        <div class="map-city-count">${evs.length} захід${evs.length>1?'ів':''}</div>
        <div style="margin-top:8px;font-size:0.73rem;color:var(--muted)">₴${fmt(evs.reduce((s,e)=>s+e.collected_amount,0))} зібрано</div>
      </div>`).join('');
  } catch {}
}

function filterByCity(city) {
  showPage('events');
  currentCategory = '';
  if (city === 'Невизначено') {
    document.getElementById('search-input').value = '';
    loadEventsPage('', 'Невизначено');
  } else {
    document.getElementById('search-input').value = city;
    loadEventsPage('', city);
  }
}
let pendingDonation = null;

function donate() {
  if (!currentUser) { openModal('login-modal'); return; }
  const amount = parseFloat(document.getElementById('donate-amount').value);
  const msg = document.getElementById('donate-msg').value;
  const anon = document.getElementById('donate-anon').checked;
  const err = document.getElementById('donate-error');
  const suc = document.getElementById('donate-success');
  err.style.display = 'none'; suc.style.display = 'none';
  if (!amount || amount <= 0 || amount > 1000000) { err.textContent = 'Сума має бути від 1 до 1 000 000 ₴'; err.style.display = 'block'; return; }
  if (!Number.isFinite(amount)) { err.textContent = 'Введіть коректну суму'; err.style.display = 'block'; return; }


  pendingDonation = { amount, msg, anon };

  ['pay-card','pay-name','pay-exp','pay-cvv','pay-address'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('pay-error').style.display = 'none';
  document.getElementById('pay-amount').textContent = '₴' + fmt(amount);
  document.getElementById('pay-btn-amount').textContent = '₴' + fmt(amount);
  updateCardPreview();
  openModal('payment-modal');
}


function formatCard(input) {
  let v = input.value.replace(/\D/g, '').slice(0, 16);
  input.value = v.replace(/(.{4})/g, '$1 ').trim();
  updateCardPreview();
}

function formatExp(input) {
  let v = input.value.replace(/\D/g, '').slice(0, 4);
  if (v.length >= 3) v = v.slice(0,2) + '/' + v.slice(2);
  input.value = v;
  updateCardPreview();
}

function detectBrand(num) {
  if (/^4/.test(num)) return 'VISA';
  if (/^5[1-5]/.test(num) || /^2[2-7]/.test(num)) return 'MASTERCARD';
  return 'CARD';
}

function updateCardPreview() {
  const num = document.getElementById('pay-card').value.replace(/\D/g, '');
  const name = document.getElementById('pay-name').value;
  const exp = document.getElementById('pay-exp').value;
  const display = (num.padEnd(16, '•')).replace(/(.{4})/g, '$1 ').trim();
  document.getElementById('card-num-preview').textContent = display || '•••• •••• •••• ••••';
  document.getElementById('card-name-preview').textContent = name.toUpperCase() || "ІМ'Я ПРІЗВИЩЕ";
  document.getElementById('card-exp-preview').textContent = exp || 'ММ/РР';
  document.getElementById('card-brand').textContent = num ? detectBrand(num) : 'CARD';
}


async function processPayment() {
  const card = document.getElementById('pay-card').value.replace(/\D/g, '');
  const name = document.getElementById('pay-name').value.trim();
  const exp = document.getElementById('pay-exp').value.trim();
  const cvv = document.getElementById('pay-cvv').value.trim();
  const address = document.getElementById('pay-address').value.trim();
  const err = document.getElementById('pay-error');
  err.style.display = 'none';


  if (card.length !== 16) { err.textContent = 'Номер картки має містити 16 цифр'; err.style.display = 'block'; return; }

  if (name.length < 3 || !/^[a-zA-Zа-яА-ЯіїєґІЇЄҐ'\s]+$/.test(name)) { err.textContent = 'Введіть коректне ім\'я власника (лише літери)'; err.style.display = 'block'; return; }

  const m = exp.match(/^(\d{2})\/(\d{2})$/);
  if (!m) { err.textContent = 'Термін дії у форматі ММ/РР'; err.style.display = 'block'; return; }
  const month = parseInt(m[1]), year = 2000 + parseInt(m[2]);
  if (month < 1 || month > 12) { err.textContent = 'Невірний місяць (01–12)'; err.style.display = 'block'; return; }
  const now = new Date();
  const expDate = new Date(year, month, 0, 23, 59, 59);
  if (expDate < now) { err.textContent = 'Термін дії картки сплив'; err.style.display = 'block'; return; }
  if (year > now.getFullYear() + 20) { err.textContent = 'Перевірте рік дії картки'; err.style.display = 'block'; return; }

  if (!/^\d{3}$/.test(cvv)) { err.textContent = 'CVV має містити 3 цифри'; err.style.display = 'block'; return; }

  if (address.length < 5) { err.textContent = 'Введіть адресу для рахунку'; err.style.display = 'block'; return; }


  const btn = document.getElementById('pay-submit-btn');
  const origText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '⏳ Обробка платежу...';

  setTimeout(() => completeDonation(btn, origText), 1200);
}


function luhnCheck(num) {
  let sum = 0, alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = parseInt(num[i]);
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d; alt = !alt;
  }
  return sum % 10 === 0;
}

async function completeDonation(btn, origText) {
  const err = document.getElementById('pay-error');
  try {
    const res = await fetch(API + '/events/' + currentEventId + '/donate', {
      method:'POST', headers:getHeaders(),
      body:JSON.stringify({amount: pendingDonation.amount, message: pendingDonation.msg, anonymous: pendingDonation.anon})
    });
    const data = await res.json();
    btn.disabled = false; btn.innerHTML = origText;
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    closeModal('payment-modal');
    const suc = document.getElementById('donate-success');
    suc.textContent = '💛 Дякуємо! ₴' + fmt(pendingDonation.amount) + ' успішно зараховано!';
    suc.style.display = 'block';
    showToast('Платіж успішний! Донат зараховано 💛', 'success');
    loadStats();
    pendingDonation = null;
    setTimeout(() => openEvent(currentEventId), 800);
  } catch {
    btn.disabled = false; btn.innerHTML = origText;
    err.textContent = 'Помилка з\'єднання'; err.style.display = 'block';
  }
}

function setAmount(val) {
  document.getElementById('donate-amount').value = val;
  document.querySelectorAll('.amount-pill').forEach(p => {
    p.classList.toggle('selected', parseInt(p.textContent.replace(/\D/g,'')) === val);
  });
}


async function registerVolunteer() {
  if (!currentUser) return;
  const skills = document.getElementById('vol-skills').value;
  const err = document.getElementById('vol-error');
  err.style.display = 'none';
  try {
    const res = await fetch(API + '/events/' + currentEventId + '/volunteer', {
      method:'POST', headers:getHeaders(), body:JSON.stringify({skills})
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    closeModal('volunteer-modal');
    showToast('Ви зареєстровані як волонтер! 🙌', 'success');
    openEvent(currentEventId);
  } catch { err.textContent = 'Помилка з\'єднання'; err.style.display = 'block'; }
}

async function unregisterVolunteer() {
  try {
    await fetch(API + '/events/' + currentEventId + '/volunteer', {method:'DELETE', headers:getHeaders()});
    showToast('Реєстрацію скасовано');
    openEvent(currentEventId);
  } catch {}
}


async function submitReport() {
  const title = document.getElementById('rep-title').value.trim();
  const content = document.getElementById('rep-content').value.trim();
  const amount_spent = parseFloat(document.getElementById('rep-amount').value) || 0;
  const err = document.getElementById('rep-error');
  err.style.display = 'none';
  if (!title) { err.textContent = 'Введіть заголовок'; err.style.display = 'block'; return; }
  try {
    const res = await fetch(API + '/events/' + currentEventId + '/reports', {
      method:'POST', headers:getHeaders(), body:JSON.stringify({title, content, amount_spent})
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    closeModal('report-modal');
    showToast('Звіт опубліковано! 📊', 'success');
    openEvent(currentEventId);
  } catch { err.textContent = 'Помилка з\'єднання'; err.style.display = 'block'; }
}
async function loadProfile() {
  try {
    const res = await fetch(API + '/me', {headers:getHeaders()});
    const u = await res.json();
    document.getElementById('profile-avatar-big').textContent = initials(u.name);
    document.getElementById('profile-name').textContent = u.name;
    document.getElementById('profile-role').textContent = u.role === 'superadmin' ? '👑 Головний адміністратор' : (u.role === 'admin' ? '⚙️ Адміністратор' : '❤️ Учасник');
    document.getElementById('profile-email').textContent = u.email;
    document.getElementById('profile-bio').textContent = u.bio || '';
    document.getElementById('p-donated').textContent = '₴' + fmt(u.total_donated);
    document.getElementById('p-events').textContent = u.my_events_count || 0;
    document.getElementById('p-donations-cnt').textContent = u.donations_count || 0;
    document.getElementById('p-vol-cnt').textContent = u.volunteer_count || 0;


    document.getElementById('ep-name').value = u.name || '';
    document.getElementById('ep-phone').value = u.phone || '';
    document.getElementById('ep-bio').value = u.bio || '';

    const dl = document.getElementById('my-donations-list');
    if (u.my_donations && u.my_donations.length) {
      dl.innerHTML = u.my_donations.map(d => {
        const title = d.event_deleted
          ? '<span style="color:var(--muted);font-style:italic">🗑 Захід видалено</span>'
          : d.event_title;
        return `
        <div class="my-donation-item">
          <div>
            <div style="font-weight:500;font-size:0.84rem">${title}</div>
            <div style="font-size:0.73rem;color:var(--muted)">${fmtDate(d.created_at)}</div>
          </div>
          <div style="color:var(--green);font-weight:600;font-size:0.9rem">+₴${fmt(d.amount)}</div>
        </div>`;
      }).join('');
    } else {
      dl.innerHTML = '<div class="empty-state" style="padding:20px"><p>Ще не було донатів</p></div>';
    }
  } catch {}
}

async function saveProfile() {
  const name = document.getElementById('ep-name').value.trim();
  const phone = document.getElementById('ep-phone').value.trim();
  const bio = document.getElementById('ep-bio').value.trim();
  const err = document.getElementById('ep-error');
  const suc = document.getElementById('ep-success');
  err.style.display = 'none'; suc.style.display = 'none';
  try {
    const res = await fetch(API + '/me', {method:'PUT', headers:getHeaders(), body:JSON.stringify({name, phone, bio})});
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.style.display = 'block'; return; }
    suc.textContent = 'Профіль збережено ✓';
    suc.style.display = 'block';
    currentUser.name = name;
    localStorage.setItem('user', JSON.stringify(currentUser));
    document.getElementById('user-avatar').textContent = initials(name);
    loadProfile();
  } catch { err.textContent = 'Помилка'; err.style.display = 'block'; }
}
async function loadStats() {
  try {
    const res = await fetch(API + '/stats');
    const s = await res.json();
    document.getElementById('s-events').textContent = s.total_events;
    document.getElementById('s-active').textContent = s.active_events;
    document.getElementById('s-raised').textContent = fmt(s.total_raised);
    document.getElementById('s-donors').textContent = s.total_donors;
  } catch {}
}


async function loadHomeLeaderboard() {
  try {
    const res = await fetch(API + '/leaderboard');
    const data = await res.json();
    const rankClasses = ['r1','r2','r3'];
    document.getElementById('home-leaderboard').innerHTML = data.slice(0,5).map((d,i) => `
      <div class="lb-item">
        <div class="lb-rank ${rankClasses[i]||'rn'}">${i<3?['🥇','🥈','🥉'][i]:i+1}</div>
        <div class="lb-name">${d.name}</div>
        <div>
          <div class="lb-total">₴${fmt(d.total)}</div>
          <div class="lb-count">${d.count} донатів</div>
        </div>
      </div>`).join('') || '<div class="empty-state"><p>Поки немає даних</p></div>';
  } catch {}
}

async function loadFullLeaderboard() {
  try {
    const res = await fetch(API + '/leaderboard');
    const data = await res.json();
    const rankClasses = ['r1','r2','r3'];
    document.getElementById('full-leaderboard').innerHTML = data.map((d,i) => `
      <div class="lb-item">
        <div class="lb-rank ${rankClasses[i]||'rn'}">${i<3?['🥇','🥈','🥉'][i]:i+1}</div>
        <div class="lb-name">${d.name}</div>
        <div>
          <div class="lb-total">₴${fmt(d.total)}</div>
          <div class="lb-count">${d.count} донатів</div>
        </div>
      </div>`).join('') || '<div class="empty-state"><p>Поки немає даних</p></div>';
  } catch {}
}


async function loadAdmin() {
  try {
    const [sRes, eRes, uRes] = await Promise.all([
      fetch(API + '/stats'),
      fetch(API + '/events?status=all', {headers:getHeaders()}),
      fetch(API + '/admin/users', {headers:getHeaders()})
    ]);
    const stats = await sRes.json();
    const events = await eRes.json();
    const users = await uRes.json();

    document.getElementById('admin-stats').innerHTML = [
      ['📋', 'Заходів', stats.total_events],
      ['✅', 'Активних', stats.active_events],
      ['💰', 'Зібрано', '₴'+fmt(stats.total_raised)],
      ['👥', 'Донорів', stats.total_donors],
      ['🙋', 'Волонтерів', stats.total_volunteers],
      ['💸', 'Транзакцій', stats.total_donations],
    ].map(([icon,label,val]) => `
      <div class="admin-stat">
        <div style="font-size:1.5rem;margin-bottom:8px">${icon}</div>
        <div class="admin-stat-val">${val}</div>
        <div class="admin-stat-lbl">${label}</div>
      </div>`).join('');

    document.getElementById('admin-events-table').innerHTML = events.map(e => `
      <tr>
        <td style="color:var(--muted)">#${e.id}</td>
        <td><span style="font-weight:500">${e.title}</span></td>
        <td><span class="badge badge-orange">${e.category||'—'}</span></td>
        <td style="font-size:0.8rem">₴${fmt(e.collected_amount)} / ₴${fmt(e.goal_amount)}</td>
        <td><span class="event-status status-${e.status}">${{active:'Активний',completed:'Завершено',cancelled:'Скасовано'}[e.status]||e.status}</span></td>
        <td style="display:flex;gap:6px;flex-wrap:wrap">
          ${e.status!=='completed'?`<button class="btn btn-green btn-sm" onclick="adminSetStatus(${e.id},'completed')">✓</button>`:''}
          ${e.status!=='cancelled'?`<button class="btn btn-danger btn-sm" onclick="adminSetStatus(${e.id},'cancelled')">✕</button>`:''}
          <button class="btn btn-danger btn-sm" onclick="adminDeleteEvent(${e.id})">🗑</button>
        </td>
      </tr>`).join('');

    const roleBadge = (r) => {
      if (r === 'superadmin') return '<span class="badge badge-orange">головний адмін</span>';
      if (r === 'admin') return '<span class="badge badge-blue">адмін</span>';
      return '<span class="badge badge-green">користувач</span>';
    };
    const roleActions = (u) => {

      if (!isSuperAdmin()) return '<span style="color:var(--muted);font-size:0.78rem">—</span>';
      if (u.role === 'superadmin') return '<span style="color:var(--muted);font-size:0.78rem">головний адмін</span>';
      if (u.role === 'admin') return `<button class="btn btn-danger btn-sm" onclick="adminSetRole(${u.id},'user')">Зняти адміна</button>`;
      return `<button class="btn btn-outline btn-sm" onclick="adminSetRole(${u.id},'admin')">Зробити адміном</button>`;
    };
    document.getElementById('admin-users-table').innerHTML = users.map(u => `
      <tr>
        <td style="color:var(--muted)">#${u.id}</td>
        <td style="font-weight:500">${u.name}</td>
        <td style="color:var(--muted2);font-size:0.8rem">${u.email}</td>
        <td>${roleBadge(u.role)}</td>
        <td style="color:var(--green)">₴${fmt(u.total_donated)}</td>
        <td>${roleActions(u)}</td>
      </tr>`).join('');
  } catch(err) { console.error(err); }
}

async function adminSetStatus(id, status) {
  let body = {status};
  if (status === 'cancelled') {
    const reason = prompt('Вкажіть причину скасування заходу:');
    if (reason === null) return;
    if (!reason.trim() || reason.trim().length < 5) { showToast('Причина закоротка (мінімум 5 символів)', 'error'); return; }
    body.cancel_reason = reason.trim();
  }
  const res = await fetch(API + '/events/' + id + '/status', {method:'PATCH', headers:getHeaders(), body:JSON.stringify(body)});
  const data = await res.json();
  if (!res.ok) { showToast(data.error, 'error'); return; }
  showToast('Статус оновлено');
  loadAdmin();
}

async function adminDeleteEvent(id) {
  if (!confirm('Видалити захід? Це незворотньо.')) return;
  await fetch(API + '/events/' + id, {method:'DELETE', headers:getHeaders()});
  showToast('Захід видалено', 'error');
  loadAdmin();
}

async function adminSetRole(id, role) {
  await fetch(API + '/admin/users/' + id + '/role', {method:'PATCH', headers:getHeaders(), body:JSON.stringify({role})});
  showToast('Роль оновлено');
  loadAdmin();
}

function switchAdminTab(btn, tabId) {
  document.querySelectorAll('#page-admin .tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('#page-admin .tab-content').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById(tabId).classList.add('active');
}
updateAuthUI();
loadStats();
loadHomeEvents();
loadHomeLeaderboard();
