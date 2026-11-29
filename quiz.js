// "This or That" game: swipe left/right for 10 questions per theme,
// then see how many answers match your partner's.
import { THEMES } from './questions.js';

const SWIPE_THRESHOLD = 90;

export function createQuiz({ supabase, getState, toast, root }) {
  let answers = [];          // rows from quiz_answers for this couple (both partners)
  let view = { mode: 'list' };
  let busy = false;

  const me = () => getState().user.id;
  const partner = () => getState().members.find(m => m.user_id !== me());
  const themeById = id => THEMES.find(t => t.id === id);

  function answersOf(themeId, userId) {
    const map = new Map();
    answers.filter(a => a.theme === themeId && a.user_id === userId).forEach(a => map.set(a.question, a.answer));
    return map;
  }

  function status(theme) {
    const mine = answersOf(theme.id, me());
    const p = partner();
    const theirs = p ? answersOf(theme.id, p.user_id) : new Map();
    const total = theme.questions.length;
    const iDone = mine.size >= total;
    const theyDone = theirs.size >= total;
    let matches = 0;
    if (iDone && theyDone) theme.questions.forEach((_, i) => { if (mine.get(i) === theirs.get(i)) matches++; });
    return { mine, theirs, total, iDone, theyDone, matches };
  }

  async function load() {
    const { data, error } = await supabase.from('quiz_answers').select('*')
      .eq('couple_id', getState().couple.id);
    if (error) { toast(error.message); return; }
    answers = data ?? [];
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- Theme list ----------

  function renderList() {
    view = { mode: 'list' };
    const wrap = el('div', 'quiz-list');
    const intro = el('div', 'card quiz-intro');
    intro.append(
      el('h2', null, '🎴 This or That'),
      el('p', 'sub', 'Pick a theme and swipe left or right for each question. When you both finish, see how many of the 10 answers match!'),
    );
    wrap.append(intro);

    const grid = el('div', 'theme-grid');
    const pName = partner()?.display_name ?? 'your partner';
    for (const theme of THEMES) {
      const s = status(theme);
      const card = el('button', 'theme-card');
      card.type = 'button';
      card.style.setProperty('--theme', theme.color);
      card.append(el('span', 'theme-emoji', theme.emoji), el('span', 'theme-title', theme.title));

      let badge;
      if (s.iDone && s.theyDone) badge = el('span', 'badge done', `💞 ${s.matches}/${s.total} match`);
      else if (s.iDone) badge = el('span', 'badge wait', `⏳ Waiting for ${pName}`);
      else if (s.mine.size > 0) badge = el('span', 'badge', `▶️ ${s.mine.size}/${s.total} answered`);
      else if (s.theyDone) badge = el('span', 'badge new', `✨ ${pName} is done, your turn!`);
      else badge = el('span', 'badge', `${s.total} questions`);
      card.append(badge);

      card.onclick = () => {
        if (s.iDone) renderResult(theme);
        else renderPlay(theme);
      };
      grid.append(card);
    }
    wrap.append(grid);
    root.replaceChildren(wrap);
  }

  // ---------- Playing (swipe) ----------

  function renderPlay(theme) {
    const mine = answersOf(theme.id, me());
    const idx = theme.questions.findIndex((_, i) => !mine.has(i));
    if (idx === -1) return renderResult(theme);
    view = { mode: 'play', theme: theme.id, idx };

    const q = theme.questions[idx];
    const total = theme.questions.length;
    const wrap = el('div', 'play');
    wrap.style.setProperty('--theme', theme.color);

    const top = el('div', 'play-top');
    const back = el('button', 'link', '← Themes');
    back.type = 'button';
    back.onclick = renderList;
    top.append(back, el('span', 'play-count', `${theme.emoji} ${idx + 1} / ${total}`));

    const bar = el('div', 'progress');
    const fill = el('span');
    fill.style.width = `${(idx / total) * 100}%`;
    bar.append(fill);

    const stack = el('div', 'stack');
    // A "next" card peeking behind for depth
    if (idx + 1 < total) stack.append(el('div', 'qcard behind'));

    const card = el('div', 'qcard');
    card.tabIndex = 0;
    card.setAttribute('aria-label', `${q.q} Left: ${q.l}. Right: ${q.r}.`);
    const stampL = el('span', 'stamp left', q.l);
    const stampR = el('span', 'stamp right', q.r);
    const opts = el('div', 'options');
    opts.append(el('span', 'opt left', `← ${q.l}`), el('span', 'opt right', `${q.r} →`));
    card.append(stampL, stampR, el('p', 'qtext', q.q), opts, el('p', 'hint', 'swipe or use the buttons'));
    stack.append(card);

    const btns = el('div', 'swipe-btns');
    const bl = el('button', 'btn swipe-l', `⬅ ${q.l}`);
    const br = el('button', 'btn swipe-r', `${q.r} ➡`);
    bl.type = br.type = 'button';
    btns.append(bl, br);

    wrap.append(top, bar, stack, btns);
    root.replaceChildren(wrap);

    // --- Swipe handling ---
    let startX = 0, dx = 0, dragging = false;

    const setDrag = (x) => {
      card.style.transform = `translateX(${x}px) rotate(${x / 14}deg)`;
      const p = Math.min(Math.abs(x) / SWIPE_THRESHOLD, 1);
      stampL.style.opacity = x < 0 ? p : 0;
      stampR.style.opacity = x > 0 ? p : 0;
    };

    card.addEventListener('pointerdown', (e) => {
      if (busy) return;
      dragging = true; startX = e.clientX; dx = 0;
      card.setPointerCapture(e.pointerId);
      card.classList.add('dragging');
    });
    card.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX;
      setDrag(dx);
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      card.classList.remove('dragging');
      if (Math.abs(dx) > SWIPE_THRESHOLD) choose(dx < 0 ? 0 : 1);
      else setDrag(0);
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);

    bl.onclick = () => choose(0);
    br.onclick = () => choose(1);
    card.onkeydown = (e) => {
      if (e.key === 'ArrowLeft') choose(0);
      if (e.key === 'ArrowRight') choose(1);
    };
    card.focus({ preventScroll: true });

    async function choose(answer) {
      if (busy) return;
      busy = true;
      bl.disabled = br.disabled = true;
      setDrag(answer === 0 ? -60 : 60);
      card.classList.add(answer === 0 ? 'fly-left' : 'fly-right');

      const row = {
        couple_id: getState().couple.id,
        user_id: me(),
        theme: theme.id,
        question: idx,
        answer,
      };
      const [{ error }] = await Promise.all([
        supabase.from('quiz_answers').upsert(row, { onConflict: 'couple_id,user_id,theme,question' }),
        new Promise(r => setTimeout(r, 320)),
      ]);
      busy = false;
      if (error) {
        toast(error.message);
        card.classList.remove('fly-left', 'fly-right');
        setDrag(0);
        bl.disabled = br.disabled = false;
        return;
      }
      answers = answers.filter(a => !(a.theme === theme.id && a.user_id === me() && a.question === idx));
      answers.push({ ...row, created_at: new Date().toISOString() });
      renderPlay(theme);
    }
  }

  // ---------- Result ----------

  function renderResult(theme) {
    view = { mode: 'result', theme: theme.id };
    const s = status(theme);
    const p = partner();
    const wrap = el('div', 'result');
    wrap.style.setProperty('--theme', theme.color);

    const back = el('button', 'link', '← Themes');
    back.type = 'button';
    back.onclick = renderList;

    const head = el('div', 'card result-head');
    head.append(el('div', 'theme-emoji big', theme.emoji), el('h2', null, theme.title));

    if (!s.theyDone) {
      head.append(
        el('p', 'result-wait', '⏳'),
        el('p', 'sub', p
          ? `You're done! Waiting for ${p.display_name} to finish (${s.theirs.size}/${s.total}). You'll see your score here as soon as they're done.`
          : 'You\'re done! Invite your partner so they can play too.'),
      );
      wrap.append(back, head, redoButton(theme));
      root.replaceChildren(wrap);
      return;
    }

    const score = el('div', 'score');
    const num = el('span', 'score-num', '0');
    score.append(num, el('span', 'score-of', `/ ${s.total}`));
    head.append(score, el('p', 'score-msg', message(s.matches, s.total)));

    const list = el('ul', 'answers');
    theme.questions.forEach((q, i) => {
      const a = s.mine.get(i), b = s.theirs.get(i);
      const same = a === b;
      const li = el('li', same ? 'same' : 'diff');
      const pick = v => (v === 0 ? q.l : q.r);
      li.append(
        el('span', 'mark', same ? '💞' : '↔️'),
        el('span', 'aq', q.q),
        el('span', 'ans', `You: ${pick(a)}`),
        el('span', 'ans', `${p.display_name}: ${pick(b)}`),
      );
      list.append(li);
    });
    const listCard = el('div', 'card');
    listCard.append(el('h2', null, 'Your answers'), list);

    wrap.append(back, head, listCard, redoButton(theme));
    root.replaceChildren(wrap);

    // Count-up animation
    const start = performance.now();
    const dur = 900;
    const tick = (t) => {
      const k = Math.min((t - start) / dur, 1);
      num.textContent = Math.round(s.matches * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(tick);
      else if (s.matches >= 7) confetti(head);
    };
    requestAnimationFrame(tick);
  }

  function message(m, total) {
    if (m === total) return 'Soulmates! You think exactly alike 💘';
    if (m >= 7) return 'What a match! 💞';
    if (m >= 4) return 'A nice mix, opposites attract 😄';
    return 'So much to discover about each other! 🔍';
  }

  function redoButton(theme) {
    const b = el('button', 'btn small redo', '🔄 Play this theme again');
    b.type = 'button';
    b.onclick = async () => {
      if (!confirm('Clear your answers for this theme and play again?')) return;
      const { error } = await supabase.from('quiz_answers').delete()
        .eq('couple_id', getState().couple.id).eq('user_id', me()).eq('theme', theme.id);
      if (error) return toast(error.message);
      answers = answers.filter(a => !(a.theme === theme.id && a.user_id === me()));
      renderPlay(theme);
    };
    const wrap = el('div', 'redo-wrap');
    wrap.append(b);
    return wrap;
  }

  function confetti(anchor) {
    const r = anchor.getBoundingClientRect();
    for (let i = 0; i < 18; i++) {
      const h = el('span', 'float-heart', ['💖', '💞', '✨', '💗'][i % 4]);
      h.style.left = `${r.left + Math.random() * r.width}px`;
      h.style.top = `${r.top + r.height / 2}px`;
      h.style.animationDelay = `${i * 50}ms`;
      document.body.append(h);
      setTimeout(() => h.remove(), 2200);
    }
  }

  // ---------- Public API ----------

  return {
    async open() {
      await load();
      renderList();
    },
    // Called when the partner answers (realtime) or the tab becomes visible again
    async refresh() {
      await load();
      if (view.mode === 'list') renderList();
      else if (view.mode === 'result') renderResult(themeById(view.theme));
    },
    onPartnerAnswer(row) {
      answers = answers.filter(a => !(a.theme === row.theme && a.user_id === row.user_id && a.question === row.question));
      answers.push(row);
      const theme = themeById(row.theme);
      if (!theme) return;
      if (row.question === theme.questions.length - 1 || answersOf(theme.id, row.user_id).size === theme.questions.length) {
        const s = status(theme);
        if (s.theyDone) toast(s.iDone
          ? `${partner()?.display_name ?? 'Your partner'} finished "${theme.title}". See your score! 💞`
          : `${partner()?.display_name ?? 'Your partner'} finished "${theme.title}". Your turn! 🎴`);
      }
      if (view.mode === 'list') renderList();
      else if (view.mode === 'result' && view.theme === row.theme) renderResult(theme);
    },
    onPartnerDelete() {
      this.refresh();
    },
  };
}
