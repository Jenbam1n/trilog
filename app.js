/* ============================================
   TriLog - client Supabase léger (sans dépendance externe)
   ============================================ */
const SUPABASE_URL = 'https://gstsjoctpwkygfgefpdk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_vqxao6KXj6mG0Nos2BsFHA_XU0zLzgQ/';
const REST = SUPABASE_URL + '/rest/v1';
const AUTH = SUPABASE_URL + '/auth/v1';

let accessToken = localStorage.getItem('trilog_token') || null;
let currentUser = localStorage.getItem('trilog_email') || null;

function setSession(data) {
  accessToken = data.access_token;
  localStorage.setItem('trilog_token', data.access_token);
  if (data.refresh_token) localStorage.setItem('trilog_refresh', data.refresh_token);
  if (data.user) { currentUser = data.user.email; localStorage.setItem('trilog_email', data.user.email); }
}
function clearSession() {
  accessToken = null; currentUser = null;
  localStorage.removeItem('trilog_token');
  localStorage.removeItem('trilog_refresh');
  localStorage.removeItem('trilog_email');
}

async function apiFetch(path, options = {}) {
  const headers = Object.assign(
    { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    options.headers || {}
  );
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
  const res = await fetch(path, Object.assign({}, options, { headers }));
  if (res.status === 401 && !path.includes('/auth/')) {
    const refreshed = await tryRefresh();
    if (refreshed) return apiFetch(path, options);
    clearSession();
    throw new Error('session');
  }
  return res;
}

async function tryRefresh() {
  const rt = localStorage.getItem('trilog_refresh');
  if (!rt) return false;
  try {
    const res = await fetch(AUTH + '/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: rt }),
    });
    if (!res.ok) return false;
    setSession(await res.json());
    return true;
  } catch (e) { return false; }
}

async function signIn(email, password) {
  const res = await fetch(AUTH + '/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error('login');
  setSession(await res.json());
}

async function signOut() {
  try { await apiFetch(AUTH + '/logout', { method: 'POST' }); } catch (e) {}
  clearSession();
}

async function selectRows(table, qs) {
  const res = await apiFetch(REST + '/' + table + '?select=*' + (qs ? '&' + qs : ''));
  if (!res.ok) throw new Error('lecture ' + table + ' : ' + res.status);
  return res.json();
}
async function insertRows(table, obj) {
  const res = await apiFetch(REST + '/' + table, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(obj),
  });
  if (!res.ok) { const t = await res.text(); throw new Error('enregistrement ' + table + ' : ' + t.slice(0, 200)); }
  const arr = await res.json();
  return Array.isArray(obj) ? arr : arr[0];
}
async function updateRow(table, id, obj) {
  const res = await apiFetch(REST + '/' + table + '?id=eq.' + id, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(obj),
  });
  if (!res.ok) throw new Error('mise à jour ' + table + ' : ' + res.status);
  return res.json();
}
async function deleteRows(table, qs) {
  const res = await apiFetch(REST + '/' + table + '?' + qs, { method: 'DELETE' });
  if (!res.ok) throw new Error('suppression ' + table + ' : ' + res.status);
}
async function countRows(table, qs) {
  try {
    const res = await apiFetch(REST + '/' + table + '?select=*&limit=1' + (qs ? '&' + qs : ''),
      { headers: { Prefer: 'count=exact' } });
    const cr = res.headers.get('content-range');
    const total = cr ? Number(cr.split('/')[1]) : 0;
    return isNaN(total) ? 0 : total;
  } catch (e) { return 0; }
}

/* ============================================
   Utilitaires
   ============================================ */
const $ = (id) => document.getElementById(id);

function fmtDate(iso) {
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
function todayISO() { return new Date().toISOString().slice(0, 10); }
function minToHMin(min) {
  const m = Math.round(min);
  return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min';
}

/* ============================================
   Navigation et menu latéral
   ============================================ */
$('menu-btn').addEventListener('click', () => {
  $('sidebar').classList.add('open');
  $('sidebar-backdrop').classList.remove('hidden');
});
$('sidebar-backdrop').addEventListener('click', closeSidebar);
function closeSidebar() {
  $('sidebar').classList.remove('open');
  $('sidebar-backdrop').classList.add('hidden');
}
document.querySelectorAll('.nav-item[data-page]').forEach(item => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    item.classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    $('page-' + item.dataset.page).classList.add('active');
    closeSidebar();
    if (item.dataset.page === 'accueil') loadAccueil();
    if (item.dataset.page === 'musculation') loadSeances();
    if (item.dataset.page === 'course') loadEndurance('course');
    if (item.dataset.page === 'velo') loadEndurance('velo');
  });
});

/* ============================================
   Authentification
   ============================================ */
$('login-btn').addEventListener('click', async () => {
  $('login-error').textContent = '';
  try {
    await signIn($('login-email').value.trim(), $('login-password').value);
    showApp();
  } catch (e) {
    $('login-error').textContent = 'Connexion impossible : vérifiez votre adresse et votre mot de passe.';
  }
});
$('logout-btn').addEventListener('click', async () => {
  await signOut();
  location.reload();
});

async function showApp() {
  if (!accessToken) {
    $('login-screen').classList.remove('hidden');
    $('app').classList.add('hidden');
    return;
  }
  $('login-screen').classList.add('hidden');
  $('app').classList.remove('hidden');
  $('seance-date').value = todayISO();
  $('course-date').value = todayISO();
  $('velo-date').value = todayISO();
  loadAccueil();
  loadSeances();
}

function sessionPerdue() {
  clearSession();
  $('login-screen').classList.remove('hidden');
  $('app').classList.add('hidden');
  $('login-error').textContent = 'Session expirée, veuillez vous reconnecter.';
}

/* ============================================
   Page accueil
   ============================================ */
async function loadAccueil() {
  try {
    const ilYa7j = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const [nbSeances, nbSorties, cetteSemaine] = await Promise.all([
      countRows('seances'),
      countRows('activites_endurance'),
      countRows('seances', 'date_seance=gte.' + ilYa7j),
    ]);
    $('accueil-stats').innerHTML = `
      <div class="stat"><div class="v">${nbSeances}</div><div class="l">Séances de musculation</div></div>
      <div class="stat"><div class="v">${nbSorties}</div><div class="l">Sorties course / vélo</div></div>
      <div class="stat"><div class="v">${cetteSemaine}</div><div class="l">Séances cette semaine</div></div>`;
  } catch (e) {
    if (e.message === 'session') sessionPerdue();
  }
}

/* ============================================
   Musculation : liste des séances
   ============================================ */
async function loadSeances() {
  let seances;
  try {
    seances = await selectRows('seances', 'order=date_seance.desc&limit=30');
  } catch (e) {
    if (e.message === 'session') sessionPerdue();
    return;
  }
  const list = $('muscu-seances-list');
  list.innerHTML = '';
  if (!seances || seances.length === 0) {
    list.innerHTML = '<p>Aucune séance pour le moment. Créez votre première séance !</p>';
    return;
  }
  for (const s of seances) {
    const div = document.createElement('div');
    div.className = 'list-item';
    div.innerHTML = `<div><div class="t">${fmtDate(s.date_seance)} - ${s.type_seance || 'Séance'}</div>
      <div class="s">${s.ressenti_global ? 'Ressenti : ' + s.ressenti_global + '/10' : ''}</div></div>
      <div><button class="btn small open-seance">Ouvrir</button>
      <button class="btn small danger delete-seance">Supprimer</button></div>`;
    div.querySelector('.open-seance').addEventListener('click', () => openEditor(s));
    div.querySelector('.delete-seance').addEventListener('click', async () => {
      if (!confirm('Supprimer définitivement cette séance ?')) return;
      await deleteRows('seances', 'id=eq.' + s.id);
      loadSeances();
    });
    list.appendChild(div);
  }
}

/* Nouvelle séance */
$('new-seance-btn').addEventListener('click', () => {
  $('muscu-seance-form').classList.remove('hidden');
  $('muscu-editor').classList.add('hidden');
  $('seance-date').value = todayISO();
});
$('seance-cancel-btn').addEventListener('click', () => $('muscu-seance-form').classList.add('hidden'));
$('seance-save-btn').addEventListener('click', async () => {
  let seance;
  try {
    seance = await insertRows('seances', {
      date_seance: $('seance-date').value || todayISO(),
      sport: 'musculation',
      type_seance: $('seance-type').value,
      ressenti_global: $('seance-ressenti').value ? Number($('seance-ressenti').value) : null,
      notes: $('seance-notes').value || null,
    });
  } catch (e) { alert("Erreur lors de la création de la séance : " + e.message); return; }
  $('muscu-seance-form').classList.add('hidden');
  loadSeances();
  openEditor(seance);
});

/* ============================================
   Musculation : éditeur de séance
   ============================================ */
let currentSeance = null;
let catalogue = [];
const seanceSeries = [];

async function openEditor(seance) {
  currentSeance = seance;
  seanceSeries.length = 0;
  await loadCatalogue();
  const series = await selectRows('series', 'seance_id=eq.' + seance.id);
  (series || []).forEach(r => seanceSeries.push({
    id: r.id, exercice_id: r.exercice_id, numero_serie: r.numero_serie,
    palier_degressif: r.palier_degressif, poids_kg: r.poids_kg,
    repetitions: r.repetitions, cote: r.cote, echec: r.echec,
    repos_s: r.repos_s, ressenti: r.ressenti, note: r.note,
  }));
  renderEditor();
  $('muscu-seance-form').classList.add('hidden');
  $('muscu-editor').classList.remove('hidden');
  window.scrollTo(0, 0);
}

async function loadCatalogue() {
  catalogue = await selectRows('exercices', 'sport=eq.musculation&order=nom');
}

function renderEditor() {
  const box = $('muscu-editor');
  const exos = [...new Set(seanceSeries.map(r => r.exercice_id))];
  let html = `<div class="card">
    <h3>${fmtDate(currentSeance.date_seance)} - ${currentSeance.type_seance || 'Séance'}</h3>
    <label>Type
      <select id="edit-type">
        ${['Push', 'Pull', 'Legs', 'Full body', 'Autre'].map(t =>
          `<option ${t === currentSeance.type_seance ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
    <label>Ressenti global <input type="number" id="edit-ressenti" min="1" max="10" value="${currentSeance.ressenti_global || ''}"></label>
    <label>Notes <textarea id="edit-notes" rows="2">${currentSeance.notes || ''}</textarea></label>
  </div>`;

  for (const exId of exos) {
    const ex = catalogue.find(e => e.id === exId);
    const rows = seanceSeries.filter(r => r.exercice_id === exId);
    html += `<div class="card exercice-bloc" data-ex="${exId}">
      <div class="exercice-head">
        <strong>${ex ? ex.nom : 'Exercice ' + exId}</strong>
        <button class="btn small add-serie" data-ex="${exId}">+ Série</button>
        <button class="btn small add-degressif" data-ex="${exId}">+ Palier dégressif</button>
      </div>`;
    rows.forEach(r => {
      const idx = seanceSeries.indexOf(r);
      html += `<div class="serie-row">
        <span class="pal">${r.palier_degressif === 0 ? 'Série ' + r.numero_serie : 'Palier ' + r.palier_degressif}</span>
        <input type="number" inputmode="decimal" step="0.1" placeholder="kg" value="${r.poids_kg ?? ''}" data-idx="${idx}" data-f="poids_kg">
        <input type="number" inputmode="numeric" placeholder="rep" value="${r.repetitions ?? ''}" data-idx="${idx}" data-f="repetitions">
        <select data-idx="${idx}" data-f="cote">
          <option value="">Côté</option>
          <option value="gauche" ${r.cote === 'gauche' ? 'selected' : ''}>Gauche</option>
          <option value="droite" ${r.cote === 'droite' ? 'selected' : ''}>Droite</option>
        </select>
        <button class="del" data-del="${idx}">×</button>
      </div>`;
    });
    const lastRessenti = rows.map(r => r.ressenti).find(v => v != null);
    const note = rows.map(r => r.note).find(v => v) || '';
    html += `<div class="row2" style="margin-top:8px">
      <label>Ressenti exo <input type="number" min="1" max="10" value="${lastRessenti ?? ''}" data-exressenti="${exId}"></label>
      <label>Note exo <input type="text" value="${note.replace(/"/g, '&quot;')}" data-exnote="${exId}"></label>
    </div></div>`;
  }

  html += `<div class="card">
    <label>Ajouter un exercice
      <select id="add-ex-select">
        <option value="">Choisir un exercice...</option>
        ${catalogue.map(e => `<option value="${e.id}">${e.nom}</option>`).join('')}
      </select>
    </label>
    <label>Ou en créer un nouveau
      <input type="text" id="add-ex-new" placeholder="Nom du nouvel exercice">
    </label>
    <button class="btn" id="add-ex-btn">Ajouter à la séance</button>
    <button class="btn" id="seed-catalogue-btn">Importer les exercices de départ</button>
  </div>
  <button class="btn primary" id="editor-save-btn">Enregistrer la séance</button>`;

  box.innerHTML = html;

  box.querySelectorAll('input[data-idx], select[data-idx]').forEach(el => {
    el.addEventListener('input', () => {
      const r = seanceSeries[Number(el.dataset.idx)];
      let v = el.value;
      if (el.dataset.f === 'poids_kg' || el.dataset.f === 'repetitions') v = v === '' ? null : Number(v);
      r[el.dataset.f] = v;
    });
  });
  box.querySelectorAll('button[data-del]').forEach(b => b.addEventListener('click', () => {
    seanceSeries.splice(Number(b.dataset.del), 1);
    renderEditor();
  }));
  box.querySelectorAll('.add-serie').forEach(b => b.addEventListener('click', () => {
    const exId = Number(b.dataset.ex);
    const n = seanceSeries.filter(r => r.exercice_id === exId && r.palier_degressif === 0).length + 1;
    seanceSeries.push({ exercice_id: exId, numero_serie: n, palier_degressif: 0, echec: false });
    renderEditor();
  }));
  box.querySelectorAll('.add-degressif').forEach(b => b.addEventListener('click', () => {
    const exId = Number(b.dataset.ex);
    const p = Math.max(0, ...seanceSeries.filter(r => r.exercice_id === exId).map(r => r.palier_degressif)) + 1;
    seanceSeries.push({ exercice_id: exId, numero_serie: seanceSeries.filter(r => r.exercice_id === exId).length + 1, palier_degressif: p, echec: false });
    renderEditor();
  }));
  box.querySelectorAll('input[data-exressenti], input[data-exnote]').forEach(el => {
    el.addEventListener('input', () => {
      const exId = Number(el.dataset.exressenti || el.dataset.exnote);
      seanceSeries.filter(r => r.exercice_id === exId).forEach(r => {
        if (el.dataset.exressenti) r.ressenti = el.value === '' ? null : Number(el.value);
        else r.note = el.value || null;
      });
    });
  });

  $('add-ex-btn').addEventListener('click', async () => {
    const existing = Number($('add-ex-select').value);
    const newName = $('add-ex-new').value.trim();
    if (existing) {
      seanceSeries.push({ exercice_id: existing, numero_serie: 1, palier_degressif: 0, echec: false });
      renderEditor();
    } else if (newName) {
      let ex;
      try {
        ex = await insertRows('exercices', { nom: newName, sport: 'musculation' });
      } catch (e) { alert("Erreur : " + e.message); return; }
      catalogue.push(ex);
      seanceSeries.push({ exercice_id: ex.id, numero_serie: 1, palier_degressif: 0, echec: false });
      renderEditor();
    } else {
      alert("Choisissez un exercice existant ou saisissez un nouveau nom.");
    }
  });

  $('seed-catalogue-btn').addEventListener('click', async () => {
    const depart = ['Bench barre', 'Bench haltères', 'Développe militaire', 'Élévations latérales',
      'Triceps poulie (dégressif)', 'Poulie triceps barre', 'Pecs bas poulie', 'Tractions',
      'Rowing barre', 'Tirage poulie horizontal', 'Tirage vertical', 'Biceps poulie haute',
      'Biceps poulie basse', 'Bûcheron', 'Soulève de terre lombaire', 'Montée en force',
      'Squat', 'Leg press', 'Leg curl', 'Mollets debout', 'Gainage'];
    const nouveaux = depart.filter(n => !catalogue.some(e => e.nom === n))
      .map(n => ({ nom: n, sport: 'musculation' }));
    if (nouveaux.length === 0) { alert('Les exercices de départ sont déjà importés.'); return; }
    try {
      await insertRows('exercices', nouveaux);
    } catch (e) { alert("Erreur : " + e.message); return; }
    await loadCatalogue();
    renderEditor();
  });

  $('editor-save-btn').addEventListener('click', saveSeance);
}

async function saveSeance() {
  try {
    await updateRow('seances', currentSeance.id, {
      type_seance: $('edit-type').value,
      ressenti_global: $('edit-ressenti').value === '' ? null : Number($('edit-ressenti').value),
      notes: $('edit-notes').value || null,
    });
    await deleteRows('series', 'seance_id=eq.' + currentSeance.id);
    const rows = seanceSeries.map(r => ({
      seance_id: currentSeance.id, exercice_id: r.exercice_id,
      numero_serie: r.numero_serie, palier_degressif: r.palier_degressif,
      poids_kg: r.poids_kg ?? null, repetitions: r.repetitions ?? null,
      cote: r.cote || null, echec: !!r.echec,
      repos_s: r.repos_s ?? null, ressenti: r.ressenti ?? null, note: r.note ?? null,
    })).filter(r => r.poids_kg !== null || r.repetitions !== null);
    if (rows.length) await insertRows('series', rows);
    alert('Séance enregistrée !');
    loadSeances();
  } catch (e) {
    if (e.message === 'session') { sessionPerdue(); return; }
    alert("Erreur d'enregistrement : " + (e.message || e));
  }
}

/* ============================================
   Course et vélo
   ============================================ */
const enduranceConf = {
  course: { list: 'course-list', form: 'course-form', newBtn: 'course-new-btn', cancel: 'course-cancel-btn',
    save: 'course-save-btn', prefix: 'course', sport: 'course' },
  velo: { list: 'velo-list', form: 'velo-form', newBtn: 'velo-new-btn', cancel: 'velo-cancel-btn',
    save: 'velo-save-btn', prefix: 'velo', sport: 'velo' },
};

async function loadEndurance(sport) {
  const c = enduranceConf[sport];
  const acts = await selectRows('activites_endurance',
    'sport=eq.' + c.sport + '&order=date_activite.desc&limit=20');
  const list = $(c.list);
  list.innerHTML = '';
  if (!acts || acts.length === 0) {
    list.innerHTML = `<p>Aucune sortie enregistrée. Ajoutez votre première sortie ${sport === 'course' ? 'course' : 'vélo'} !</p>`;
    return;
  }
  for (const a of acts) {
    const div = document.createElement('div');
    div.className = 'list-item';
    const dist = a.distance_m ? (a.distance_m / 1000).toFixed(2) + ' km' : '-';
    const dur = a.duree_s ? minToHMin(a.duree_s / 60) : '-';
    div.innerHTML = `<div><div class="t">${fmtDate(a.date_activite)} - ${dist} - ${dur}</div>
      <div class="s">${a.type_seance || ''} ${a.fc_moyenne ? 'FC moy ' + a.fc_moyenne : ''} ${a.ressenti ? '- Ressenti ' + a.ressenti + '/10' : ''}</div></div>
      <button class="btn small danger del-act">Supprimer</button>`;
    div.querySelector('.del-act').addEventListener('click', async () => {
      if (!confirm('Supprimer cette sortie ?')) return;
      await deleteRows('activites_endurance', 'id=eq.' + a.id);
      loadEndurance(sport);
    });
    list.appendChild(div);
  }
}

for (const sport of ['course', 'velo']) {
  const c = enduranceConf[sport];
  $(c.newBtn).addEventListener('click', () => {
    $(c.form).classList.remove('hidden');
    $(c.prefix + '-date').value = todayISO();
  });
  $(c.cancel).addEventListener('click', () => $(c.form).classList.add('hidden'));
  $(c.save).addEventListener('click', async () => {
    const p = c.prefix;
    const distance = Number($(p + '-distance').value);
    const duree = Number($(p + '-duree').value);
    try {
      await insertRows('activites_endurance', {
        sport: c.sport,
        date_activite: $(p + '-date').value || todayISO(),
        duree_s: duree ? Math.round(duree * 60) : null,
        distance_m: distance ? distance * 1000 : null,
        denivele_positif_m: $(p + '-denivele').value ? Number($(p + '-denivele').value) : null,
        fc_moyenne: $(p + '-fcmoy').value ? Number($(p + '-fcmoy').value) : null,
        fc_max: $(p + '-fcmax').value ? Number($(p + '-fcmax').value) : null,
        puissance_moyenne: $(p + '-puissance') && $(p + '-puissance').value ? Number($(p + '-puissance').value) : null,
        type_seance: $(p + '-type').value,
        ressenti: $(p + '-ressenti').value ? Number($(p + '-ressenti').value) : null,
        notes: $(p + '-notes').value || null,
        source: 'manuel',
      });
    } catch (e) { alert("Erreur : " + e.message); return; }
    $(c.form).classList.add('hidden');
    $(c.form).querySelectorAll('input[type=number], textarea').forEach(i => i.value = '');
    loadEndurance(sport);
  });
}

/* ============================================
   Chronomètre : audio et écran verrouillé
   ============================================ */
let audioCtx = null;
function getCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function beep(freq = 880, duration = 0.18, when = 0, gainVal = 0.4) {
  const ctx = getCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = freq;
  osc.type = 'sine';
  gain.gain.setValueAtTime(gainVal, ctx.currentTime + when);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + when);
  osc.stop(ctx.currentTime + when + duration + 0.05);
}

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let keepAliveAudio = null;
function startKeepAlive(label) {
  stopKeepAlive();
  keepAliveAudio = new Audio(SILENCE);
  keepAliveAudio.loop = true;
  keepAliveAudio.volume = 0.001;
  keepAliveAudio.play().catch(() => {});
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: label, artist: 'TriLog', album: 'Chronomètre',
    });
    navigator.mediaSession.setActionHandler('pause', () => stopTimer('chrono'));
  }
}
function stopKeepAlive() {
  if (keepAliveAudio) { keepAliveAudio.pause(); keepAliveAudio = null; }
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}
function updateKeepAliveTitle(text) {
  if ('mediaSession' in navigator && navigator.mediaSession.metadata) {
    navigator.mediaSession.metadata.title = text;
  }
}

function fmtMMSS(s) {
  s = Math.max(0, Math.ceil(s));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

/* --- Minuteur de repos --- */
let chrono = { remaining: 0, total: 0, timer: null, running: false };
document.querySelectorAll('.preset').forEach(b => b.addEventListener('click', () => {
  setChrono(Number(b.dataset.sec));
}));
function setChrono(sec) {
  stopTimer('chrono');
  chrono.remaining = sec; chrono.total = sec;
  $('chrono-display').textContent = fmtMMSS(sec);
}
function stopTimer(which) {
  if (which === 'chrono') {
    clearInterval(chrono.timer); chrono.timer = null; chrono.running = false;
    stopKeepAlive();
  } else if (which === 'interval') {
    clearInterval(interval.timer); interval.timer = null;
    stopKeepAlive();
  }
}
$('chrono-start').addEventListener('click', () => {
  getCtx();
  if (chrono.running) return;
  if (chrono.remaining <= 0) chrono.remaining = 90;
  chrono.total = chrono.remaining;
  chrono.running = true;
  startKeepAlive('Pause : ' + fmtMMSS(chrono.remaining));
  chrono.timer = setInterval(() => {
    chrono.remaining--;
    $('chrono-display').textContent = fmtMMSS(chrono.remaining);
    updateKeepAliveTitle('Pause : ' + fmtMMSS(chrono.remaining));
    if (chrono.remaining <= 3 && chrono.remaining > 0) beep(660, 0.1);
    if (chrono.remaining <= 0) {
      beep(880, 0.3); setTimeout(() => beep(880, 0.3), 350); setTimeout(() => beep(1100, 0.5), 700);
      stopTimer('chrono');
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      $('chrono-display').textContent = fmtMMSS(chrono.total);
    }
  }, 1000);
});
$('chrono-pause').addEventListener('click', () => {
  if (chrono.running) { clearInterval(chrono.timer); chrono.timer = null; chrono.running = false; stopKeepAlive(); }
});
$('chrono-reset').addEventListener('click', () => {
  setChrono(chrono.total || 90);
});

/* --- Fractionné --- */
let interval = { timer: null };
$('int-start').addEventListener('click', () => {
  getCtx();
  stopTimer('interval');
  const work = Number($('int-work').value), rest = Number($('int-rest').value);
  const rounds = Number($('int-rounds').value), prep = Number($('int-prep').value) || 0;
  const phases = [];
  for (let i = 1; i <= rounds; i++) {
    phases.push({ label: 'Effort ' + i + '/' + rounds, sec: work, freq: 1100 });
    if (i < rounds) phases.push({ label: 'Repos ' + i, sec: rest, freq: 660 });
  }
  if (prep > 0) phases.unshift({ label: 'Préparation', sec: prep, freq: 440 });
  startKeepAlive(phases[0].label + ' : ' + phases[0].sec + 's');
  let pi = 0, remaining = phases[0].sec;
  const tick = () => {
    if (remaining <= 3 && remaining > 0) beep(550, 0.08);
    $('int-display').textContent = phases[pi].label + ' : ' + remaining + 's';
    updateKeepAliveTitle(phases[pi].label + ' : ' + remaining + 's');
    remaining--;
    if (remaining < 0) {
      beep(phases[pi].freq, 0.25);
      if (navigator.vibrate) navigator.vibrate(200);
      pi++;
      if (pi >= phases.length) {
        $('int-display').textContent = 'Terminé !';
        beep(880, 0.3); setTimeout(() => beep(1100, 0.6), 400);
        stopTimer('interval');
        return;
      }
      remaining = phases[pi].sec;
    }
  };
  tick();
  interval.timer = setInterval(tick, 1000);
});
$('int-stop').addEventListener('click', () => {
  stopTimer('interval');
  $('int-display').textContent = 'Prêt ?';
});

/* ============================================
   Service worker (mode hors ligne)
   ============================================ */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ============================================
   Démarrage
   ============================================ */
showApp();
