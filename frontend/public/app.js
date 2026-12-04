// Frontend TaskFlow : appelle l'API via /api (Nginx redirige vers le service backend)
const API = '/api';

const STATUS_LABELS = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' };
const PRIORITY_LABELS = { basse: 'Basse', moyenne: 'Moyenne', haute: 'Haute' };

const $ = (sel) => document.querySelector(sel);
const listEl = $('#task-list');
const modal = $('#modal');
const form = $('#task-form');
const confirmDlg = $('#confirm');

let editingId = null;
let deletingId = null;

// ---------- Appels API ----------
async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.errors ? data.errors.join(' · ') : data.error || `Erreur ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

// ---------- Affichage ----------
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function formatDate(d) {
  if (!d) return null;
  return new Date(d.slice(0, 10) + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function isLate(task) {
  if (!task.due_date || task.status === 'terminee') return false;
  const today = new Date().toLocaleDateString('sv'); // format AAAA-MM-JJ
  return task.due_date.slice(0, 10) < today;
}

function renderTasks(tasks) {
  $('#empty').classList.toggle('hidden', tasks.length > 0);
  listEl.innerHTML = tasks.map((t) => `
    <article class="task ${t.status}" data-id="${t.id}">
      <select class="status-select" data-action="status" aria-label="Statut">
        ${Object.entries(STATUS_LABELS).map(([v, l]) =>
          `<option value="${v}" ${v === t.status ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <div>
        <p class="task-title">${escapeHtml(t.title)}</p>
        ${t.description ? `<p class="task-desc">${escapeHtml(t.description)}</p>` : ''}
        <div class="meta">
          <span class="badge ${t.priority}">Priorité ${PRIORITY_LABELS[t.priority]}</span>
          ${t.due_date ? `<span class="badge">Échéance ${formatDate(t.due_date)}</span>` : ''}
          ${isLate(t) ? '<span class="badge late">En retard</span>' : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="icon-btn" data-action="edit" title="Modifier">✎</button>
        <button class="icon-btn" data-action="delete" title="Supprimer">🗑</button>
      </div>
    </article>`).join('');
}

function renderStats(s) {
  $('#st-total').textContent = s.total;
  $('#st-todo').textContent = s.a_faire;
  $('#st-doing').textContent = s.en_cours;
  $('#st-done').textContent = s.terminee;
  $('#st-late').textContent = s.en_retard;
  $('#progress-bar').style.width = s.total ? `${Math.round((s.terminee / s.total) * 100)}%` : '0';
}

function showError(msg) {
  const el = $('#error');
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

// ---------- Chargement ----------
let currentTasks = [];

async function load() {
  const params = new URLSearchParams();
  if ($('#f-status').value) params.set('status', $('#f-status').value);
  if ($('#f-priority').value) params.set('priority', $('#f-priority').value);
  if ($('#f-search').value.trim()) params.set('q', $('#f-search').value.trim());
  try {
    const [tasks, stats] = await Promise.all([
      api('/tasks' + (params.toString() ? `?${params}` : '')),
      api('/tasks/stats'),
    ]);
    currentTasks = tasks;
    renderTasks(tasks);
    renderStats(stats);
    showError('');
  } catch (err) {
    showError(`Impossible de joindre l'API : ${err.message}`);
  }
  loadInfo();
}

async function loadInfo() {
  try {
    const info = await api('/info');
    $('#info-host').textContent = info.hostname;
    $('#info-version').textContent = info.version;
    $('#info-env').textContent = info.environment;
  } catch {
    $('#info-host').textContent = 'indisponible';
  }
}

// ---------- Formulaire ----------
function openForm(task = null) {
  editingId = task ? task.id : null;
  $('#modal-title').textContent = task ? 'Modifier la tâche' : 'Nouvelle tâche';
  form.reset();
  $('#form-error').classList.add('hidden');
  if (task) {
    form.title.value = task.title;
    form.description.value = task.description || '';
    form.priority.value = task.priority;
    form.status.value = task.status;
    form.due_date.value = task.due_date ? task.due_date.slice(0, 10) : '';
  }
  modal.showModal();
  form.title.focus();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(form));
  try {
    if (editingId) {
      await api(`/tasks/${editingId}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      await api('/tasks', { method: 'POST', body: JSON.stringify(body) });
    }
    modal.close();
    load();
  } catch (err) {
    const el = $('#form-error');
    el.textContent = err.message;
    el.classList.remove('hidden');
  }
});

$('#btn-new').addEventListener('click', () => openForm());
$('#btn-cancel').addEventListener('click', () => modal.close());

// ---------- Actions sur une tâche ----------
listEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.dataset.action === 'status') return;
  const id = Number(btn.closest('.task').dataset.id);
  const task = currentTasks.find((t) => t.id === id);
  if (btn.dataset.action === 'edit') openForm(task);
  if (btn.dataset.action === 'delete') {
    deletingId = id;
    $('#confirm-title').textContent = task.title;
    confirmDlg.showModal();
  }
});

listEl.addEventListener('change', async (e) => {
  if (e.target.dataset.action !== 'status') return;
  const id = e.target.closest('.task').dataset.id;
  try {
    await api(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify({ status: e.target.value }) });
    load();
  } catch (err) { showError(err.message); }
});

$('#confirm-no').addEventListener('click', () => confirmDlg.close());
$('#confirm-yes').addEventListener('click', async () => {
  try {
    await api(`/tasks/${deletingId}`, { method: 'DELETE' });
    confirmDlg.close();
    load();
  } catch (err) { showError(err.message); }
});

// ---------- Filtres ----------
let searchTimer;
$('#f-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(load, 250);
});
$('#f-status').addEventListener('change', load);
$('#f-priority').addEventListener('change', load);

// ---------- Démo Kubernetes : 10 appels à /api/info ----------
$('#btn-lb').addEventListener('click', async () => {
  const out = $('#lb-result');
  out.innerHTML = '';
  for (let i = 0; i < 10; i++) {
    try {
      const info = await api('/info');
      out.insertAdjacentHTML('beforeend', `<span>${escapeHtml(info.hostname)} (${escapeHtml(info.version)})</span>`);
    } catch {
      out.insertAdjacentHTML('beforeend', '<span>erreur</span>');
    }
  }
});

load();
