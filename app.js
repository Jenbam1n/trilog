/* ============================================
   TriLog v6 - client Supabase léger (sans dépendance externe)
   ============================================ */
const SUPABASE_URL = 'https://gstsjoctpwkygfgefpdk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_vqxao6KXj6mG0Nos2BsFHA_XU0zLzgQ';
const REST = SUPABASE_URL + '/rest/v1';
const AUTH = SUPABASE_URL + '/auth/v1';

let accessToken = localStorage.getItem('trilog_token') || null;

function setSession(data) {
  accessToken = data.access_token;
  localStorage.setItem('trilog_token', data.access_token);
  if (data.refresh_token) localStorage.setItem('trilog_refresh', data.refresh_token);
  if (data.user) localStorage.setItem('trilog_email', data.user.email);
}
function clearSession() {
  accessToken = null;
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
  if (!res.ok) {
    let detail = '';
    try { const j = await res.json(); detail = j.error_description || j.msg || j.message || j.error || ''; } catch (e) {}
    throw new Error('login:' + res.status + ':' + String(detail));
  }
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
  /* Envoi groupé : toutes les lignes doivent avoir exactement les mêmes clés (PostgREST).
     On complète donc les clés manquantes avec null pour uniformiser le tableau. */
  let payload = obj;
  if (Array.isArray(obj) && obj.length) {
    const keys = [...new Set(obj.flatMap(o => Object.keys(o)))];
    payload = obj.map(o => {
      const ligne = {};
      keys.forEach(k => { ligne[k] = o[k] === undefined ? null : o[k]; });
      return ligne;
    });
  }
  const res = await apiFetch(REST + '/' + table, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload),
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

/* Remise en haut de la page active (la fenêtre ne défile plus : seul main défile) */
function scrollTopPage() {
  const m = $('content');
  if (m) m.scrollTo(0, 0);
}

/* Mode une page : neutralise le zoom à deux doigts et le double tap (iOS comme Android) */
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => {
  if (e.touches && e.touches.length > 1) e.preventDefault();
}, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault());

function fmtDate(iso) {
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
function todayISO() { return new Date().toISOString().slice(0, 10); }
function minToHMin(min) {
  const m = Math.round(min);
  return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min';
}
function esc(s) { return String(s == null ? '' : s).replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

/* Côté G/D : normalise les formats rencontrés en base (« G »/« D », « g »/« d »,
   « gauche »/« droite ») vers « gauche »/« droite », ou null si absent. */
function normCote(c) {
  if (c == null) return null;
  const v = String(c).trim().toLowerCase();
  if (v === 'g' || v === 'gauche') return 'gauche';
  if (v === 'd' || v === 'droite') return 'droite';
  return null;
}

/* Format chronomètre : minutes:secondes.centièmes (ex : 00:07.32) */
function fmtRace(secFloat) {
  const s = Math.max(0, secFloat);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.floor((s * 100) % 100);
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

/* Écran maintenu allumé pendant la saisie et le chronomètre */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    else if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}

/* Fil d'Ariane des étapes de saisie (chaque étape est cliquable) */
function breadcrumb(current) {
  const steps = ['Saisie des fixes', 'Saisie des variables', 'Valider la séance'];
  return `<div class="breadcrumb">` + steps.map(s =>
    `<button type="button" class="step ${s === current ? 'current' : (steps.indexOf(current) > steps.indexOf(s) ? 'done' : '')}" data-step="${steps.indexOf(s) + 1}">${s}</button>`
  ).join('<span class="sep">›</span>') + `</div>`;
}

function attachBreadcrumbNav() {
  document.querySelectorAll('.breadcrumb .step[data-step]').forEach(el => {
    el.addEventListener('click', async () => {
      const n = Number(el.dataset.step);
      if (n === 1) renderFixe();
      else if (n === 2) { stopRest(false); await gotoVariables(); }
      else if (n === 3) { stopRest(false); renderValidation(); }
      scrollTopPage();
    });
  });
}

/* Charge les séries du modèle choisi puis affiche l'étape des variables.
   Les valeurs issues du modèle sont marquées "objectif" (affichées en bleu ciel) :
   elles deviennent définitives dès modification ou validation par la coche. */
async function loadModeleSeries() {
  const [m] = await selectRows('modeles', 'id=eq.' + saisieState.modeleId);
  saisieState.nomModele = m.nom;
  for (const bloc of (m.contenu || [])) {
    for (const s of (bloc.series || [])) {
      saisieState.series.push({
        exercice_id: bloc.exercice_id, palier_degressif: s.palier || 0,
        poids_kg: s.poids, repetitions: s.reps, cote: normCote(s.cote), echec: false,
        repos_s: s.repos || null, ressenti: null, note: null, repos_reel_s: null,
        objectif: true,
      });
    }
  }
  renumberSeries();
}

async function gotoVariables() {
  const s = saisieState;
  if (s.modeleId && !s.series.length) await loadModeleSeries();
  renderVariables();
}

/* Correspondance type de séance → groupes musculaires (éditable, stockée localement).
   Une valeur vide ou null signifie : tous les groupes sont proposés. */
const TYPES_GROUPES_DEFAUT = {
  'Push': ['Pectoraux', 'Épaules', 'Triceps'],
  'Pull': ['Dos', 'Biceps', 'Trapèzes', 'Avant-bras'],
  'Legs': ['Quadriceps', 'Ischios', 'Fessiers', 'Adducteurs', 'Mollets'],
  'Full body': null,
  'Autre': null,
};

function typesGroupes() {
  try {
    const s = JSON.parse(localStorage.getItem('trilog_types_groupes'));
    if (s && typeof s === 'object') return Object.assign({}, TYPES_GROUPES_DEFAUT, s);
  } catch (e) {}
  return TYPES_GROUPES_DEFAUT;
}

/* Exercices du catalogue correspondant au type de la séance */
function exercicesPourType(type) {
  const groupes = typesGroupes()[type];
  if (!groupes || !groupes.length) return catalogue.slice();
  const filtres = catalogue.filter(e =>
    e.groupe_musculaire && groupes.some(g => e.groupe_musculaire.toLowerCase().includes(g.toLowerCase())));
  return filtres.length ? filtres : catalogue.slice();
}

/* Popup de sélection d'un exercice du catalogue (filtré par type de séance si fourni) */
function openExercicePopup(onPick, typeSeance) {
  const existing = document.getElementById('popup-exercice');
  if (existing) existing.remove();
  const liste = typeSeance ? exercicesPourType(typeSeance) : catalogue.slice();
  const div = document.createElement('div');
  div.className = 'popup-backdrop';
  div.id = 'popup-exercice';
  div.innerHTML = `<div class="popup">
    <h3>Ajouter un exercice</h3>
    ${typeSeance ? `<p class="hint">Exercices proposés pour une séance ${esc(typeSeance)} (renseignez le groupe musculaire dans la fiche d'un exercice pour l'affecter à un type).</p>` : ''}
    <label>Exercice
      <select id="popup-ex-select">
        <option value="">Choisir un exercice...</option>
        ${liste.map(e => `<option value="${e.id}">${esc(e.nom)}${e.groupe_musculaire ? ' (' + esc(e.groupe_musculaire) + ')' : ' (groupe non renseigné)'}</option>`).join('')}
      </select>
    </label>
    <button class="btn primary" id="popup-ex-ok">Ajouter</button>
    <button class="btn" id="popup-ex-cancel">Annuler</button>
  </div>`;
  document.body.appendChild(div);
  div.addEventListener('click', (e) => { if (e.target === div) div.remove(); });
  $('popup-ex-cancel').addEventListener('click', () => div.remove());
  $('popup-ex-ok').addEventListener('click', () => {
    const id = Number($('popup-ex-select').value);
    if (!id) { alert('Choisissez un exercice.'); return; }
    div.remove();
    onPick(id);
  });
}

/* Popup de choix générique (Utiliser / Modifier, etc.) */
function openChoixPopup(titre, actions) {
  const existing = document.getElementById('popup-choix');
  if (existing) existing.remove();
  const div = document.createElement('div');
  div.className = 'popup-backdrop';
  div.id = 'popup-choix';
  div.innerHTML = `<div class="popup">
    <h3>${titre}</h3>
    ${actions.map((a, i) => `<button type="button" class="btn block ${a.cls || ''}" data-i="${i}">${a.label}</button>`).join('')}
    <button type="button" class="btn block" id="popup-choix-cancel">Annuler</button>
  </div>`;
  document.body.appendChild(div);
  div.addEventListener('click', (e) => { if (e.target === div) div.remove(); });
  $('popup-choix-cancel').addEventListener('click', () => div.remove());
  div.querySelectorAll('button[data-i]').forEach(b => b.addEventListener('click', () => {
    div.remove();
    actions[Number(b.dataset.i)].fn();
  }));
}

/* Popup de confirmation avec boutons Oui / Non */
function openConfirmPopup(titre, onOui) {
  const existing = document.getElementById('popup-confirm');
  if (existing) existing.remove();
  const div = document.createElement('div');
  div.className = 'popup-backdrop';
  div.id = 'popup-confirm';
  div.innerHTML = `<div class="popup">
    <h3>${titre}</h3>
    <button type="button" class="btn primary block" id="confirm-oui">Oui</button>
    <button type="button" class="btn block" id="confirm-non">Non</button>
  </div>`;
  document.body.appendChild(div);
  div.addEventListener('click', (e) => { if (e.target === div) div.remove(); });
  $('confirm-non').addEventListener('click', () => div.remove());
  $('confirm-oui').addEventListener('click', () => { div.remove(); onOui(); });
}

/* Popup d'information sur un exercice (description, groupe, liens) */
function openExoInfoPopup(exId) {
  const ex = catalogue.find(e => e.id === Number(exId));
  if (!ex) return;
  const existing = document.getElementById('popup-exoinfo');
  if (existing) existing.remove();
  const liens = Array.isArray(ex.liens) ? ex.liens.slice() : [];
  const div = document.createElement('div');
  div.className = 'popup-backdrop';
  div.id = 'popup-exoinfo';
  div.innerHTML = `<div class="popup">
    <h3>${esc(ex.nom)}</h3>
    <p class="hint">${esc(ex.groupe_musculaire || 'Groupe musculaire non renseigné')}${ex.unilateral ? ' - unilatéral (G/D)' : ''}</p>
    ${ex.description ? `<p class="exoinfo-desc">${esc(ex.description)}</p>` : ''}
    ${ex.note ? `<p class="exoinfo-desc">${esc(ex.note)}</p>` : ''}
    ${liens.length ? `<label>Liens</label>` + liens.map(u =>
      `<a class="btn small block" href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>`).join('') : ''}
    <button type="button" class="btn block" id="exoinfo-close">Fermer</button>
  </div>`;
  document.body.appendChild(div);
  div.addEventListener('click', (e) => { if (e.target === div) div.remove(); });
  $('exoinfo-close').addEventListener('click', () => div.remove());
}

/* Déplacement des exercices : glisser la poignée ☰, les blocs s'écartent en douceur.
   applyOrder(indexDepart, indexArrivee) réordonne les données puis réaffiche la page. */
function attachExoDrag(box, applyOrder) {
  let drag = null;
  box.querySelectorAll('.drag-handle').forEach(h => {
    h.addEventListener('pointerdown', (e) => {
      if (drag) return;
      const bloc = h.closest('.exercice-bloc');
      const all = [...box.querySelectorAll('.exercice-bloc')];
      if (!bloc || all.length < 2) return;
      const m = $('content');
      const startScroll = m ? m.scrollTop : 0;
      const baseDocTops = all.map(b => b.getBoundingClientRect().top + startScroll);
      drag = {
        bloc, all, m, startScroll,
        index: all.indexOf(bloc), target: all.indexOf(bloc),
        startY: e.clientY, dy: 0,
        h: bloc.offsetHeight,
        baseDocTops,
      };
      e.preventDefault();
      try { h.setPointerCapture(e.pointerId); } catch (err) {}
      bloc.classList.add('dragging');
      bloc.style.setProperty('--dy', '0px');
    });
    h.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const d = drag;
      const scrollDelta = d.m ? (d.m.scrollTop - d.startScroll) : 0;
      d.dy = e.clientY - d.startY;
      d.bloc.style.setProperty('--dy', (d.dy + scrollDelta) + 'px');
      /* défilement automatique quand la poignée approche du haut ou du bas */
      if (d.m) {
        if (e.clientY < 90) d.m.scrollTop -= Math.max(3, (90 - e.clientY) / 5);
        else if (e.clientY > window.innerHeight - 90) d.m.scrollTop += Math.max(3, (e.clientY - (window.innerHeight - 90)) / 5);
      }
      /* position d'accueil : nombre de blocs dont le centre est au-dessus du bloc déplacé */
      const centreDoc = d.baseDocTops[d.index] + d.h / 2 + d.dy;
      let avant = 0;
      for (let i = 0; i < d.all.length; i++) {
        if (i === d.index) continue;
        if (centreDoc > d.baseDocTops[i] + d.all[i].offsetHeight / 2) avant++;
      }
      d.target = avant;
      /* les autres blocs s'écartent pour laisser la place */
      let gap = 12;
      if (d.all.length > 1) {
        const tops = d.baseDocTops.slice().sort((a, b) => a - b);
        gap = Math.max(6, tops[1] - tops[0] - d.all[0].offsetHeight);
      }
      const step = d.h + gap;
      d.all.forEach((b, i) => {
        if (b === d.bloc) return;
        let off = 0;
        if (i > d.index && i <= d.target) off = -step;
        else if (i < d.index && i >= d.target) off = step;
        b.style.transform = off ? 'translateY(' + off + 'px)' : '';
      });
    });
    const fin = () => {
      if (!drag) return;
      const d = drag;
      drag = null;
      d.bloc.classList.remove('dragging');
      d.bloc.style.setProperty('--dy', '0px');
      d.all.forEach(b => { b.style.transform = ''; });
      if (d.target !== d.index) applyOrder(d.index, d.target);
    };
    h.addEventListener('pointerup', fin);
    h.addEventListener('pointercancel', fin);
  });
}

/* ============================================
   Navigation
   ============================================ */
/* Arborescence de navigation affichée sous l'en-tête */
const ARBRES = {
  'accueil': [{ l: 'Accueil' }],
  'musculation': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation' }],
  'seances': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Séances', p: 'seances' }],
  'seance-note': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Séances', p: 'seances' }, { l: 'Séance et note' }],
  'saisie': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Séances', p: 'seances' }, { l: 'Saisie de séance' }],
  'modeles': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Séances types', p: 'modeles' }],
  'modeles-edit': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Séances types', p: 'modeles' }, { l: 'Éditeur' }],
  'exercices': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Exercices', p: 'exercices' }],
  'exercice-fiche': [{ l: 'Accueil', p: 'accueil' }, { l: 'Musculation', p: 'musculation' }, { l: 'Exercices', p: 'exercices' }, { l: 'Fiche' }],
  'chrono': [{ l: 'Accueil', p: 'accueil' }, { l: 'Chronomètre' }],
  'course': [{ l: 'Accueil', p: 'accueil' }, { l: 'Course' }],
  'velo': [{ l: 'Accueil', p: 'accueil' }, { l: 'Vélo' }],
};

function setArbo(name) {
  const steps = ARBRES[name] || [{ l: 'Accueil', p: 'accueil' }];
  const box = $('arbo');
  box.innerHTML = steps.map((s, i) => {
    const sep = i ? '<span class="sep">›</span>' : '';
    return sep + (s.p ? `<button type="button" data-p="${s.p}">${s.l}</button>` : `<span class="lbl">${s.l}</span>`);
  }).join('');
  box.querySelectorAll('button[data-p]').forEach(b => b.addEventListener('click', () => showPage(b.dataset.p)));
}

function showPage(name) {
  setArbo(name);
  document.querySelectorAll('.nav-item').forEach(i => i.classList.toggle('active', i.dataset.page === name));
  if (['musculation', 'seances', 'modeles', 'exercices', 'saisie', 'modeles-edit', 'seance-note', 'exercice-fiche'].includes(name)) {
    $('muscu-submenu').classList.add('open');
    $('muscu-group').classList.add('active');
  }
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  $('page-' + name).classList.add('active');
  keepAwake(name === 'saisie' || name === 'chrono');
  scrollTopPage();
  if (name === 'accueil') loadAccueil();
  if (name === 'seances') loadSeances();
  if (name === 'modeles') loadModeles();
  if (name === 'exercices') loadExercices();
  if (name === 'course') loadEndurance('course');
  if (name === 'velo') loadEndurance('velo');
}

$('topbar-home').addEventListener('click', () => showPage('accueil'));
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
  item.addEventListener('click', () => { closeSidebar(); showPage(item.dataset.page); });
});
$('muscu-group').addEventListener('click', () => {
  $('muscu-submenu').classList.add('open');
  showPage('musculation');
});

/* Page Musculation : accès aux trois rubriques */
$('muscu-go-seances').addEventListener('click', () => showPage('seances'));
$('muscu-go-modeles').addEventListener('click', () => showPage('modeles'));
$('muscu-go-exercices').addEventListener('click', () => showPage('exercices'));

/* ============================================
   Authentification
   ============================================ */
$('login-btn').addEventListener('click', async () => {
  $('login-error').textContent = '';
  try {
    await signIn($('login-email').value.trim(), $('login-password').value);
    showApp();
  } catch (e) {
    if (e.message && e.message.startsWith('login:')) {
      const parts = e.message.split(':');
      const status = parts[1], detail = parts.slice(2).join(':');
      if (detail.includes('Email not confirmed')) $('login-error').textContent = 'Votre adresse n\'est pas encore confirmée.';
      else if (status === '400') $('login-error').textContent = 'Adresse électronique ou mot de passe incorrect.';
      else if (status === '401') $('login-error').textContent = 'Clé API invalide (vérifiez la clé publishable dans Supabase, Settings > API).';
      else $('login-error').textContent = 'Erreur de connexion (' + status + ') : ' + detail;
    } else {
      $('login-error').textContent = 'Serveur injoignable : vérifiez votre connexion internet.';
    }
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
  $('course-date').value = todayISO();
  $('velo-date').value = todayISO();
  loadAccueil();
}

function sessionPerdue() {
  clearSession();
  $('login-screen').classList.remove('hidden');
  $('app').classList.add('hidden');
  $('login-error').textContent = 'Session expirée, veuillez vous reconnecter.';
}

/* ============================================
   Accueil
   ============================================ */
$('go-new-muscu').addEventListener('click', async () => {
  saisieState = { seanceId: null, date: todayISO(), type: 'Push', nomModele: null, modeleId: null, ressenti: null, notes: '', series: [] };
  await loadCatalogue();
  showPage('saisie');
  renderFixe();
});
$('go-new-course').addEventListener('click', () => { showPage('course'); $('course-new-btn').click(); });
$('go-new-velo').addEventListener('click', () => { showPage('velo'); $('velo-new-btn').click(); });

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
   Saisie de séance : fixes, variables, validation
   ============================================ */
let saisieState = null;
let catalogue = [];

async function loadCatalogue() {
  catalogue = await selectRows('exercices', 'sport=eq.musculation&order=nom');
}

function renumberSeries() {
  /* numérotation des séries principales uniquement : S1, S2, S3...
     les dégressifs restent en base (palier_degressif) mais ne sont ni numérotés ni affichés.
     Exercice unilatéral : une série = une paire de lignes G/D qui portent le même numéro. */
  const ids = [...new Set(saisieState.series.map(r => r.exercice_id))];
  for (const exId of ids) {
    const ex = catalogue.find(e => e.id === exId);
    const unilat = !!(ex && ex.unilateral);
    let n = 0;
    saisieState.series.filter(r => r.exercice_id === exId).forEach(r => {
      if (r.palier_degressif !== 0) return;
      if (!unilat) { n++; r.numero_serie = n; return; }
      if (normCote(r.cote) === 'droite' && n > 0) r.numero_serie = n;
      else { n++; r.numero_serie = n; }
    });
  }
}

function saisieTitre() {
  const s = saisieState;
  const nom = s.nomModele ? s.nomModele + ' - ' + s.type : s.type;
  return nom + ' (' + fmtDate(s.date) + ')';
}

/* ---- Étape 1 : saisie des fixes ---- */
async function renderFixe() {
  const box = $('saisie-container');
  const modeles = await selectRows('modeles', 'order=nom');
  let html = `${breadcrumb('Saisie des fixes')}
  <div class="page-header"><h2>Nouvelle séance</h2></div>
  <div class="card">
    <h3>Informations de la séance</h3>
    <label>Date <input type="date" id="fixe-date" value="${saisieState.date}"></label>
    <label>Modèle (facultatif)
      <select id="fixe-modele">
        <option value="">Séance libre</option>
        ${modeles.map(m => `<option value="${m.id}" ${saisieState.modeleId === m.id ? 'selected' : ''}>${esc(m.nom)}</option>`).join('')}
      </select>
    </label>
    <label>Type de séance
      <select id="fixe-type" ${saisieState.modeleId ? 'disabled' : ''}>
        ${['Push', 'Pull', 'Legs', 'Full body', 'Autre'].map(t =>
          `<option ${t === saisieState.type ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
    </label>
    <button id="fixe-go" class="btn primary">Continuer</button>
  </div>`;
  box.innerHTML = html;

  $('fixe-modele').addEventListener('change', () => {
    const id = $('fixe-modele').value;
    if (!id) {
      saisieState.modeleId = null;
      saisieState.nomModele = null;
      $('fixe-type').disabled = false;
      return;
    }
    const m = modeles.find(x => String(x.id) === id);
    if (m && m.type_seance) {
      saisieState.type = m.type_seance;
      $('fixe-type').value = m.type_seance;
    }
    saisieState.modeleId = Number(id);
    saisieState.nomModele = m ? m.nom : null;
    $('fixe-type').disabled = true;
  });
  $('fixe-date').addEventListener('input', () => { saisieState.date = $('fixe-date').value || todayISO(); });
  $('fixe-type').addEventListener('input', () => { saisieState.type = $('fixe-type').value; });

  $('fixe-go').addEventListener('click', async () => {
    saisieState.date = $('fixe-date').value || todayISO();
    if (!saisieState.modeleId) saisieState.type = $('fixe-type').value;
    await gotoVariables();
    scrollTopPage();
  });
  attachBreadcrumbNav();
}

/* ---- Étape 2 : saisie des variables ---- */
function renderVariables() {
  const box = $('saisie-container');
  const s = saisieState;
  if (!s.closed) s.closed = {};
  if (!s.footOpen) s.footOpen = {};
  const exos = [...new Set(s.series.map(r => r.exercice_id))];
  let html = `${breadcrumb('Saisie des variables')}
  <div class="page-header">
    <h2>${esc(saisieTitre())}</h2>
    <button class="btn primary add-exo-btn" id="header-add-ex">Ajouter</button>
  </div>`;

  for (const exId of exos) {
    const ex = catalogue.find(e => e.id === exId);
    const rows = s.series.filter(r => r.exercice_id === exId);
    const plie = !!s.closed[exId];
    html += `<div class="card exercice-bloc ${plie ? 'collapsed' : ''}" data-exbloc="${exId}">
      <div class="exercice-head">
        <button type="button" class="drag-handle" data-dragexo="${exId}" title="Déplacer l'exercice">☰</button>
        <button type="button" class="exo-toggle" data-togglebloc="${exId}">${ex ? esc(ex.nom) : 'Exercice ' + exId}</button>
        <span class="head-actions">
          <button class="btn tiny info-btn" data-infoexo="${exId}" title="Informations sur l'exercice">ℹ</button>
          <button class="btn tiny add-serie" data-ex="${exId}" title="Ajouter une série">+</button>
          <button class="exo-del" data-delexo="${exId}" title="Supprimer l'exercice">×</button>
        </span>
      </div>
      <div class="exercice-body">`;
    const unilat = !!(ex && ex.unilateral);
    /* le numéro de série n'apparaît que sur la première ligne de la série :
       si cette ligne vient à disparaître, la suivante devient la première et le reprend */
    const numerosAffiches = {};
    rows.forEach(r => {
      const idx = s.series.indexOf(r);
      let numLabel = '';
      if (r.palier_degressif === 0 && !numerosAffiches[r.numero_serie]) {
        numerosAffiches[r.numero_serie] = true;
        numLabel = 'S' + r.numero_serie;
      }
      const pal = numLabel + (r.repos_reel_s ? (numLabel ? '<br>' : '') + r.repos_reel_s + 's' : '');
      const nc = normCote(r.cote); const coteL = unilat ? (nc === 'droite' ? 'D' : (nc === 'gauche' ? 'G' : '')) : '';
      html += `<div class="serie-row ${r.objectif ? 'objectif' : ''}">
        <span class="pal">${pal}</span>
        <span class="cote">${coteL}</span>
        <input type="text" inputmode="decimal" placeholder="kg" value="${r.poids_kg === 0 ? 'PDC' : (r.poids_kg ?? '')}" data-idx="${idx}" data-f="poids_kg">
        <input type="number" inputmode="numeric" placeholder="rep" value="${r.repetitions ?? ''}" data-idx="${idx}" data-f="repetitions">
        <button class="btn tiny rest-btn" data-rest="${idx}" title="Mesurer le repos">⏱</button>
        <button class="btn tiny deg-btn" data-deg="${idx}" title="Ajouter un dégressif">+</button>
        <button class="del" data-del="${idx}" title="Supprimer la série">×</button>
        <span class="ok-wrap">${r.objectif ? `<button class="ok-btn" data-ok="${idx}" title="Valider la série">✓</button>` : ''}</span>
      </div>`;
    });
    html += `</div>
    <div class="exercice-foot">
      <div class="foot-head">
        <button type="button" class="foot-toggle" data-footoggle="${exId}">Ressenti / note</button>
      </div>
      <div class="foot-fields row2 ${s.footOpen[exId] ? '' : 'hidden'}">
        <label>Ressenti exo <input type="number" min="1" max="10" value="${rows.map(r => r.ressenti).find(v => v != null) ?? ''}" data-exressenti="${exId}"></label>
        <label>Note exo <input type="text" value="${esc(rows.map(r => r.note).find(v => v) || '')}" data-exnote="${exId}"></label>
      </div>
    </div></div>`;
  }

  html += `<div class="page-footer">
    <button class="btn primary valider-btn" id="valider-seance-btn">Valider la séance</button>
  </div>`;

  box.innerHTML = html;

  $('header-add-ex').addEventListener('click', () => {
    openExercicePopup((id) => {
      const ex = catalogue.find(e => e.id === id);
      if (ex && ex.unilateral) {
        s.series.push({ exercice_id: id, palier_degressif: 0, cote: 'gauche', echec: false });
        s.series.push({ exercice_id: id, palier_degressif: 0, cote: 'droite', echec: false });
      } else {
        s.series.push({ exercice_id: id, palier_degressif: 0, echec: false });
      }
      renumberSeries();
      renderVariables();
    }, s.type);
  });
  box.querySelectorAll('[data-togglebloc]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.togglebloc;
    s.closed[id] = !s.closed[id];
    const bloc = b.closest('.exercice-bloc');
    bloc.classList.toggle('collapsed', s.closed[id]);
  }));
  box.querySelectorAll('[data-footoggle]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.footoggle;
    s.footOpen[id] = !s.footOpen[id];
    b.closest('.exercice-foot').querySelector('.foot-fields').classList.toggle('hidden', !s.footOpen[id]);
  }));
  /* Informations sur l'exercice (popup) */
  box.querySelectorAll('[data-infoexo]').forEach(b => b.addEventListener('click', () => {
    openExoInfoPopup(Number(b.dataset.infoexo));
  }));
  /* Croix rouge : suppression de l'exercice entier */
  box.querySelectorAll('[data-delexo]').forEach(b => b.addEventListener('click', () => {
    const exId = Number(b.dataset.delexo);
    const ex = catalogue.find(e => e.id === exId);
    openConfirmPopup('Supprimer l\'exercice ?', () => {
      s.series = s.series.filter(r => r.exercice_id !== exId);
      delete s.closed[exId];
      delete s.footOpen[exId];
      renumberSeries();
      renderVariables();
    });
  }));
  /* Réordonner les exercices en glissant la poignée ☰ */
  attachExoDrag(box, (from, to) => {
    const order = [...new Set(s.series.map(r => r.exercice_id))];
    const [id] = order.splice(from, 1);
    order.splice(to, 0, id);
    s.series = order.flatMap(ex => s.series.filter(r => r.exercice_id === ex));
    renumberSeries();
    renderVariables();
  });
  box.querySelectorAll('input[data-idx], select[data-idx]').forEach(el => {
    el.addEventListener('input', () => {
      const r = s.series[Number(el.dataset.idx)];
      let v = el.value;
      if (el.dataset.f === 'poids_kg') {
        if (v === '') v = null;
        else if (String(v).trim().toLowerCase() === 'pdc') v = 0;
        else { const n = Number(String(v).replace(',', '.')); v = isNaN(n) ? null : n; }
      } else if (el.dataset.f === 'repetitions') {
        v = v === '' ? null : Number(v);
      }
      r[el.dataset.f] = v;
      /* toute modification transforme l'objectif en valeur définitive */
      if (r.objectif) {
        r.objectif = false;
        const row = el.closest('.serie-row');
        row.classList.remove('objectif');
        const w = row.querySelector('.ok-wrap');
        if (w) w.innerHTML = '';
      }
    });
  });
  box.querySelectorAll('.ok-btn').forEach(b => b.addEventListener('click', () => {
    const r = s.series[Number(b.dataset.ok)];
    r.objectif = false;
    renderVariables();
  }));
  box.querySelectorAll('button[data-del]').forEach(b => b.addEventListener('click', () => {
    const idx = Number(b.dataset.del);
    const r = s.series[idx];
    const ex = catalogue.find(e => e.id === r.exercice_id);
    const unilat = !!(ex && ex.unilateral);
    const msg = r.palier_degressif === 0 ? 'Supprimer la série ?' : 'Supprimer le dégressif ?';
    openConfirmPopup(msg, () => {
      if (unilat) {
        /* une série unilatérale = deux lignes G/D : supprimer la paire entière */
        const memes = s.series.map((x, i) => ({ x, i }))
          .filter(o => o.x.exercice_id === r.exercice_id && o.x.palier_degressif === r.palier_degressif);
        const pos = memes.findIndex(o => o.i === idx);
        const debutPair = pos % 2 === 0 ? pos : pos - 1;
        memes.slice(debutPair, debutPair + 2).map(o => o.i).sort((a, b2) => b2 - a)
          .forEach(i => s.series.splice(i, 1));
      } else {
        s.series.splice(idx, 1);
      }
      renumberSeries();
      renderVariables();
    });
  }));
  box.querySelectorAll('.add-serie').forEach(b => b.addEventListener('click', () => {
    const exId = Number(b.dataset.ex);
    const ex = catalogue.find(e => e.id === exId);
    if (ex && ex.unilateral) {
      s.series.push({ exercice_id: exId, palier_degressif: 0, cote: 'gauche', echec: false });
      s.series.push({ exercice_id: exId, palier_degressif: 0, cote: 'droite', echec: false });
    } else {
      s.series.push({ exercice_id: exId, palier_degressif: 0, echec: false });
    }
    renumberSeries();
    renderVariables();
  }));
  box.querySelectorAll('.deg-btn').forEach(b => b.addEventListener('click', () => {
    const idx = Number(b.dataset.deg);
    const src = s.series[idx];
    const ex = catalogue.find(e => e.id === src.exercice_id);
    const p = Math.max(0, ...s.series.filter(r => r.exercice_id === src.exercice_id).map(r => r.palier_degressif)) + 1;
    if (ex && ex.unilateral) {
      s.series.splice(idx + 1, 0,
        { exercice_id: src.exercice_id, palier_degressif: p, cote: 'gauche', echec: false },
        { exercice_id: src.exercice_id, palier_degressif: p, cote: 'droite', echec: false });
    } else {
      s.series.splice(idx + 1, 0, { exercice_id: src.exercice_id, palier_degressif: p, echec: false });
    }
    renumberSeries();
    renderVariables();
  }));
  box.querySelectorAll('.rest-btn').forEach(b => b.addEventListener('click', () => {
    startRest(Number(b.dataset.rest));
  }));
  box.querySelectorAll('input[data-exressenti], input[data-exnote]').forEach(el => {
    el.addEventListener('input', () => {
      const exId = Number(el.dataset.exressenti || el.dataset.exnote);
      s.series.filter(r => r.exercice_id === exId).forEach(r => {
        if (el.dataset.exressenti) r.ressenti = el.value === '' ? null : Number(el.value);
        else r.note = el.value || null;
      });
    });
  });

  $('valider-seance-btn').addEventListener('click', () => {
    stopRest(false);
    renderValidation();
    scrollTopPage();
  });
  attachBreadcrumbNav();
}

/* ---- Contrôle de la séance : détection des anomalies ---- */
function buildRecap() {
  const s = saisieState;
  const exos = [...new Set(s.series.map(r => r.exercice_id))];
  const problemes = [];
  for (const exId of exos) {
    const ex = catalogue.find(e => e.id === exId);
    const rows = s.series.filter(r => r.exercice_id === exId);
    const unilat = !!(ex && ex.unilateral);
    const lignes = [];
    rows.forEach(r => {
      const label = r.palier_degressif === 0 ? 'Série ' + r.numero_serie : 'Dégressif';
      const manques = [];
      if (r.objectif) manques.push('objectif non validé (modifiez la série ou cochez-la)');
      if (r.poids_kg === null || r.poids_kg === undefined) manques.push('pas de poids');
      if (r.repetitions === null || r.repetitions === undefined) manques.push('pas de répétition');
      if (!manques.length) return;
      let texte;
      if (manques.length === 1) texte = manques[0] + ' indiqué';
      else if (manques.length === 2) texte = manques[0] + ' ni de ' + manques[1].replace('pas de ', '') + ' indiqué';
      else texte = manques[0] + ', de ' + manques[1].replace('pas de ', '') + ' ni de ' + manques[2].replace('pas de ', '') + ' indiqué';
      lignes.push(label + ' : ' + texte);
    });
    if (lignes.length) problemes.push({ nom: ex ? ex.nom : 'Exercice ' + exId, lignes });
  }
  return problemes;
}

function recapHtml(problemes) {
  if (!problemes.length) return `<p class="recap-ok">Séance correcte</p>`;
  return `<p class="recap-bad">Éléments non saisis :</p>` + problemes.map(p =>
    `<p class="recap-exo">« ${esc(p.nom)} » non saisi :</p>
     <ul class="recap-list">` + p.lignes.map(l => `<li>${esc(l)}</li>`).join('') + `</ul>`
  ).join('');
}

function recapText(problemes) {
  return problemes.map(p => '« ' + p.nom + ' » non saisi : ' + p.lignes.map(l => '- ' + l).join(' ')).join('\n');
}

/* ---- Étape 3 : validation ---- */
function renderValidation() {
  const box = $('saisie-container');
  const s = saisieState;
  const problemes = buildRecap();
  let html = `${breadcrumb('Valider la séance')}
  <div class="page-header"><h2>${esc(saisieTitre())}</h2></div>
  <div class="card">
    <h3>Récapitulatif</h3>
    ${recapHtml(problemes)}
    <button class="btn" id="retour-variables-btn">Retour à la saisie</button>
  </div>
  <div class="card">
    <h3>Ressenti de la séance (facultatif)</h3>
    <label>Ressenti global (1 à 10) <input type="number" id="val-ressenti" min="1" max="10" value="${s.ressenti ?? ''}"></label>
    <label>Notes <textarea id="val-notes" rows="3">${esc(s.notes)}</textarea></label>
    <button class="btn primary" id="save-seance-btn">Enregistrer la séance</button>
  </div>`;
  box.innerHTML = html;
  attachBreadcrumbNav();
  $('retour-variables-btn').addEventListener('click', () => renderVariables());
  $('save-seance-btn').addEventListener('click', async () => {
    s.ressenti = $('val-ressenti').value === '' ? null : Number($('val-ressenti').value);
    s.notes = $('val-notes').value || null;
    if (problemes.length) {
      const ok = confirm('La séance présente des éléments non saisis :\n\n' + recapText(problemes) +
        '\n\nVoulez-vous vraiment l\'enregistrer ?');
      if (!ok) return;
    }
    try {
      renumberSeries();
      let seanceId = s.seanceId;
      if (seanceId) {
        await updateRow('seances', seanceId, {
          date_seance: s.date, type_seance: s.type,
          ressenti_global: s.ressenti, notes: s.notes,
        });
        await deleteRows('series', 'seance_id=eq.' + seanceId);
      } else {
        const seance = await insertRows('seances', {
          date_seance: s.date, sport: 'musculation', type_seance: s.type,
          ressenti_global: s.ressenti, notes: s.notes,
        });
        seanceId = seance.id;
      }
      const rows = s.series.map(r => ({
        seance_id: seanceId, exercice_id: r.exercice_id,
        numero_serie: r.numero_serie ?? null, palier_degressif: r.palier_degressif ?? 0,
        poids_kg: r.poids_kg ?? null, repetitions: r.repetitions ?? null,
        cote: normCote(r.cote), echec: !!r.echec,
        repos_s: r.repos_s ?? null, ressenti: r.ressenti ?? null, note: r.note ?? null,
        repos_reel_s: r.repos_reel_s ?? null,
      })).filter(r => r.poids_kg != null || r.repetitions != null);
      if (rows.length) await insertRows('series', rows);
      saisieState = null;
      alert('Séance enregistrée !');
      showPage('seances');
    } catch (e) {
      if (e.message === 'session') { sessionPerdue(); return; }
      alert("Erreur d'enregistrement : " + (e.message || e));
    }
  });
}

/* ---- Barre de repos : mesure du temps réel ---- */
let restTracking = null;
function startRest(idx) {
  getCtx();
  stopRest(false);
  restTracking = { idx, start: Date.now() };
  $('rest-bar').classList.remove('hidden');
  $('rest-sec').textContent = '00:00.00';
  restTracking.timer = setInterval(() => {
    $('rest-sec').textContent = fmtRace((Date.now() - restTracking.start) / 1000);
  }, 50);
}
function stopRest(record) {
  if (!restTracking) return;
  clearInterval(restTracking.timer);
  const idx = restTracking.idx;
  const sec = Math.floor((Date.now() - restTracking.start) / 1000);
  restTracking = null;
  $('rest-bar').classList.add('hidden');
  if (record && saisieState && saisieState.series[idx]) {
    saisieState.series[idx].repos_reel_s = sec;
    renderVariables();
  }
}
$('rest-reprise').addEventListener('click', () => {
  beep(880, 0.2);
  if (navigator.vibrate) navigator.vibrate(150);
  stopRest(true);
});

/* ---- Modifier une séance passée : ouvre la saisie des variables ---- */
async function openSeance(seance) {
  const series = await selectRows('series', 'seance_id=eq.' + seance.id);
  saisieState = {
    seanceId: seance.id, date: seance.date_seance, type: seance.type_seance || 'Autre',
    nomModele: null, modeleId: null, ressenti: seance.ressenti_global, notes: seance.notes || '',
    series: (series || []).map(r => ({
      exercice_id: r.exercice_id, numero_serie: r.numero_serie,
      palier_degressif: r.palier_degressif, poids_kg: r.poids_kg,
      repetitions: r.repetitions, cote: normCote(r.cote), echec: r.echec,
      repos_s: r.repos_s, ressenti: r.ressenti, note: r.note, repos_reel_s: r.repos_reel_s,
    })),
  };
  await loadCatalogue();
  renumberSeries();
  showPage('saisie');
  renderVariables();
}

/* ---- Page « Séance et note » : détail d'une séance passée ---- */
let seanceNote = null;

async function openSeanceNote(seance) {
  let series;
  try {
    series = await selectRows('series', 'seance_id=eq.' + seance.id);
  } catch (e) {
    if (e.message === 'session') { sessionPerdue(); return; }
    series = [];
  }
  seanceNote = { seance, series };
  await loadCatalogue();
  showPage('seance-note');
  renderSeanceNote();
}

function renderSeanceNote() {
  const box = $('seance-note-container');
  const s = seanceNote.seance;
  const series = seanceNote.series;
  const byEx = {};
  for (const r of series) (byEx[r.exercice_id] = byEx[r.exercice_id] || []).push(r);

  let corpsSeance = '';
  for (const [exId, rows] of Object.entries(byEx)) {
    const ex = catalogue.find(e => e.id === Number(exId));
    const principales = rows.filter(r => r.palier_degressif === 0);
    corpsSeance += `<p class="sn-exo"><strong>${ex ? esc(ex.nom) : 'Exercice ' + exId}</strong></p>
      <ul class="sn-list">` + principales.map((r, i) => {
        const vals = [
          r.poids_kg === 0 ? 'PDC' : (r.poids_kg != null ? r.poids_kg + ' kg' : null),
          r.repetitions != null ? '×' + r.repetitions : null,
          normCote(r.cote),
          r.repos_reel_s != null ? 'repos ' + r.repos_reel_s + ' s' : null,
        ].filter(Boolean).join(', ');
        const ncNote = normCote(r.cote); const letter = ncNote === 'gauche' ? ' G' : (ncNote === 'droite' ? ' D' : '');
        return `<li>Série ${r.numero_serie || (i + 1)}${letter} : ${vals || 'non renseignée'}</li>`;
      }).join('') + `</ul>`;
  }

  box.innerHTML = `
    <div class="page-header">
      <h2>${fmtDate(s.date_seance)} - ${esc(s.type_seance || 'Séance')}</h2>
      <button class="btn small" id="sn-edit">Modifier</button>
    </div>
    <div class="card">
      <h3>Séance</h3>
      ${corpsSeance || '<p>Aucune série enregistrée pour cette séance.</p>'}
    </div>
    <div class="card">
      <h3>Note</h3>
      <label>Ressenti global (1 à 10) <input type="number" id="sn-ressenti" min="1" max="10" value="${s.ressenti_global ?? ''}"></label>
      <label>Notes <textarea id="sn-notes" rows="3">${esc(s.notes)}</textarea></label>
      <button class="btn primary" id="sn-save">Enregistrer la note</button>
    </div>
    <div class="page-footer">
      <button class="btn primary" id="sn-to-modele">Utiliser cette séance comme séance type</button>
      <button class="btn" id="sn-refaire">Refaire cette séance aujourd'hui</button>
    </div>`;

  $('sn-edit').addEventListener('click', () => openSeance(s));
  $('sn-save').addEventListener('click', async () => {
    const ressenti = $('sn-ressenti').value === '' ? null : Number($('sn-ressenti').value);
    const notes = $('sn-notes').value || null;
    try {
      await updateRow('seances', s.id, { ressenti_global: ressenti, notes });
      seanceNote.seance.ressenti_global = ressenti;
      seanceNote.seance.notes = notes;
      alert('Note enregistrée.');
    } catch (e) {
      if (e.message === 'session') { sessionPerdue(); return; }
      alert('Erreur : ' + e.message);
    }
  });
  $('sn-to-modele').addEventListener('click', async () => {
    const defaut = (s.type_seance || 'Séance') + ' du ' + s.date_seance;
    const nom = prompt('Nom du modèle ?', defaut);
    if (!nom || !nom.trim()) return;
    const byEx2 = {};
    for (const r of series) {
      if (!byEx2[r.exercice_id]) byEx2[r.exercice_id] = { exercice_id: r.exercice_id, nom: '', series: [] };
      byEx2[r.exercice_id].series.push({
        palier: r.palier_degressif, poids: r.poids_kg, reps: r.repetitions,
        cote: normCote(r.cote), repos: r.repos_s,
      });
    }
    const contenu = Object.values(byEx2);
    if (!contenu.length) { alert('Cette séance ne contient aucune série.'); return; }
    try {
      await insertRows('modeles', { nom: nom.trim(), type_seance: s.type_seance, contenu });
    } catch (e) { alert('Erreur : ' + e.message); return; }
    alert('Séance type créée !');
  });
  $('sn-refaire').addEventListener('click', () => dupliquerSeance(s));
}

/* ---- Utiliser une séance passée : copie à la date du jour ---- */
async function dupliquerSeance(seance) {
  const series = await selectRows('series', 'seance_id=eq.' + seance.id);
  saisieState = {
    seanceId: null, date: todayISO(), type: seance.type_seance || 'Autre',
    nomModele: null, modeleId: null, ressenti: null, notes: '',
    series: (series || []).map(r => ({
      exercice_id: r.exercice_id,
      palier_degressif: r.palier_degressif, poids_kg: r.poids_kg,
      repetitions: r.repetitions, cote: normCote(r.cote), echec: false,
      repos_s: r.repos_s, ressenti: null, note: null, repos_reel_s: null,
    })),
  };
  await loadCatalogue();
  renumberSeries();
  showPage('saisie');
  renderVariables();
}

/* ============================================
   Séances (historique)
   ============================================ */
$('seances-new-btn').addEventListener('click', async () => {
  saisieState = { seanceId: null, date: todayISO(), type: 'Push', nomModele: null, modeleId: null, ressenti: null, notes: '', series: [] };
  await loadCatalogue();
  showPage('saisie');
  renderFixe();
});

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
    list.innerHTML = '<p>Aucune séance pour le moment.</p>';
    return;
  }
  for (const s of seances) {
    const div = document.createElement('div');
    div.className = 'list-item list-btn';
    div.innerHTML = `<div><div class="t">${fmtDate(s.date_seance)} - ${esc(s.type_seance || 'Séance')}</div>
      <div class="s">${s.ressenti_global ? 'Ressenti : ' + s.ressenti_global + '/10' : ''}</div></div>
      <span class="del" title="Supprimer la séance">×</span>`;
    div.querySelector('.del').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Supprimer définitivement cette séance ?')) return;
      await deleteRows('seances', 'id=eq.' + s.id);
      loadSeances();
    });
    div.addEventListener('click', () => openSeanceNote(s));
    list.appendChild(div);
  }
}

/* ============================================
   Modèles : liste
   ============================================ */
let modelesData = [];

async function loadModeles() {
  try {
    modelesData = await selectRows('modeles', 'order=nom');
  } catch (e) {
    if (e.message === 'session') { sessionPerdue(); return; }
    return;
  }
  $('modele-from-box').classList.add('hidden');
  const list = $('modeles-list');
  list.innerHTML = '';
  if (!modelesData.length) {
    list.innerHTML = '<p>Aucun modèle. Créez-en un manuellement ou depuis une séance passée.</p>';
    return;
  }
  for (const m of modelesData) {
    const div = document.createElement('div');
    div.className = 'list-item list-btn';
    const nb = (m.contenu || []).length;
    div.innerHTML = `<div><div class="t">${esc(m.nom)}</div>
      <div class="s">${esc(m.type_seance || '')} - ${nb} exercice(s)</div></div>
      <span class="del" title="Supprimer la séance type">×</span>`;
    div.querySelector('.del').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Supprimer cette séance type ?')) return;
      await deleteRows('modeles', 'id=eq.' + m.id);
      loadModeles();
    });
    div.addEventListener('click', () => {
      openChoixPopup(esc(m.nom), [
        { label: 'Utiliser', cls: 'primary', fn: () => utiliserModele(m) },
        { label: 'Modifier', fn: () => openModeleEdit(m) },
      ]);
    });
    list.appendChild(div);
  }
}

async function utiliserModele(m) {
  saisieState = { seanceId: null, date: todayISO(), type: m.type_seance || 'Push', nomModele: m.nom, modeleId: m.id, ressenti: null, notes: '', series: [] };
  await loadCatalogue();
  await loadModeleSeries();
  showPage('saisie');
  renderVariables();
}

$('modele-new-btn').addEventListener('click', () => openModeleEdit(null));
$('modele-from-seance-btn').addEventListener('click', async () => {
  const seances = await selectRows('seances', 'order=date_seance.desc&limit=30');
  $('from-seance-select').innerHTML = seances.map(s =>
    `<option value="${s.id}">${fmtDate(s.date_seance)} - ${esc(s.type_seance || 'Séance')}</option>`).join('');
  $('from-modele-nom').value = '';
  $('modele-from-box').classList.remove('hidden');
});
$('from-modele-cancel-btn').addEventListener('click', () => $('modele-from-box').classList.add('hidden'));
$('from-modele-go-btn').addEventListener('click', async () => {
  const seanceId = Number($('from-seance-select').value);
  const nom = $('from-modele-nom').value.trim();
  if (!nom) { alert('Donnez un nom au modèle.'); return; }
  const [seance] = await selectRows('seances', 'id=eq.' + seanceId);
  const series = await selectRows('series', 'seance_id=eq.' + seanceId);
  const byEx = {};
  for (const r of series) {
    if (!byEx[r.exercice_id]) byEx[r.exercice_id] = { exercice_id: r.exercice_id, nom: '', series: [] };
    byEx[r.exercice_id].series.push({ palier: r.palier_degressif, poids: r.poids_kg, reps: r.repetitions, cote: normCote(r.cote), repos: r.repos_s });
  }
  const contenu = Object.values(byEx);
  if (!contenu.length) { alert('Cette séance ne contient aucune série.'); return; }
  try {
    await insertRows('modeles', { nom, type_seance: seance.type_seance, contenu });
  } catch (e) { alert("Erreur : " + e.message); return; }
  alert('Modèle créé !');
  loadModeles();
});

/* ============================================
   Modèles : éditeur (Nom - Type, puis exercices)
   ============================================ */
let modeleEdit = null;

async function openModeleEdit(m) {
  modeleEdit = m
    ? { id: m.id, nom: m.nom, type: m.type_seance || 'Push', contenu: JSON.parse(JSON.stringify(m.contenu || [])), step: 2 }
    : { id: null, nom: '', type: 'Push', contenu: [], step: 1 };
  await loadCatalogue();
  showPage('modeles-edit');
  renderModeleEdit();
}

function renderModeleEdit() {
  const box = $('modeles-edit-container');
  const me = modeleEdit;

  if (me.step === 1) {
    box.innerHTML = `<div class="page-header"><h2>Nouveau modèle</h2></div>
    <div class="card">
      <h3>Nom et type de la séance</h3>
      <label>Nom <input type="text" id="me-nom" value="${esc(me.nom)}" placeholder="Ex : Push standard"></label>
      <label>Type
        <select id="me-type">
          ${['Push', 'Pull', 'Legs', 'Full body', 'Autre'].map(t =>
            `<option ${t === me.type ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </label>
      <button class="btn primary" id="me-continue">Continuer</button>
    </div>`;
    $('me-continue').addEventListener('click', () => {
      const nom = $('me-nom').value.trim();
      if (!nom) { alert('Donnez un nom au modèle.'); return; }
      me.nom = nom;
      me.type = $('me-type').value;
      me.step = 2;
      renderModeleEdit();
    });
    return;
  }

  let html = `<div class="page-header">
    <h2>${esc(me.nom)} - ${esc(me.type)}</h2>
    <button class="btn primary" id="header-add-ex-modele">+ Exercice</button>
  </div>`;
  if (!me.closed) me.closed = {};
  me.contenu.forEach((bloc, bi) => {
    const plie = !!me.closed[bi];
    html += `<div class="card exercice-bloc ${plie ? 'collapsed' : ''}" data-exbloc="${bi}">
      <div class="exercice-head">
        <button type="button" class="drag-handle" data-dragexo="${bi}" title="Déplacer l'exercice">☰</button>
        <button type="button" class="exo-toggle" data-togglebloc="${bi}">${esc(bloc.nom || 'Exercice')}</button>
        <span class="head-actions">
          <button class="btn tiny info-btn" data-infoexo="${bloc.exercice_id}" title="Informations sur l'exercice">ℹ</button>
          <button class="btn tiny add-serie" data-addserie="${bi}" title="Ajouter une série">+</button>
        </span>
      </div>
      <div class="exercice-body">`;
    bloc.series.forEach((s, si) => {
      html += `<div class="serie-row modele-row">
        <span class="pal">${s.palier === 0 ? 'S' + (si + 1) : ''}</span>
        <input type="number" inputmode="decimal" step="0.1" placeholder="kg" value="${s.poids ?? ''}" data-bi="${bi}" data-si="${si}" data-f="poids">
        <input type="number" inputmode="numeric" placeholder="rep" value="${s.reps ?? ''}" data-bi="${bi}" data-si="${si}" data-f="reps">
        <input type="number" placeholder="repos (s)" value="${s.repos ?? ''}" data-bi="${bi}" data-si="${si}" data-f="repos">
        <span></span>
        <button class="del" data-delserie="${bi}:${si}">×</button>
      </div>`;
    });
    html += `</div>
    <div class="exercice-foot">
      <button class="btn small danger" data-delexo="${bi}">Retirer l'exercice</button>
    </div></div>`;
  });
  html += `<div class="page-footer">
    <button class="btn primary" id="modele-save-btn">${me.id ? 'Enregistrer les modifications' : 'Enregistrer le modèle'}</button>
    <button class="btn" id="modele-back-btn">Retour</button>
  </div>`;
  box.innerHTML = html;

  $('header-add-ex-modele').addEventListener('click', () => {
    openExercicePopup((id) => {
      const ex = catalogue.find(e => e.id === id);
      me.contenu.push({ exercice_id: id, nom: ex ? ex.nom : '', series: [{ palier: 0, poids: null, reps: null, repos: null }] });
      renderModeleEdit();
    }, me.type);
  });
  box.querySelectorAll('input[data-bi]').forEach(el => {
    el.addEventListener('input', () => {
      const s = me.contenu[Number(el.dataset.bi)].series[Number(el.dataset.si)];
      s[el.dataset.f] = el.value === '' ? null : Number(el.value);
    });
  });
  box.querySelectorAll('[data-togglebloc]').forEach(b => b.addEventListener('click', () => {
    const bi = b.dataset.togglebloc;
    me.closed[bi] = !me.closed[bi];
    const bloc = b.closest('.exercice-bloc');
    bloc.classList.toggle('collapsed', me.closed[bi]);
  }));
  box.querySelectorAll('[data-infoexo]').forEach(b => b.addEventListener('click', () => {
    openExoInfoPopup(Number(b.dataset.infoexo));
  }));
  attachExoDrag(box, (from, to) => {
    const [b] = me.contenu.splice(from, 1);
    me.contenu.splice(to, 0, b);
    renderModeleEdit();
  });
  box.querySelectorAll('button[data-addserie]').forEach(b => b.addEventListener('click', () => {
    me.contenu[Number(b.dataset.addserie)].series.push({ palier: 0, poids: null, reps: null, repos: null });
    renderModeleEdit();
  }));
  box.querySelectorAll('button[data-delexo]').forEach(b => b.addEventListener('click', () => {
    const bi = Number(b.dataset.delexo);
    openConfirmPopup('Supprimer l\'exercice ?', () => {
      me.contenu.splice(bi, 1);
      renderModeleEdit();
    });
  }));
  box.querySelectorAll('button[data-delserie]').forEach(b => b.addEventListener('click', () => {
    const [bi, si] = b.dataset.delserie.split(':').map(Number);
    openConfirmPopup('Supprimer la série ?', () => {
      me.contenu[bi].series.splice(si, 1);
      if (!me.contenu[bi].series.length) me.contenu.splice(bi, 1);
      renderModeleEdit();
    });
  }));
  $('modele-back-btn').addEventListener('click', () => { modeleEdit = null; showPage('modeles'); });
  $('modele-save-btn').addEventListener('click', async () => {
    const contenu = me.contenu.filter(b => b.series.length);
    try {
      if (me.id) await updateRow('modeles', me.id, { nom: me.nom, type_seance: me.type, contenu });
      else await insertRows('modeles', { nom: me.nom, type_seance: me.type, contenu });
    } catch (e) { alert("Erreur : " + e.message); return; }
    alert('Modèle enregistré !');
    modeleEdit = null;
    showPage('modeles');
  });
}

/* ============================================
   Exercices (catalogue et fiche d'exercice)
   ============================================ */
async function loadExercices() {
  let data;
  try {
    data = await selectRows('exercices', 'sport=eq.musculation&order=nom');
  } catch (e) {
    if (e.message === 'session') sessionPerdue();
    return;
  }
  const list = $('exercices-list');
  list.innerHTML = '';
  if (!data.length) {
    list.innerHTML = '<p>Catalogue vide. Créez votre premier exercice ou importez la liste de départ.</p>';
  }
  for (const ex of data) {
    const div = document.createElement('div');
    div.className = 'list-item list-btn';
    div.innerHTML = `<div><div class="t">${esc(ex.nom)}</div>
      <div class="s">${esc(ex.groupe_musculaire || '')}</div></div>`;
    div.addEventListener('click', () => showExFiche(ex));
    list.appendChild(div);
  }
}

/* Fiche d'exercice : header nom, body groupe/description/vidéo/note, footer bouton vidéo */
const GROUPES_MUSC = ['Pectoraux', 'Dos', 'Épaules', 'Trapèzes', 'Biceps', 'Triceps', 'Avant-bras',
  'Quadriceps', 'Ischios', 'Fessiers', 'Adducteurs', 'Mollets', 'Lombaires', 'Abdominaux', 'Cardio'];

function showExFiche(ex) {
  showPage('exercice-fiche');
  const box = $('exercice-fiche-container');
  const groupes = GROUPES_MUSC.slice();
  if (ex.groupe_musculaire && !groupes.includes(ex.groupe_musculaire)) groupes.unshift(ex.groupe_musculaire);
  const liens = Array.isArray(ex.liens) ? ex.liens.slice() : [];
  box.innerHTML = `
    <div class="page-header">
      <h2>${esc(ex.nom)}</h2>
    </div>
    <div class="card">
      <h3>Fiche de l'exercice</h3>
      <label>Groupe musculaire
        <select id="exf-groupe">
          ${groupes.map(g => `<option ${g === ex.groupe_musculaire ? 'selected' : ''}>${esc(g)}</option>`).join('')}
          <option value="" ${!ex.groupe_musculaire ? 'selected' : ''}>Non renseigné</option>
        </select>
      </label>
      <label>Exercice unilatéral (gauche / droite)</label>
      <div class="coches">
        <button type="button" class="coche ${ex.unilateral ? 'actif' : ''}" data-unilat="true">Oui</button>
        <button type="button" class="coche ${!ex.unilateral ? 'actif' : ''}" data-unilat="false">Non</button>
      </div>
      <input type="hidden" id="exf-unilat" value="${ex.unilateral ? 'true' : 'false'}">
      <label>Description <textarea id="exf-desc" rows="4">${esc(ex.description)}</textarea></label>
      <label>Liens</label>
      <div id="exf-liens">
        ${liens.length ? liens.map((u, i) => `<div class="lien-row">
          <a class="btn small" href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>
          <button type="button" class="del" data-dellien="${i}" title="Supprimer le lien">×</button>
        </div>`).join('') : '<p class="hint">Aucun lien pour le moment.</p>'}
      </div>
      <label>Note <textarea id="exf-note" rows="2">${esc(ex.note)}</textarea></label>
      <button class="btn primary" id="exf-save">Enregistrer</button>
    </div>
    <div class="card">
      <h3>Ajouter un lien</h3>
      <button class="btn small" id="exf-addlien">+ Ajouter un lien</button>
    </div>`;

  const rechargerLiens = () => {
    const zone = $('exf-liens');
    if (!liens.length) {
      zone.innerHTML = '<p class="hint">Aucun lien. Ajoutez par exemple la fiche RepCount de cet exercice.</p>';
      return;
    }
    zone.innerHTML = liens.map((u, i) => `<div class="lien-row">
      <a class="btn small" href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>
      <button type="button" class="del" data-dellien="${i}" title="Supprimer le lien">×</button>
    </div>`).join('');
    zone.querySelectorAll('[data-dellien]').forEach(b => b.addEventListener('click', () => {
      liens.splice(Number(b.dataset.dellien), 1);
      rechargerLiens();
    }));
  };

  $('exf-addlien').addEventListener('click', () => {
    const u = prompt('Adresse du lien ?', 'https://www.repcountapp.com/fr/exercises/');
    if (!u || !u.trim()) return;
    liens.push(u.trim());
    rechargerLiens();
  });
  box.querySelectorAll('[data-dellien]').forEach(b => b.addEventListener('click', () => {
    liens.splice(Number(b.dataset.dellien), 1);
    rechargerLiens();
  }));

  box.querySelectorAll('.coche[data-unilat]').forEach(b => b.addEventListener('click', () => {
    $('exf-unilat').value = b.dataset.unilat;
    box.querySelectorAll('.coche[data-unilat]').forEach(c => c.classList.toggle('actif', c === b));
  }));

  $('exf-save').addEventListener('click', async () => {
    const complet = {
      groupe_musculaire: $('exf-groupe').value || null,
      description: $('exf-desc').value || null,
      note: $('exf-note').value || null,
      unilateral: $('exf-unilat').value === 'true',
      liens,
    };
    /* essais successifs : certaines colonnes (note, unilateral, liens) peuvent ne pas exister encore */
    const essais = [complet];
    const variantes = [
      ['note'], ['unilateral'], ['liens'], ['note', 'unilateral'], ['note', 'liens'],
      ['unilateral', 'liens'], ['note', 'unilateral', 'liens'],
    ];
    for (const cols of variantes) {
      const p = Object.assign({}, complet);
      cols.forEach(c => delete p[c]);
      essais.push(p);
    }
    let ok = false;
    let derniereErreur = null;
    for (const p of essais) {
      try { await updateRow('exercices', ex.id, p); ok = true; break; }
      catch (e) { derniereErreur = e; }
    }
    if (!ok) {
      if (derniereErreur && derniereErreur.message === 'session') { sessionPerdue(); return; }
      alert('Erreur : ' + (derniereErreur ? derniereErreur.message : 'inconnue'));
      return;
    }
    alert('Exercice enregistré.');
    showPage('exercices');
  });
}

$('exercice-new-btn').addEventListener('click', async () => {
  const nom = prompt('Nom du nouvel exercice ?');
  if (!nom) return;
  try {
    const ex = await insertRows('exercices', { nom: nom.trim(), sport: 'musculation' });
    showExFiche(ex);
  } catch (e) { alert("Erreur : " + e.message); }
});

/* Éditeur : correspondance type de séance / groupes musculaires */
$('exercice-types-btn').addEventListener('click', () => {
  const map = typesGroupes();
  const types = Object.keys(TYPES_GROUPES_DEFAUT);
  const existing = document.getElementById('popup-types');
  if (existing) existing.remove();
  const div = document.createElement('div');
  div.className = 'popup-backdrop';
  div.id = 'popup-types';
  div.innerHTML = `<div class="popup">
    <h3>Types de séance et groupes musculaires</h3>
    <p class="hint">Pour chaque type, indiquez les groupes musculaires séparés par des virgules. Laissez vide pour proposer tous les exercices.</p>
    ${types.map(t => `<label>${t}
      <input type="text" data-type="${t}" value="${(map[t] || []).join(', ')}" placeholder="Tous les groupes">
    </label>`).join('')}
    <button class="btn primary block" id="popup-types-ok">Enregistrer</button>
    <button class="btn block" id="popup-types-cancel">Annuler</button>
  </div>`;
  document.body.appendChild(div);
  div.addEventListener('click', (e) => { if (e.target === div) div.remove(); });
  $('popup-types-cancel').addEventListener('click', () => div.remove());
  $('popup-types-ok').addEventListener('click', () => {
    const nouveau = {};
    div.querySelectorAll('input[data-type]').forEach(i => {
      const v = i.value.trim();
      nouveau[i.dataset.type] = v === '' ? null : v.split(',').map(x => x.trim()).filter(Boolean);
    });
    localStorage.setItem('trilog_types_groupes', JSON.stringify(nouveau));
    div.remove();
    alert('Correspondances enregistrées.');
  });
});

$('exercice-seed-btn').addEventListener('click', async () => {
  const depart = ['Bench barre', 'Bench haltères', 'Développe militaire', 'Élévations latérales',
    'Triceps poulie (dégressif)', 'Poulie triceps barre', 'Pecs bas poulie', 'Tractions',
    'Rowing barre', 'Tirage poulie horizontal', 'Tirage vertical', 'Biceps poulie haute',
    'Biceps poulie basse', 'Bûcheron', 'Soulève de terre lombaire', 'Montée en force',
    'Squat', 'Leg press', 'Leg curl', 'Mollets debout', 'Gainage'];
  try {
    const data = await selectRows('exercices', 'sport=eq.musculation');
    const nouveaux = depart.filter(n => !data.some(e => e.nom === n))
      .map(n => ({ nom: n, sport: 'musculation' }));
    if (nouveaux.length === 0) { alert('Les exercices de départ sont déjà importés.'); return; }
    await insertRows('exercices', nouveaux);
    alert('Exercices de départ importés !');
    loadExercices();
  } catch (e) { alert("Erreur : " + e.message); }
});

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
  let acts;
  try {
    acts = await selectRows('activites_endurance', 'sport=eq.' + c.sport + '&order=date_activite.desc&limit=20');
  } catch (e) {
    if (e.message === 'session') sessionPerdue();
    return;
  }
  const list = $(c.list);
  list.innerHTML = '';
  if (!acts || acts.length === 0) {
    list.innerHTML = `<p>Aucune sortie enregistrée.</p>`;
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
   Chronomètre (format minutes:secondes.centièmes)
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

/* --- Minuteur de pause (décompte au centième) --- */
let chrono = { remaining: 0, total: 0, endTime: null, timer: null, running: false, lastWhole: null };
document.querySelectorAll('.preset').forEach(b => b.addEventListener('click', () => {
  setChrono(Number(b.dataset.sec));
}));
function setChrono(sec) {
  stopTimer('chrono');
  chrono.remaining = sec; chrono.total = sec;
  $('chrono-display').textContent = fmtRace(sec);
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
  chrono.total = chrono.total || chrono.remaining;
  chrono.endTime = Date.now() + chrono.remaining * 1000;
  chrono.running = true;
  chrono.lastWhole = Math.ceil(chrono.remaining);
  startKeepAlive('Pause : ' + fmtRace(chrono.remaining));
  chrono.timer = setInterval(() => {
    const rem = (chrono.endTime - Date.now()) / 1000;
    if (rem <= 0) {
      beep(880, 0.3); setTimeout(() => beep(880, 0.3), 350); setTimeout(() => beep(1100, 0.5), 700);
      stopTimer('chrono');
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      $('chrono-display').textContent = fmtRace(chrono.total);
      return;
    }
    $('chrono-display').textContent = fmtRace(rem);
    updateKeepAliveTitle('Pause : ' + fmtRace(rem));
    const whole = Math.ceil(rem);
    if (whole !== chrono.lastWhole) {
      chrono.lastWhole = whole;
      if (whole <= 3) beep(660, 0.1);
    }
  }, 50);
});
$('chrono-pause').addEventListener('click', () => {
  if (chrono.running) {
    chrono.remaining = Math.max(0, (chrono.endTime - Date.now()) / 1000);
    stopTimer('chrono');
  }
});
$('chrono-reset').addEventListener('click', () => {
  setChrono(chrono.total || 90);
});

/* --- Fractionné (phases au centième) --- */
let interval = { timer: null, pi: 0, phases: [], phaseEnd: null, lastWhole: null };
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
  interval.phases = phases;
  interval.pi = 0;
  interval.phaseEnd = Date.now() + phases[0].sec * 1000;
  interval.lastWhole = phases[0].sec;
  startKeepAlive(phases[0].label + ' : ' + fmtRace(phases[0].sec));
  const tick = () => {
    const rem = (interval.phaseEnd - Date.now()) / 1000;
    if (rem <= 0) {
      const phase = interval.phases[interval.pi];
      beep(phase.freq, 0.25);
      if (navigator.vibrate) navigator.vibrate(200);
      interval.pi++;
      if (interval.pi >= interval.phases.length) {
        $('int-display').textContent = 'Terminé !';
        beep(880, 0.3); setTimeout(() => beep(1100, 0.6), 400);
        stopTimer('interval');
        return;
      }
      const next = interval.phases[interval.pi];
      interval.phaseEnd = Date.now() + next.sec * 1000;
      interval.lastWhole = next.sec;
      startKeepAlive(next.label + ' : ' + fmtRace(next.sec));
      return;
    }
    $('int-display').textContent = interval.phases[interval.pi].label + ' : ' + fmtRace(rem);
    updateKeepAliveTitle(interval.phases[interval.pi].label + ' : ' + fmtRace(rem));
    const whole = Math.ceil(rem);
    if (whole !== interval.lastWhole) {
      interval.lastWhole = whole;
      if (whole <= 3) beep(550, 0.08);
    }
  };
  tick();
  interval.timer = setInterval(tick, 50);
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
