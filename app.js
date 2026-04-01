'use strict';

// ===== CONSTANTS =====
const STORAGE_KEY = 'taskflow_v1';
const CAT_CFG = {
  study: { label: '勉強', color: '#3b82f6', emoji: '📚' },
  exercise: { label: '運動', color: '#10b981', emoji: '🏃' },
  work: { label: '仕事', color: '#f59e0b', emoji: '💼' },
  personal: { label: '個人', color: '#ec4899', emoji: '👤' },
};
const PRIO_CFG = {
  high: { label: '高', color: '#ef4444' },
  medium: { label: '中', color: '#f59e0b' },
  low: { label: '低', color: '#6b7280' },
};
const FREQ_LABEL = { daily: '毎日', weekdays: '平日', weekends: '週末', custom: 'カスタム' };
const DAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];
const GOAL_COLORS = ['#7c3aed', '#2563eb', '#059669', '#d97706', '#dc2626', '#db2777', '#0891b2'];

// ===== STATE =====
let state = { tasks: [], routines: [], goals: [], completions: {} };

// ===== UTILS =====
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const fmtDate = d => d.toISOString().slice(0, 10);
const today = () => fmtDate(new Date());
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((new Date(dateStr + 'T00:00:00') - now) / 86400000);
}
function fmtDisplayDate(s) {
  if (!s) return '';
  const d = new Date(s + 'T00:00:00');
  return d.toLocaleDateString('ja-JP', { month: 'short', day: 'numeric', weekday: 'short' });
}

// ===== DATA STORAGE & SYNC =====
const GAS_URL = 'https://script.google.com/macros/s/AKfycbx-BYoOMWOaDmwWMd86KIZhF9E04IAYdajmpopC9HWOKQ8_UGWJYUTEffeFaCfzlLwQLw/exec';

function loadData() {
  // 1. ローカルから瞬時に表示
  try { const s = localStorage.getItem(STORAGE_KEY); if (s) Object.assign(state, JSON.parse(s)); } catch (e) { }
  // 2. クラウドから最新データ同期
  if (navigator.onLine) syncFromCloud();
}

function saveData(isCloudSync = false) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { }
  // ユーザーの操作による保存ならクラウドへアップロード
  if (!isCloudSync && navigator.onLine) syncToCloud();
}

let syncTimer = null;
async function syncFromCloud() {
  try {
    const res = await fetch(GAS_URL);
    if (!res.ok) return;
    const cloudState = await res.json();
    if (cloudState && Object.keys(cloudState).length > 0) {
      Object.assign(state, cloudState);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      renderAll();
    }
  } catch (e) { console.error('Sync Load Error', e); }
}

function syncToCloud() {
  clearTimeout(syncTimer);
  // 1秒遅延で連続アクセス（タイピング中など）を防止
  syncTimer = setTimeout(async () => {
    try {
      await fetch(GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(state)
      });
    } catch (e) { console.error('Sync Save Error', e); }
  }, 1000);
}

// ===== TASK CRUD =====
function addTask(d) {
  const t = {
    id: uid(), title: d.title, category: d.category || 'personal', priority: d.priority || 'medium',
    dueDate: d.dueDate || null, goalId: d.goalId || null, notes: d.notes || '',
    completed: false, completedAt: null, createdAt: new Date().toISOString()
  };
  state.tasks.push(t); saveData(); return t;
}
function updateTask(id, d) {
  const i = state.tasks.findIndex(t => t.id === id);
  if (i !== -1) { state.tasks[i] = { ...state.tasks[i], ...d }; saveData(); }
}
function deleteTask(id) { state.tasks = state.tasks.filter(t => t.id !== id); saveData(); }
function toggleTask(id) {
  const t = state.tasks.find(t => t.id === id); if (!t) return;
  t.completed = !t.completed; t.completedAt = t.completed ? new Date().toISOString() : null; saveData();
}

// ===== ROUTINE CRUD =====
function isScheduled(r, date) {
  const dow = date.getDay();
  if (r.frequency === 'daily') return true;
  if (r.frequency === 'weekdays') return dow >= 1 && dow <= 5;
  if (r.frequency === 'weekends') return dow === 0 || dow === 6;
  if (r.frequency === 'custom') return (r.daysOfWeek || []).includes(dow);
  return true;
}
function isCompleteToday(id) { return (state.completions[id] || []).includes(today()); }
function toggleRoutine(id) {
  const t = today();
  if (!state.completions[id]) state.completions[id] = [];
  const arr = state.completions[id], i = arr.indexOf(t);
  i === -1 ? arr.push(t) : arr.splice(i, 1);
  saveData();
}
function getStreak(r) {
  const done = new Set(state.completions[r.id] || []);
  const cur = new Date(); const td = today();
  if (isScheduled(r, cur) && !done.has(td)) cur.setDate(cur.getDate() - 1);
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const ds = fmtDate(cur);
    if (isScheduled(r, cur)) { if (done.has(ds)) streak++; else break; }
    cur.setDate(cur.getDate() - 1);
  }
  return streak;
}
function todayRoutines() { return state.routines.filter(r => isScheduled(r, new Date())); }
function addRoutine(d) {
  const r = {
    id: uid(), title: d.title, category: d.category || 'personal',
    frequency: d.frequency || 'daily', daysOfWeek: d.daysOfWeek || [],
    goalId: d.goalId || null, notes: d.notes || '', createdAt: new Date().toISOString()
  };
  state.routines.push(r); saveData(); return r;
}
function updateRoutine(id, d) {
  const i = state.routines.findIndex(r => r.id === id);
  if (i !== -1) { state.routines[i] = { ...state.routines[i], ...d }; saveData(); }
}
function deleteRoutine(id) { state.routines = state.routines.filter(r => r.id !== id); delete state.completions[id]; saveData(); }

// ===== GOAL CRUD =====
function addGoal(d) {
  const g = {
    id: uid(), title: d.title, description: d.description || '',
    targetDate: d.targetDate || null, color: d.color || GOAL_COLORS[0], createdAt: new Date().toISOString()
  };
  state.goals.push(g); saveData(); return g;
}
function updateGoal(id, d) {
  const i = state.goals.findIndex(g => g.id === id);
  if (i !== -1) { state.goals[i] = { ...state.goals[i], ...d }; saveData(); }
}
function deleteGoal(id) { state.goals = state.goals.filter(g => g.id !== id); saveData(); }
function goalProgress(goalId) {
  const linked = state.tasks.filter(t => t.goalId === goalId);
  return linked.length ? Math.round(linked.filter(t => t.completed).length / linked.length * 100) : null;
}

// ===== ACTIVITY DATA =====
function activityData(days = 28) {
  const res = {}; const d = new Date();
  for (let i = 0; i < days; i++) {
    const ds = fmtDate(d);
    const rc = state.routines.filter(r => (state.completions[r.id] || []).includes(ds)).length;
    const tc = state.tasks.filter(t => t.completedAt && t.completedAt.slice(0, 10) === ds).length;
    res[ds] = rc + tc;
    d.setDate(d.getDate() - 1);
  }
  return res;
}

// ===== RENDER HELPERS =====
function badge(cat) {
  const c = CAT_CFG[cat] || CAT_CFG.personal;
  return `<span class="badge" style="--badge-color:${c.color}">${c.emoji} ${c.label}</span>`;
}
function dueLbl(ds) {
  if (!ds) return '';
  const n = daysUntil(ds);
  if (n < 0) return `<span class="due-label overdue">期限切れ ${Math.abs(n)}日前</span>`;
  if (n === 0) return `<span class="due-label today">今日締切</span>`;
  if (n === 1) return `<span class="due-label soon">明日締切</span>`;
  return `<span class="due-label">${fmtDisplayDate(ds)}</span>`;
}
function goalOpts(selected) {
  return state.goals.map(g => `<option value="${g.id}" ${selected === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('');
}

// ===== RENDER TODAY =====
function renderToday() {
  const tr = todayRoutines();
  const td = today();

  // Progress calculation
  const doneR = tr.filter(r => isCompleteToday(r.id)).length;
  const todayTasks = state.tasks.filter(t => !t.completed && t.dueDate === td);
  const doneTToday = state.tasks.filter(t => t.completed && t.completedAt && t.completedAt.slice(0, 10) === td).length;
  const total = tr.length + todayTasks.length + doneTToday;
  const done = doneR + doneTToday;
  const pct = total > 0 ? Math.round(done / total * 100) : 0;

  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('ring-pct').textContent = pct + '%';
  document.getElementById('progress-subtitle').textContent = `${done} / ${total} 完了`;
  const C = 2 * Math.PI * 26;
  const ring = document.getElementById('ring-fill');
  ring.style.strokeDasharray = C;
  ring.style.strokeDashoffset = C * (1 - pct / 100);

  // Routines
  document.getElementById('routine-today-count').textContent = tr.length;
  const rEl = document.getElementById('today-routines');
  rEl.innerHTML = tr.length === 0
    ? '<div class="empty-state"><p>習慣タブからルーティーンを追加しましょう</p></div>'
    : tr.map(r => {
      const done = isCompleteToday(r.id);
      const streak = getStreak(r);
      const c = CAT_CFG[r.category] || CAT_CFG.personal;
      return `<div class="task-item routine-item ${done ? 'completed' : ''}">
          <div class="routine-color-bar" style="background:${c.color}"></div>
          <button class="check-btn ${done ? 'checked' : ''}" onclick="onRoutineCheck('${r.id}')">
            <div class="check-btn-inner">
              ${done ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
            </div>
          </button>
          <div class="task-info">
            <div class="task-title">${esc(r.title)}</div>
            <div class="task-meta">${badge(r.category)}${streak > 0 ? `<span class="streak-badge">🔥 ${streak}日</span>` : ''}</div>
          </div>
        </div>`;
    }).join('');

  // Today tasks
  const overdue = state.tasks.filter(t => !t.completed && t.dueDate && daysUntil(t.dueDate) < 0);
  const dueTd = state.tasks.filter(t => !t.completed && t.dueDate === td);
  const merged = [...new Map([...overdue, ...dueTd].map(t => [t.id, t])).values()];
  const tEl = document.getElementById('today-tasks');
  tEl.innerHTML = merged.length === 0
    ? '<div class="empty-state"><p>今日締切のタスクはありません</p></div>'
    : merged.map(t => taskItemHtml(t)).join('');

  renderHeatmap();
}

// ===== RENDER TASKS =====
function renderTasks() {
  const search = document.getElementById('search-input').value.toLowerCase();
  const cat = document.getElementById('filter-cat').value;
  const prio = document.getElementById('filter-prio').value;
  const status = document.getElementById('filter-status').value;

  let list = state.tasks.filter(t => {
    if (search && !t.title.toLowerCase().includes(search)) return false;
    if (cat && t.category !== cat) return false;
    if (prio && t.priority !== prio) return false;
    if (status === 'active' && t.completed) return false;
    if (status === 'completed' && !t.completed) return false;
    return true;
  });
  const prioOrd = { high: 0, medium: 1, low: 2 };
  list.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const pd = (prioOrd[a.priority] || 1) - (prioOrd[b.priority] || 1); if (pd) return pd;
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.dueDate ? -1 : b.dueDate ? 1 : 0;
  });

  const el = document.getElementById('task-list');
  el.innerHTML = list.length === 0
    ? '<div class="empty-state"><p>タスクがありません</p><p class="empty-hint">＋ボタンでタスクを追加しましょう</p></div>'
    : list.map(t => taskItemHtml(t)).join('');
}

function taskItemHtml(t) {
  const pc = PRIO_CFG[t.priority] || PRIO_CFG.medium;
  const goal = t.goalId ? state.goals.find(g => g.id === t.goalId) : null;
  return `<div class="task-item ${t.completed ? 'completed' : ''}">
    <button class="check-btn ${t.completed ? 'checked' : ''}" onclick="onTaskCheck('${t.id}')">
      <div class="check-btn-inner">
        ${t.completed ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
      </div>
    </button>
    <div class="task-info" onclick="openEditTask('${t.id}')">
      <div class="task-title-row">
        <span class="priority-dot" style="background:${pc.color}"></span>
        <span class="task-title">${esc(t.title)}</span>
      </div>
      <div class="task-meta">
        ${badge(t.category)}${dueLbl(t.dueDate)}
        ${goal ? `<span class="goal-tag" style="color:${goal.color}">🎯 ${esc(goal.title)}</span>` : ''}
      </div>
    </div>
    <button class="icon-btn danger" onclick="onDeleteTask('${t.id}')" title="削除">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
    </button>
  </div>`;
}

// ===== RENDER ROUTINES =====
function renderRoutines() {
  const el = document.getElementById('routine-list');
  if (!state.routines.length) {
    el.innerHTML = '<div class="empty-state"><p>ルーティーンがありません</p><p class="empty-hint">＋ボタンで習慣を登録しましょう</p></div>';
    return;
  }
  el.innerHTML = state.routines.map(r => {
    const streak = getStreak(r); const doneToday = isCompleteToday(r.id);
    const c = CAT_CFG[r.category] || CAT_CFG.personal;
    const freqLbl = r.frequency === 'custom' ? (r.daysOfWeek || []).map(d => DAY_NAMES[d]).join('・') : FREQ_LABEL[r.frequency] || '毎日';
    return `<div class="task-item routine-item">
      <div class="routine-color-bar" style="background:${c.color}"></div>
      <div class="task-info">
        <div class="task-title">${esc(r.title)}</div>
        <div class="task-meta">${badge(r.category)}<span class="freq-badge">${freqLbl}</span>${streak > 0 ? `<span class="streak-badge">🔥 ${streak}日連続</span>` : ''}</div>
      </div>
      <div class="routine-actions">
        ${doneToday ? '<span class="done-today">✓ 完了</span>' : ''}
        <button class="icon-btn" onclick="openEditRoutine('${r.id}')" title="編集">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="icon-btn danger" onclick="onDeleteRoutine('${r.id}')" title="削除">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
        </button>
      </div>
    </div>`;
  }).join('');
}

// ===== RENDER GOALS =====
function renderGoals() {
  const el = document.getElementById('goal-list');
  if (!state.goals.length) {
    el.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><p>目標が未登録です</p><p class="empty-hint">大きな目標を設定してタスクをリンクしましょう</p></div>';
    return;
  }
  el.innerHTML = state.goals.map(g => {
    const pct = goalProgress(g.id);
    const linked = state.tasks.filter(t => t.goalId === g.id);
    const lRoutines = state.routines.filter(r => r.goalId === g.id);
    const dl = g.targetDate ? daysUntil(g.targetDate) : null;
    return `<div class="goal-card" style="--goal-color:${g.color}">
      <div class="goal-card-header">
        <div class="goal-dot" style="background:${g.color}"></div>
        <span class="goal-title">${esc(g.title)}</span>
        <div class="goal-actions">
          <button class="icon-btn" onclick="openEditGoal('${g.id}')" title="編集">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="icon-btn danger" onclick="onDeleteGoal('${g.id}')" title="削除">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </div>
      ${g.description ? `<p class="goal-desc">${esc(g.description)}</p>` : ''}
      ${dl !== null ? `<div class="goal-deadline ${dl < 0 ? 'overdue' : dl <= 7 ? 'soon' : ''}">${dl < 0 ? `期限切れ ${Math.abs(dl)}日前` : dl === 0 ? '今日が期限' : `残り ${dl}日`}</div>` : ''}
      ${pct !== null ? `<div class="goal-progress"><div class="goal-progress-row"><span>タスク達成率</span><span>${pct}%</span></div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${g.color}"></div></div></div>` : ''}
      <div class="goal-stats">
        <div class="goal-stat"><span class="goal-stat-num">${linked.length}</span><span class="goal-stat-label">タスク</span></div>
        <div class="goal-stat"><span class="goal-stat-num">${lRoutines.length}</span><span class="goal-stat-label">習慣</span></div>
        <div class="goal-stat"><span class="goal-stat-num">${linked.filter(t => t.completed).length}</span><span class="goal-stat-label">完了</span></div>
      </div>
    </div>`;
  }).join('');
}

// ===== RENDER HEATMAP =====
function renderHeatmap() {
  const el = document.getElementById('heatmap');
  const act = activityData(28);
  const max = Math.max(...Object.values(act), 1);
  const days = [];
  const d = new Date();
  for (let i = 27; i >= 0; i--) {
    const cur = new Date(d); cur.setDate(d.getDate() - i);
    const ds = fmtDate(cur);
    const cnt = act[ds] || 0;
    const intensity = Math.min(4, Math.round(cnt / max * 4));
    days.push(`<div class="cal-cell i${intensity}" title="${cur.getMonth() + 1}/${cur.getDate()} — ${cnt}個完了"></div>`);
  }
  el.innerHTML = days.join('');
}

// ===== RENDER ALL =====
function renderAll() { renderToday(); renderTasks(); renderRoutines(); renderGoals(); }

// ===== MODAL =====
function openModal(title, bodyHtml, afterRender) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-overlay').classList.add('active');
  afterRender?.();
}
function closeModal() { document.getElementById('modal-overlay').classList.remove('active'); }

// ===== TASK MODAL =====
function taskFormHtml(t = null) {
  return `<form id="tf" onsubmit="submitTask(event,'${t?.id || ''}')">
    <div class="form-group"><label class="form-label">タイトル *</label>
      <input id="f-title" class="form-input" value="${esc(t?.title || '')}" placeholder="タスク名を入力" required autofocus></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">カテゴリ</label>
        <select id="f-cat" class="form-input">
          <option value="study" ${t?.category === 'study' ? 'selected' : ''}>📚 勉強</option>
          <option value="exercise" ${t?.category === 'exercise' ? 'selected' : ''}>🏃 運動</option>
          <option value="work" ${t?.category === 'work' ? 'selected' : ''}>💼 仕事</option>
          <option value="personal" ${!t || t?.category === 'personal' ? 'selected' : ''}>👤 個人</option>
        </select></div>
      <div class="form-group"><label class="form-label">優先度</label>
        <select id="f-prio" class="form-input">
          <option value="high" ${t?.priority === 'high' ? 'selected' : ''}>🔴 高</option>
          <option value="medium" ${!t || t?.priority === 'medium' ? 'selected' : ''}>🟡 中</option>
          <option value="low" ${t?.priority === 'low' ? 'selected' : ''}>⚪ 低</option>
        </select></div>
    </div>
    <div class="form-group"><label class="form-label">期日</label>
      <input id="f-due" type="date" class="form-input" value="${t?.dueDate || ''}"></div>
    ${state.goals.length ? `<div class="form-group"><label class="form-label">目標に紐付ける</label>
      <select id="f-goal" class="form-input"><option value="">なし</option>${goalOpts(t?.goalId)}</select></div>` : ''}
    <div class="form-group"><label class="form-label">メモ</label>
      <textarea id="f-notes" class="form-input form-textarea" placeholder="任意">${esc(t?.notes || '')}</textarea></div>
    <div class="form-actions">
      <button type="button" class="btn-secondary" onclick="closeModal()">キャンセル</button>
      <button type="submit" class="btn-primary">${t ? '保存' : '追加'}</button>
    </div>
  </form>`;
}
function openEditTask(id) {
  const t = state.tasks.find(t => t.id === id); if (!t) return;
  openModal('タスクを編集', taskFormHtml(t));
}
function submitTask(e, id) {
  e.preventDefault();
  const d = {
    title: document.getElementById('f-title').value.trim(),
    category: document.getElementById('f-cat').value,
    priority: document.getElementById('f-prio').value,
    dueDate: document.getElementById('f-due').value || null,
    goalId: document.getElementById('f-goal')?.value || null,
    notes: document.getElementById('f-notes').value
  };
  if (!d.title) return;
  if (id) { updateTask(id, d); toast('タスクを更新しました'); }
  else { addTask(d); toast('タスクを追加しました ✓'); }
  closeModal(); renderAll();
}

// ===== ROUTINE MODAL =====
function routineFormHtml(r = null) {
  const dowHtml = [0, 1, 2, 3, 4, 5, 6].map(d => {
    const checked = (r?.daysOfWeek || []).includes(d);
    return `<label class="day-chip ${checked ? 'selected' : ''}"><input type="checkbox" name="dow" value="${d}" ${checked ? 'checked' : ''} onchange="this.parentElement.classList.toggle('selected',this.checked)">${DAY_NAMES[d]}</label>`;
  }).join('');
  return `<form id="rf" onsubmit="submitRoutine(event,'${r?.id || ''}')">
    <div class="form-group"><label class="form-label">タイトル *</label>
      <input id="f-title" class="form-input" value="${esc(r?.title || '')}" placeholder="例: TOEIC単語学習" required autofocus></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">カテゴリ</label>
        <select id="f-cat" class="form-input">
          <option value="study" ${r?.category === 'study' ? 'selected' : ''}>📚 勉強</option>
          <option value="exercise" ${r?.category === 'exercise' ? 'selected' : ''}>🏃 運動</option>
          <option value="work" ${r?.category === 'work' ? 'selected' : ''}>💼 仕事</option>
          <option value="personal" ${!r || r?.category === 'personal' ? 'selected' : ''}>👤 個人</option>
        </select></div>
      <div class="form-group"><label class="form-label">頻度</label>
        <select id="f-freq" class="form-input" onchange="toggleCustomDays(this.value)">
          <option value="daily" ${!r || r?.frequency === 'daily' ? 'selected' : ''}>毎日</option>
          <option value="weekdays" ${r?.frequency === 'weekdays' ? 'selected' : ''}>平日のみ</option>
          <option value="weekends" ${r?.frequency === 'weekends' ? 'selected' : ''}>週末のみ</option>
          <option value="custom" ${r?.frequency === 'custom' ? 'selected' : ''}>カスタム</option>
        </select></div>
    </div>
    <div id="custom-days" class="form-group" style="display:${r?.frequency === 'custom' ? 'block' : 'none'}">
      <label class="form-label">実施曜日</label>
      <div class="day-chips">${dowHtml}</div>
    </div>
    ${state.goals.length ? `<div class="form-group"><label class="form-label">目標に紐付ける</label>
      <select id="f-goal" class="form-input"><option value="">なし</option>${goalOpts(r?.goalId)}</select></div>` : ''}
    <div class="form-group"><label class="form-label">メモ</label>
      <textarea id="f-notes" class="form-input form-textarea" placeholder="任意">${esc(r?.notes || '')}</textarea></div>
    <div class="form-actions">
      <button type="button" class="btn-secondary" onclick="closeModal()">キャンセル</button>
      <button type="submit" class="btn-primary">${r ? '保存' : '追加'}</button>
    </div>
  </form>`;
}
function toggleCustomDays(v) {
  const el = document.getElementById('custom-days'); if (el) el.style.display = v === 'custom' ? 'block' : 'none';
}
function openEditRoutine(id) {
  const r = state.routines.find(r => r.id === id); if (!r) return;
  openModal('習慣を編集', routineFormHtml(r));
}
function submitRoutine(e, id) {
  e.preventDefault();
  const freq = document.getElementById('f-freq').value;
  const d = {
    title: document.getElementById('f-title').value.trim(),
    category: document.getElementById('f-cat').value, frequency: freq,
    daysOfWeek: freq === 'custom' ? Array.from(document.querySelectorAll('input[name="dow"]:checked')).map(el => +el.value) : [],
    goalId: document.getElementById('f-goal')?.value || null,
    notes: document.getElementById('f-notes').value
  };
  if (!d.title) return;
  if (id) { updateRoutine(id, d); toast('習慣を更新しました'); }
  else { addRoutine(d); toast('習慣を追加しました ✓'); }
  closeModal(); renderAll();
}

// ===== GOAL MODAL =====
function goalFormHtml(g = null) {
  const colorsHtml = GOAL_COLORS.map(c => `<label class="color-chip">
    <input type="radio" name="color" value="${c}" ${(g?.color || GOAL_COLORS[0]) === c ? 'checked' : ''} onchange="document.querySelectorAll('.color-dot').forEach(d=>d.style.border='none');this.nextElementSibling.style.border='2px solid #fff'">
    <span class="color-dot" style="background:${c};border:${(g?.color || GOAL_COLORS[0]) === c ? '2px solid #fff' : '2px solid transparent'}"></span>
  </label>`).join('');
  return `<form id="gf" onsubmit="submitGoal(event,'${g?.id || ''}')">
    <div class="form-group"><label class="form-label">目標タイトル *</label>
      <input id="f-title" class="form-input" value="${esc(g?.title || '')}" placeholder="例: TOEIC 800点取得" required autofocus></div>
    <div class="form-group"><label class="form-label">説明</label>
      <textarea id="f-desc" class="form-input form-textarea" placeholder="任意">${esc(g?.description || '')}</textarea></div>
    <div class="form-group"><label class="form-label">期限</label>
      <input id="f-due" type="date" class="form-input" value="${g?.targetDate || ''}"></div>
    <div class="form-group"><label class="form-label">カラー</label>
      <div class="color-chips">${colorsHtml}</div></div>
    <div class="form-actions">
      <button type="button" class="btn-secondary" onclick="closeModal()">キャンセル</button>
      <button type="submit" class="btn-primary">${g ? '保存' : '追加'}</button>
    </div>
  </form>`;
}
function openEditGoal(id) {
  const g = state.goals.find(g => g.id === id); if (!g) return;
  openModal('目標を編集', goalFormHtml(g));
}
function submitGoal(e, id) {
  e.preventDefault();
  const chosen = document.querySelector('input[name="color"]:checked');
  const d = {
    title: document.getElementById('f-title').value.trim(),
    description: document.getElementById('f-desc').value,
    targetDate: document.getElementById('f-due').value || null,
    color: chosen?.value || GOAL_COLORS[0]
  };
  if (!d.title) return;
  if (id) { updateGoal(id, d); toast('目標を更新しました'); }
  else { addGoal(d); toast('目標を追加しました ✓'); }
  closeModal(); renderAll();
}

// ===== EVENT HANDLERS =====
function onTaskCheck(id) { toggleTask(id); renderAll(); }
function onRoutineCheck(id) { toggleRoutine(id); renderAll(); }
function onDeleteTask(id) {
  if (confirm('このタスクを削除しますか？')) { deleteTask(id); renderAll(); toast('削除しました'); }
}
function onDeleteRoutine(id) {
  if (confirm('この習慣を削除しますか？ 記録も消えます。')) { deleteRoutine(id); renderAll(); toast('削除しました'); }
}
function onDeleteGoal(id) {
  if (confirm('この目標を削除しますか？ 紐付きタスクの関連は解除されます。')) {
    state.tasks.forEach(t => { if (t.goalId === id) t.goalId = null; });
    state.routines.forEach(r => { if (r.goalId === id) r.goalId = null; });
    deleteGoal(id); renderAll(); toast('削除しました');
  }
}

// ===== TOAST =====
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast'); el.textContent = msg;
  el.classList.add('show'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

// ===== TAB SWITCHING =====
function switchTab(name) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
}

// ===== INIT =====
function init() {
  loadData();

  // Update header date
  document.getElementById('today-label').textContent =
    new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

  // Tab buttons
  document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  // Modal close
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  // FABs & add buttons
  document.getElementById('add-task-btn').addEventListener('click', () => openModal('タスクを追加', taskFormHtml()));
  document.getElementById('add-today-task-btn').addEventListener('click', () => {
    const td = today();
    openModal('タスクを追加', taskFormHtml({ dueDate: td, title: '', category: 'personal', priority: 'medium', notes: '', goalId: null }));
  });
  document.getElementById('add-routine-btn').addEventListener('click', () => openModal('習慣を追加', routineFormHtml()));
  document.getElementById('add-goal-btn').addEventListener('click', () => openModal('目標を追加', goalFormHtml()));

  // Filters
  ['search-input', 'filter-cat', 'filter-prio', 'filter-status'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', renderTasks);
  });

  renderAll();

  // スマホでアプリを最前面に戻した時に自動で同期
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) syncFromCloud();
  });
}

document.addEventListener('DOMContentLoaded', init);
