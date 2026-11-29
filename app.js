import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { createQuiz } from './quiz.js';

const app = document.getElementById('app');
const isConfigured = !SUPABASE_URL.includes('JOUW-PROJECT') && !SUPABASE_ANON_KEY.includes('JOUW-');
const supabase = isConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let state = { user: null, couple: null, members: [], notes: [] };
let timers = [];
let channel = null;
let currentView = null;
let quiz = null;
let activeTab = 'home';

// ---------- Hulpjes ----------

const $ = (sel, root = document) => root.querySelector(sel);

function show(tplId) {
  cleanup();
  currentView = tplId;
  app.replaceChildren($(`#${tplId}`).content.cloneNode(true));
  const logout = $('#logout-btn');
  if (logout) logout.onclick = () => supabase.auth.signOut();
}

function cleanup() {
  timers.forEach(clearInterval);
  timers = [];
  if (channel) { supabase.removeChannel(channel); channel = null; }
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

function floatHearts(fromEl, n = 6) {
  const r = fromEl.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const h = document.createElement('span');
    h.className = 'float-heart';
    h.textContent = ['💗', '💖', '💕', '❤️'][i % 4];
    h.style.left = `${r.left + r.width / 2 + (Math.random() - .5) * r.width}px`;
    h.style.top = `${r.top}px`;
    h.style.animationDelay = `${i * 80}ms`;
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 2000);
  }
}

const myTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Brussels';

function validTz(tz) {
  try { new Intl.DateTimeFormat('nl', { timeZone: tz }); return true; } catch { return false; }
}

function timeIn(tz) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date());
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(date) {
  const s = (new Date(date) - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, sec] of units) if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), u);
  return 'just now';
}

function nameOf(userId) {
  return state.members.find(m => m.user_id === userId)?.display_name ?? 'Someone';
}

function friendlyError(err) {
  const m = err?.message || String(err);
  if (m.includes('Invalid login credentials')) return 'Wrong email or password.';
  if (m.includes('Email not confirmed')) return 'Please confirm your email first using the link in your inbox.';
  if (m.includes('User already registered')) return 'An account with this email already exists.';
  // Database messages (also older Dutch versions of the schema)
  if (m.includes('Niet ingelogd') || m.includes('Not logged in')) return 'You are not logged in.';
  if (m.includes('Je hoort al bij een koppel') || m.includes('already part of')) return 'You are already part of a space.';
  if (m.includes('Deze code bestaat niet') || m.includes('code does not exist')) return 'This code does not exist.';
  if (m.includes('Dit koppel is al compleet') || m.includes('already full')) return 'This space is already full.';
  return m;
}

// ---------- Schermen ----------

function renderAuth() {
  show('tpl-auth');
  let mode = 'login';
  const form = $('#auth-form');
  const msg = $('#auth-msg');
  const submit = form.querySelector('button[type=submit]');

  app.querySelectorAll('.tab').forEach(tab => tab.onclick = () => {
    mode = tab.dataset.mode;
    app.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    submit.textContent = mode === 'login' ? 'Log in' : 'Sign up';
    form.password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    msg.textContent = '';
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    msg.className = 'msg'; msg.textContent = '';
    submit.disabled = true;
    const email = form.email.value.trim();
    const password = form.password.value;
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: location.origin + location.pathname },
        });
        if (error) throw error;
        if (!data.session) {
          msg.className = 'msg ok';
          msg.textContent = '📬 Check your inbox and click the confirmation link.';
        }
      }
    } catch (err) {
      msg.textContent = friendlyError(err);
    } finally {
      submit.disabled = false;
    }
  };
}

function renderOnboard() {
  show('tpl-onboard');
  const form = $('#onboard-form');
  const msg = $('#onboard-msg');
  form.tz.value = myTz();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const action = e.submitter?.value ?? 'create';
    const name = form.name.value.trim();
    const tz = form.tz.value.trim();
    const code = form.code.value.trim();
    msg.textContent = '';

    if (!validTz(tz)) { msg.textContent = 'Unknown time zone, e.g. Europe/Brussels or America/New_York.'; return; }
    if (action === 'join' && code.length !== 6) { msg.textContent = 'Enter your partner\'s 6-character code.'; return; }

    form.querySelectorAll('button').forEach(b => b.disabled = true);
    const { error } = action === 'create'
      ? await supabase.rpc('create_couple', { p_display_name: name, p_timezone: tz })
      : await supabase.rpc('join_couple', { p_code: code, p_display_name: name, p_timezone: tz });
    form.querySelectorAll('button').forEach(b => b.disabled = false);

    if (error) { msg.textContent = friendlyError(error); return; }
    route();
  };
}

async function loadDashboardData() {
  const coupleId = state.couple.id;
  const [c, m, n] = await Promise.all([
    supabase.from('couples').select('*').eq('id', coupleId).single(),
    supabase.from('members').select('*').eq('couple_id', coupleId).order('created_at'),
    supabase.from('notes').select('*').eq('couple_id', coupleId).order('created_at', { ascending: false }).limit(100),
  ]);
  if (c.data) state.couple = c.data;
  state.members = m.data ?? [];
  state.notes = n.data ?? [];

  const partner = state.members.find(x => x.user_id !== state.user.id);
  if (partner) {
    const { data } = await supabase.from('pings').select('*')
      .eq('couple_id', coupleId).eq('sender_id', partner.user_id)
      .order('created_at', { ascending: false }).limit(1);
    state.lastPing = data?.[0] ?? null;
  } else {
    state.lastPing = null;
  }
}

function paintDashboard() {
  const { couple, members, user } = state;
  const partner = members.find(x => x.user_id !== user.id);

  $('#couple-name').textContent = partner
    ? `${nameOf(user.id)} & ${partner.display_name}`
    : `${nameOf(user.id)} & …`;

  const invite = $('#invite');
  invite.hidden = members.length >= 2;
  $('#invite-code').textContent = couple.invite_code;

  paintClocks();
  paintCountdown();
  paintNotes();

  $('#last-ping').textContent = !partner
    ? 'Once your partner joins, they\'ll see when you\'re thinking of them.'
    : state.lastPing
      ? `${partner.display_name} thought of you ${ago(state.lastPing.created_at)} 💭`
      : `No thoughts from ${partner.display_name} yet.`;

  const input = $('#meeting-form').when;
  if (couple.next_meeting && document.activeElement !== input) {
    const d = new Date(couple.next_meeting);
    input.value = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
}

function paintClocks() {
  const el = $('#clocks');
  if (!el) return;
  el.replaceChildren(...state.members.map(m => {
    const row = document.createElement('div');
    row.className = 'clock';
    const who = document.createElement('div');
    const name = document.createElement('span');
    name.className = 'who';
    name.textContent = m.user_id === state.user.id ? `${m.display_name} (you)` : m.display_name;
    const tz = document.createElement('span');
    tz.className = 'tz';
    tz.textContent = m.timezone.replace(/_/g, ' ');
    who.append(name, tz);
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = timeIn(m.timezone);
    row.append(who, time);
    return row;
  }));
}

function paintCountdown() {
  const el = $('#countdown');
  if (!el) return;
  const when = state.couple.next_meeting;
  if (!when) { el.textContent = 'No date set yet'; return; }
  const diff = new Date(when) - Date.now();
  if (diff <= 0) { el.innerHTML = 'You\'re together! 🥰'; return; }
  const d = Math.floor(diff / 86400000);
  const h = Math.floor(diff / 3600000) % 24;
  const m = Math.floor(diff / 60000) % 60;
  const s = Math.floor(diff / 1000) % 60;
  const dateText = new Date(when).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  el.innerHTML = `${d}d ${h}h ${m}m ${s}s<small></small>`;
  el.querySelector('small').textContent = dateText;
}

function paintNotes() {
  const list = $('#notes');
  if (!list) return;
  if (!state.notes.length) {
    const li = document.createElement('li');
    li.className = 'sub';
    li.textContent = 'No notes yet. Write the first one! ✍️';
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...state.notes.map(n => {
    const li = document.createElement('li');
    const mine = n.author_id === state.user.id;
    li.className = `note${mine ? ' mine' : ''}`;
    const p = document.createElement('p');
    p.textContent = n.content;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = `${nameOf(n.author_id)} · ${ago(n.created_at)}`;
    li.append(p, meta);
    if (mine) {
      const del = document.createElement('button');
      del.className = 'del';
      del.title = 'Delete';
      del.textContent = '✕';
      del.onclick = async () => {
        if (!confirm('Delete this note?')) return;
        const { error } = await supabase.from('notes').delete().eq('id', n.id);
        if (error) return toast(friendlyError(error));
        state.notes = state.notes.filter(x => x.id !== n.id);
        paintNotes();
      };
      li.append(del);
    }
    return li;
  }));
}

async function renderDashboard() {
  show('tpl-dashboard');
  await loadDashboardData();
  if (currentView !== 'tpl-dashboard') return;
  paintDashboard();

  timers.push(setInterval(() => { paintClocks(); paintCountdown(); }, 1000));

  // Tabs
  quiz = createQuiz({ supabase, getState: () => state, toast, root: $('#quiz') });
  const setTab = (tab) => {
    activeTab = tab;
    app.querySelectorAll('.tabbtn').forEach(b => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });
    app.querySelectorAll('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== tab);
    if (tab === 'quiz') quiz.open();
  };
  app.querySelectorAll('.tabbtn').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  setTab(activeTab);
  timers.push(setInterval(() => { paintNotes(); }, 60000));

  $('#copy-code').onclick = async () => {
    try { await navigator.clipboard.writeText(state.couple.invite_code); toast('Code copied 📋'); }
    catch { toast(`The code is ${state.couple.invite_code}`); }
  };

  $('#meeting-form').onsubmit = async (e) => {
    e.preventDefault();
    const value = e.target.when.value;
    if (!value) return;
    const next_meeting = new Date(value).toISOString();
    const { error } = await supabase.from('couples').update({ next_meeting }).eq('id', state.couple.id);
    if (error) return toast(friendlyError(error));
    state.couple.next_meeting = next_meeting;
    paintCountdown();
    toast('Date saved ✈️');
  };

  $('#ping-btn').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const { error } = await supabase.from('pings').insert({ couple_id: state.couple.id });
    btn.disabled = false;
    if (error) return toast(friendlyError(error));
    btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
    floatHearts(btn);
    toast('Sent! 💗');
  };

  $('#note-form').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const content = form.content.value.trim();
    if (!content) return;
    const btn = form.querySelector('button');
    btn.disabled = true;
    const { data, error } = await supabase.from('notes')
      .insert({ couple_id: state.couple.id, content }).select().single();
    btn.disabled = false;
    if (error) return toast(friendlyError(error));
    form.reset();
    if (!state.notes.some(n => n.id === data.id)) state.notes.unshift(data);
    paintNotes();
  };

  // Live updates
  const coupleFilter = `couple_id=eq.${state.couple.id}`;
  channel = supabase.channel(`couple-${state.couple.id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notes', filter: coupleFilter }, ({ new: n }) => {
      if (state.notes.some(x => x.id === n.id)) return;
      state.notes.unshift(n);
      paintNotes();
      if (n.author_id !== state.user.id) toast(`New note from ${nameOf(n.author_id)} 💌`);
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notes' }, ({ old }) => {
      state.notes = state.notes.filter(x => x.id !== old.id);
      paintNotes();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pings', filter: coupleFilter }, ({ new: p }) => {
      if (p.sender_id === state.user.id) return;
      state.lastPing = p;
      paintDashboard();
      toast(`${nameOf(p.sender_id)} is thinking of you! 💗`);
      floatHearts($('#ping-btn'), 10);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_answers', filter: coupleFilter }, ({ eventType, new: row }) => {
      if (eventType === 'DELETE') return quiz?.onPartnerDelete();
      if (row.user_id !== state.user.id) quiz?.onPartnerAnswer(row);
    })
    .subscribe();
}

// Bij terugkeren naar het tabblad: verse data (bv. partner sloot zich aan of wijzigde de datum)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && currentView === 'tpl-dashboard') {
    await loadDashboardData();
    paintDashboard();
    if (activeTab === 'quiz') quiz?.refresh();
  }
});

// ---------- Routering ----------

let routing = false;
async function route() {
  if (routing) return;
  routing = true;
  try {
    if (!state.user) return renderAuth();
    const { data, error } = await supabase.from('members').select('couple_id').eq('user_id', state.user.id).maybeSingle();
    if (error) {
      cleanup();
      app.innerHTML = '<section class="card narrow"><h1>Oops 😕</h1><p class="msg"></p><p class="sub">Did you run <code>supabase/schema.sql</code>?</p></section>';
      app.querySelector('.msg').textContent = friendlyError(error);
      return;
    }
    if (!data) return renderOnboard();
    state.couple = { id: data.couple_id };
    await renderDashboard();
  } finally {
    routing = false;
  }
}

if (!supabase) {
  show('tpl-setup');
} else {
  let started = false;
  supabase.auth.onAuthStateChange((event, session) => {
    const newUser = session?.user ?? null;
    if (started && newUser?.id === state.user?.id && event !== 'SIGNED_OUT') return;
    started = true;
    state = { user: newUser, couple: null, members: [], notes: [] };
    // Buiten de auth-callback uitvoeren om deadlocks in supabase-js te vermijden
    setTimeout(route, 0);
  });
}
