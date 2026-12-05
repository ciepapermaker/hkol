const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('phy0972.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('phy0972.' + k, JSON.stringify(v)); } catch { say('Your settings were not saved: this browser is blocking storage (for example in Private mode).'); } }
};
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const NAMES = {}, TOPIC = {}, chapterOrder = [], subOrder = [];
const rankIn = (list, x) => { if (!list.includes(x)) list.push(x); return list.indexOf(x); };
QINDEX.units.forEach(u => {
  let chapter = '';
  u.subs.forEach(s => {
    NAMES[s.code] = s.name;
    if (s.main) chapter = s.name;
    const sub = s.main ? '' : s.name;
    TOPIC[s.code] = { chapter, sub, c: rankIn(chapterOrder, chapter), s: sub ? rankIn(subOrder, `${chapter}|${sub}`) + 1 : 0 };
  });
});
const LEVEL = { E: 'Easy', M: 'Medium', H: 'Hard' };
const MINUTES_PER_MARK = { 2: 45 / 40, 4: 75 / 80, 6: 60 / 40 }; // from each paper's length
const PAPERNAME = { 2: 'Paper 2 (Multiple Choice)', 4: 'Paper 4 (Theory)', 6: 'Paper 6 (Alternative to Practical)' };

let fixes = store.get('fixes', {});
const bank = () => QINDEX.questions.map(q => ({ ...q, ...fixes[q.id], fixed: !!fixes[q.id] }));
let paper = [];
const open = new Set(); // questions whose preview is showing

/* ---------- choices ---------- */
const saved = store.get('choice', {});
// the three difficulty numbers are remembered separately for each way of setting them
const mixSets = { pct: [30, 50, 20], marks: [15, 25, 10], questions: [3, 4, 1] };
const MIXWORD = { pct: '%', marks: 'marks', questions: 'questions' };
const sizeBy = () => $('sizeBy').value, mixBy = () => $('mixBy').value;
function showMix() {
  const m = mixBy(), v = mixSets[m];
  ['E', 'M', 'H'].forEach((d, i) => { $('p' + d).value = v[i]; $('l' + d.replace('E', 'E')).textContent = `${LEVEL[d]} ${m === 'pct' ? '%' : m === 'marks' ? '(marks)' : '(questions)'}`; });
  $('sizeBy').closest('label').hidden = $('totalField').hidden = m !== 'pct';
  $('totalLabel').textContent = sizeBy() === 'marks' ? 'Total marks' : 'Number of questions';
  $('total').max = sizeBy() === 'marks' ? 400 : 100;
}
const papers = () => [...document.querySelectorAll('[name=paper]:checked')].map(i => i.value);
const unit = () => 'B';
const inUnit = code => true; // one syllabus table for every paper
const inPaper = q => papers().includes(q.paper[0]);
// order of a finished paper: Paper 2, then 4, then 6; each from easy to hard
const RANK = { E: 0, M: 1, H: 2 };
const inOrder = l => l.sort((a, b) => a.paper[0] - b.paper[0] || RANK[a.d] - RANK[b.d] || a.marks - b.marks);
const checked = box => [...box.querySelectorAll('input[data-v]:checked')].map(i => i.dataset.v);
const chosenSubs = () => checked($('chapters')).filter(inUnit);

function buildChoices() {
  const subs = new Set(saved.subs || []);
  for (const u of QINDEX.units) {
    const table = el('div', {}, el('h3', { textContent: u.name }));
    table.dataset.unit = u.id;
    let set, all;
    for (const s of u.subs) {
      const i = el('input', { type: 'checkbox', checked: subs.has(s.code) });
      i.dataset.v = s.code;
      if (s.main) {
        // main chapter: its own box selects the chapter and everything under it
        set = el('fieldset');
        const group = el('input', { type: 'checkbox', className: 'group' }), here = set;
        group.onchange = () => { here.querySelectorAll('input[data-v]').forEach(x => x.checked = group.checked); refresh(); };
        i.hidden = true;
        set.append(el('label', { className: 'check sub main' }, group, i, el('b', { textContent: s.name }), el('span', { className: 'count' })));
        table.append(set);
      } else set.append(el('label', { className: 'check sub' }, i, s.name, el('span', { className: 'count' })));
    }
    $('chapters').append(table);
  }
  const sessions = [...new Set(QINDEX.questions.map(q => q.s))];
  for (const s of sessions) {
    const i = el('input', { type: 'checkbox', checked: !(saved.off || []).includes(s) });
    i.dataset.v = s;
    $('sessions').append(el('label', { className: 'check' }, i, s));
  }
  if (saved.papers) document.querySelectorAll('[name=paper]').forEach(i => i.checked = saved.papers.includes(i.value));
  if (saved.total !== undefined) $('total').value = saved.total;
  if (saved.sizeBy) $('sizeBy').value = saved.sizeBy;
  if (saved.mixBy) $('mixBy').value = saved.mixBy;
  if (saved.mixSets) Object.assign(mixSets, saved.mixSets);
  showMix();
  $('bankInfo').textContent = `${QINDEX.questions.length} questions · ${sessions.join(', ')}`;
}

function inSessions() {
  const ses = new Set(checked($('sessions')));
  return bank().filter(q => ses.has(q.s) && inPaper(q));
}
function pool() {
  const subs = new Set(chosenSubs());
  return inSessions().filter(q => q.t.some(c => subs.has(c)));
}

function refresh() {
  const base = inSessions();
  document.querySelectorAll('[data-unit]').forEach(t => t.hidden = !inUnit(t.dataset.unit + ':'));
  document.querySelectorAll('#chapters .sub').forEach(row => {
    const code = row.querySelector('input[data-v]').dataset.v;
    const n = base.filter(q => q.t.includes(code)).length;
    row.querySelector('.count').textContent = n;
    if (!row.classList.contains('main')) row.classList.toggle('off', !n);
  });
  document.querySelectorAll('#chapters fieldset').forEach(set => {
    const boxes = [...set.querySelectorAll('input[data-v]')], g = set.querySelector('.group');
    // a chapter with subchapters: the heading itself counts only through its group box
    const subs = boxes.length > 1 ? boxes.slice(1) : boxes;
    const all = subs.every(b => b.checked);
    if (boxes.length > 1) boxes[0].checked = all;
    g.checked = all;
    const codes = boxes.map(b => b.dataset.v);
    set.querySelector('.main .count').textContent = base.filter(q => q.t.some(c => codes.includes(c))).length;
    g.indeterminate = !all && subs.some(b => b.checked);
  });
  const p = pool(), sum = d => marks(p.filter(q => !d || q.d === d)), cnt = d => p.filter(q => !d || q.d === d).length;
  $('avail').textContent = `Available: ${sum()} marks in ${cnt()} questions (Easy ${sum('E')} marks / ${cnt('E')} questions, Medium ${sum('M')} / ${cnt('M')}, Hard ${sum('H')} / ${cnt('H')})`;
  const note = $('sizeNote'), plan = readPlan();
  note.hidden = mixBy() === 'pct' || !plan.total;
  if (!note.hidden) note.textContent = `Paper size: ${plan.total} ${plan.unit} (the three numbers added up).`;
  store.set('choice', {
    subs: checked($('chapters')), papers: papers(),
    off: [...$('sessions').querySelectorAll('input:not(:checked)')].map(i => i.dataset.v),
    total: $('total').value, sizeBy: sizeBy(), mixBy: mixBy(), mixSets
  });
}

/* ---------- selection ---------- */
const marks = l => l.reduce((a, q) => a + q.marks, 0);
const key = q => q.id;

// what a question counts for: its marks, or one question
const weight = (unit, q) => unit === 'questions' ? 1 : q.marks;
const amount = (unit, l) => l.reduce((a, q) => a + weight(unit, q), 0);

// the size of the paper and of each difficulty level, from what was typed
function readPlan() {
  const raw = { E: +$('pE').value, M: +$('pM').value, H: +$('pH').value }, mode = mixBy();
  if (mode !== 'pct') {
    const t = { E: Math.round(raw.E) || 0, M: Math.round(raw.M) || 0, H: Math.round(raw.H) || 0 };
    return { unit: mode, total: t.E + t.M + t.H, target: t, pct: false, raw };
  }
  const total = Math.round(+$('total').value), unit = sizeBy();
  return { unit, total, target: { E: total * raw.E / 100, M: total * raw.M / 100, H: total * raw.H / 100 }, pct: true, raw };
}

// Try many random papers; keep the closest total, then the closest difficulty mix
function select(candidates, total, mix, unit) {
  const w = q => weight(unit, q), slack = unit === 'questions' ? 0 : 2;
  const score = l => Math.abs(amount(unit, l) - total) * 1000 +
    ['E', 'M', 'H'].reduce((a, d) => a + Math.abs(amount(unit, l.filter(q => q.d === d)) - total * mix[d]), 0);
  let best = [], bestScore = Infinity;
  const started = Date.now();
  for (let n = 0; n < 600 && Date.now() - started < 1500; n++) {
    const order = candidates.map(q => [Math.random(), q]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const chosen = [], used = new Set(), have = { E: 0, M: 0, H: 0 };
    let sum = 0;
    const add = q => { chosen.push(q); used.add(key(q)); have[q.d] += w(q); sum += w(q); };
    // q.x is the other part of a question whose answer is printed on one of the two
    const taken = q => used.has(key(q)) || used.has(q.x);
    for (const q of order)
      if (!taken(q) && have[q.d] + w(q) <= total * mix[q.d] + slack && sum + w(q) <= total) add(q);
    for (const q of order) if (!taken(q) && Math.abs(sum + w(q) - total) < Math.abs(sum - total)) add(q);
    // improve by exchanging one question at a time
    let current = score(chosen);
    for (let i = 0; i < chosen.length && current > 0; i++)
      for (const q of order) {
        if (used.has(key(q)) || (used.has(q.x) && q.x !== key(chosen[i]))) continue;
        const trial = chosen.slice(); trial[i] = q;
        const s = score(trial);
        if (s < current) { used.delete(key(chosen[i])); used.add(key(q)); chosen[i] = q; current = s; }
      }
    if (current < bestScore) { bestScore = current; best = chosen.slice(); }
    if (bestScore < 1) break;
  }
  return inOrder(best);
}

function make() {
  const p = pool(), P = readPlan(), word = P.unit === 'questions' ? 'questions' : 'marks', total = P.total;
  if (!papers().length) return say('No paper made: no paper is chosen. Tap Paper 2, Paper 4 or Paper 6 at the top.');
  if (!chosenSubs().length) return say('No paper made: no subchapter is ticked. Tick at least one under Subchapters.');
  if (!checked($('sessions')).length) return say('No paper made: no session is ticked. Tick at least one under Sessions.');
  if (!p.length) return say('No paper made: the ticked subchapters have no questions in the ticked sessions. Tick more of either.');
  if (P.pct) {
    if (!(total > 0)) return say(`No paper made: type the ${P.unit === 'questions' ? 'number of questions' : 'total marks'} you want.`);
    const sum = P.raw.E + P.raw.M + P.raw.H;
    if (Object.values(P.raw).some(v => v < 0) || sum !== 100) return say(`No paper made: Easy, Medium and Hard must add up to 100% (now ${sum}%).`);
  } else {
    if (Object.values(P.raw).some(v => !(v >= 0))) return say(`No paper made: type a number of ${word} (0 or more) for Easy, Medium and Hard.`);
    if (!(total > 0)) return say(`No paper made: type at least one ${P.unit === 'questions' ? 'question' : 'mark'} for one of the levels.`);
  }
  paper = select(p, total, { E: P.target.E / total, M: P.target.M / total, H: P.target.H / total }, P.unit);
  if (!paper.length) return say(`No paper made: the smallest matching question is worth ${Math.min(...p.map(q => q.marks))} marks, more than your total of ${total}.`);
  open.clear();
  const notes = [], got = amount(P.unit, paper);
  if (amount(P.unit, p) < total) notes.push(`Only ${amount(P.unit, p)} ${word} are available from what you ticked, so the paper has ${got} instead of ${total}.`);
  else if (got !== total) notes.push(`Closest total found: ${got} ${word} instead of ${total}, because only whole questions are used.`);
  for (const d of ['E', 'M', 'H']) {
    const have = amount(P.unit, p.filter(q => q.d === d)), want = Math.round(P.target[d]);
    if (have < want - (P.unit === 'questions' ? 0 : 2)) notes.push(`${LEVEL[d]}: you asked for ${P.unit === 'questions' ? '' : 'about '}${want} ${word} but only ${have} exist.`);
    else if (!P.pct && amount(P.unit, paper.filter(q => q.d === d)) !== want) notes.push(`${LEVEL[d]}: the paper has ${amount(P.unit, paper.filter(q => q.d === d))} ${word} instead of ${want}, because only whole questions are used.`);
  }
  say(notes.join(' '));
  show();
  $('result').scrollIntoView({ behavior: 'smooth' });
}
// messages sit in a bar fixed to the bottom of the screen, above everything else
let toastTimer;
function say(text, info) {
  clearTimeout(toastTimer);
  $('msg').textContent = text;
  $('toast').hidden = !text;
  $('toast').classList.toggle('info', !!info);
  document.body.classList.toggle('toasting', !!text);
  if (text && info) toastTimer = setTimeout(() => say(''), 3500);
}

/* ---------- question data ---------- */
const loading = {};
function load(file) {
  return loading[file] ||= new Promise((ok, fail) => {
    if (window.QDATA?.[file]) return ok(QDATA[file]);
    const s = el('script', { src: `data/qdata_${file}.js` });
    s.onload = () => ok(QDATA[file]);
    s.onerror = () => { delete loading[file]; s.remove(); fail(new Error(`Could not load data/qdata_${file}.js`)); };
    document.head.append(s);
  });
}

/* ---------- topics ---------- */
// the subchapters of a question that the teacher asked for
function codesOf(q) {
  const inside = q.t.filter(inUnit), picked = inside.filter(c => chosenSubs().includes(c));
  return picked.length ? picked : inside.length ? inside : q.t;
}
const topicOf = q => TOPIC[codesOf(q)[0]];
// separator pages: by topic (chapter or subchapter), by difficulty, or both, nested in the chosen order
const grouped = () => !!(settings.sep || settings.sepD);
function topicGroup(q) {
  const t = topicOf(q);
  if (settings.sep === 'sub' && t.sub) return { key: `${t.chapter}|${t.sub}`, title: t.sub, over: t.chapter };
  if (settings.sep) return { key: t.chapter, title: t.chapter, over: '' };
  return null;
}
function groupOf(q) {
  const t = topicGroup(q), d = settings.sepD ? { key: q.d, title: `${LEVEL[q.d]} questions` } : null;
  if (!d) return t;
  if (!t) return { key: d.key, title: d.title, over: '' };
  return settings.sepOrder === 'diff'
    ? { key: `${d.key}|${t.key}`, title: t.title, over: d.title }
    : { key: `${t.key}|${d.key}`, title: d.title, over: t.title };
}
const groupRank = q => {
  const t = topicOf(q), tr = settings.sep ? t.c * 1000 + (settings.sep === 'sub' ? t.s : 0) : 0, dr = settings.sepD ? RANK[q.d] : 0;
  return settings.sepOrder === 'diff' ? dr * 1e6 + tr : tr * 10 + dr;
};
// chapters in the paper, in table order, for the front page
function topicsIn(list) {
  const found = new Map();
  for (const q of list) for (const t of codesOf(q).map(c => TOPIC[c])) {
    if (!found.has(t.chapter)) found.set(t.chapter, { c: t.c, subs: new Map() });
    if (t.sub) found.get(t.chapter).subs.set(t.sub, t.s);
  }
  return [...found].sort((a, b) => a[1].c - b[1].c)
    .map(([name, v]) => ({ name, subs: [...v.subs].sort((a, b) => a[1] - b[1]).map(x => x[0]) }));
}

/* ---------- review ---------- */
const time = list => { const t = Math.round(list.reduce((a, q) => a + q.marks * MINUTES_PER_MARK[q.paper[0]], 0)), h = Math.floor(t / 60); return (h ? `${h} h ` : '') + `${t % 60} min`; };

function show() {
  // with separator pages, questions of one topic stay together
  if (grouped()) paper.sort((a, b) => groupRank(a) - groupRank(b));
  $('result').hidden = !paper.length;
  $('ready').replaceChildren();
  const total = marks(paper);
  const mix = ['E', 'M', 'H'].map(d => { const m = marks(paper.filter(q => q.d === d)); return `${LEVEL[d]} ${m} (${total ? Math.round(m / total * 100) : 0}%)`; });
  $('summary').textContent = `${paper.length} questions · ${total} marks · suggested time ${time(paper)} · ${mix.join(', ')}`;
  $('list').replaceChildren(...paper.flatMap((q, i) => {
    const item = card(q, i);
    if (!grouped() || (i && groupOf(paper[i - 1]).key === groupOf(q).key)) return [item];
    const g = groupOf(q);
    return [el('li', { className: 'divider', textContent: g.over ? `${g.over}: ${g.title}` : g.title }), item];
  }));
}

const source = q => `${q.s} Paper ${q.paper} Q${q.n}${q.parts ? ' (' + [...q.parts].join(', ') + ')' : ''}`;
const topicName = q => {
  const names = q.t.map(c => NAMES[c]);
  return unit() === 'B' ? names.join(' / ') : names.filter((_, i) => inUnit(q.t[i])).join(' / ') || names.join(' / ');
};

async function preview(q, i, box) {
  try {
    const d = (await load(q.f)).q[q.k];
    box.replaceChildren(...d.p.map(p => el('img', { src: 'data:image/png;base64,' + p.d, width: p.w, height: p.h, alt: 'Question' })), editor(q, i));
  } catch (e) { say(e.message); }
}

function card(q, i) {
  const li = el('li');
  li.append(el('strong', { textContent: `${i + 1}. ${topicName(q)}` }),
    el('small', { textContent: `${q.marks} mark${q.marks > 1 ? 's' : ''} · ${LEVEL[q.d]} · ${source(q)}` }));
  const box = el('div');
  const btn = (text, fn, disabled) => el('button', { type: 'button', className: 'small', textContent: text, onclick: fn, disabled: !!disabled });
  const move = by => { [paper[i], paper[i + by]] = [paper[i + by], paper[i]]; show(); };
  const stuck = j => !paper[j] || (grouped() && groupOf(paper[j]).key !== groupOf(q).key);
  const view = btn(open.has(q.id) ? 'Hide' : 'View', () => {
    if (open.delete(q.id)) { box.replaceChildren(); view.textContent = 'View'; }
    else { open.add(q.id); view.textContent = 'Hide'; preview(q, i, box); }
  });
  li.append(el('div', { className: 'row' }, view,
    btn('Swap', () => swap(i)),
    btn('Pick…', () => { const h = box.parentNode.querySelector('.pick'); if (h) h.remove(); else li.insertBefore(pickPanel(i), box); }),
    btn('↑', () => move(-1), stuck(i - 1)),
    btn('↓', () => move(1), stuck(i + 1)),
    btn('Remove', () => { paper.splice(i, 1); show(); })), box);
  if (open.has(q.id)) preview(q, i, box);
  return li;
}

async function swap(i) {
  const old = paper[i], used = new Set(paper.map(key)), matching = pool();
  const free = matching.filter(q => !used.has(key(q)) && (!used.has(q.x) || q.x === old.id));
  if (!free.length) {
    const why = !chosenSubs().length ? 'no subchapter is ticked now'
      : !checked($('sessions')).length ? 'no session is ticked now'
      : !matching.length ? 'the ticked subchapters have no questions in the ticked sessions'
      : matching.every(q => used.has(key(q))) ? `all ${matching.length} matching question${matching.length > 1 ? 's are' : ' is'} already in this paper`
      : 'the questions left are other parts of ones already in this paper, which would give away an answer';
    return say(`Question ${i + 1} was not swapped. There is no other question to swap in: ${why}. Tick more subchapters or sessions.`);
  }
  // prefer same topic when pages are grouped, then same difficulty, closest marks
  const cost = q => (q.d !== old.d) * 100 + Math.abs(q.marks - old.marks) * 10 +
    !q.t.some(c => old.t.includes(c)) * (settings.sep ? 500 : 1) + (q.d !== old.d) * (settings.sepD ? 500 : 0) + Math.random() * 12;
  const next = free.map(q => [cost(q), q]).sort((a, b) => a[0] - b[0])[0][1];
  await place(i, next, old);
}

// put a question at position i; keeps the preview open and the page where it was
async function place(i, next, old = paper[i]) {
  if (open.has(old.id)) {
    try { await load(next.f); } catch (e) { return say(`Question ${i + 1} was not swapped. ${e.message}`); }
    open.delete(old.id); open.add(next.id);
  }
  const at = paper.indexOf(old);
  if (at < 0) return;
  const row = n => $('list').querySelectorAll('li:not(.divider)')[n];
  const before = row(at).getBoundingClientRect().top;
  paper[at] = next;
  inOrder(paper);
  show();
  const changes = [];
  if (next.d !== old.d) changes.push(`no other ${LEVEL[old.d]} question was free, so one rated ${LEVEL[next.d]} was used`);
  if (next.marks !== old.marks) changes.push(`the question is now ${next.marks} marks instead of ${old.marks}`);
  say(changes.length ? `Swapped: ${changes.join('; ')}.` : '', true);
  requestAnimationFrame(() => { const now = row(paper.indexOf(next)); if (now) scrollBy(0, now.getBoundingClientRect().top - before); });
}

/* ---------- choose a question by year, session, paper, variant ---------- */
function pickPanel(i) {
  const all = bank(), memory = store.get('pick', {});
  const field = (label, sel) => el('label', { className: 'field' }, label, sel);
  const year = el('select'), session = el('select'), num = el('select'), variant = el('select'), which = el('select');
  const uniq = l => [...new Set(l)];
  const fill = (sel, values, texts, want) => {
    sel.replaceChildren(...values.map((v, n) => new Option(texts ? texts[n] : v, v)));
    if (values.includes(want)) sel.value = want;
  };
  const inYear = () => all.filter(q => String(q.y) === year.value);
  const inSession = () => inYear().filter(q => q.s === session.value);
  const inPaperNo = () => inSession().filter(q => q.paper[0] === num.value);
  const inVariant = () => inPaperNo().filter(q => q.paper.slice(1) === variant.value);
  const refill = from => {
    if (from <= 0) fill(session, uniq(inYear().map(q => q.s)), null, memory.s);
    if (from <= 1) fill(num, uniq(inSession().map(q => q.paper[0])).sort(), uniq(inSession().map(q => q.paper[0])).sort().map(n => PAPERNAME[n] || `Paper ${n}`), memory.n);
    if (from <= 2) fill(variant, uniq(inPaperNo().map(q => q.paper.slice(1))).sort(), uniq(inPaperNo().map(q => q.paper.slice(1))).sort().map(v => `Variant ${v}`), memory.v);
    const qs = inVariant().sort((a, b) => a.n - b.n || a.k.localeCompare(b.k));
    fill(which, qs.map(q => q.id), qs.map(q => `Q${q.n}${q.parts ? ' (' + [...q.parts].join(', ') + ')' : ''} · ${q.marks} mark${q.marks > 1 ? 's' : ''} · ${LEVEL[q.d]} · ${q.t.map(c => NAMES[c]).join(' / ')}`), memory.id);
  };
  const years = uniq(all.map(q => q.y)).sort((a, b) => b - a);
  fill(year, years.map(String), null, String(memory.y));
  refill(0);
  year.onchange = () => { Object.assign(memory, { y: year.value }); refill(0); remember(); };
  session.onchange = () => { refill(1); remember(); };
  num.onchange = () => { refill(2); remember(); };
  variant.onchange = () => { refill(3); remember(); };
  which.onchange = remember;
  function remember() { store.set('pick', { y: year.value, s: session.value, n: num.value, v: variant.value, id: which.value }); Object.assign(memory, store.get('pick', {})); }
  const go = el('button', { type: 'button', className: 'small wide primary', textContent: 'Use this question', onclick: () => {
    const next = all.find(q => q.id === which.value), old = paper[i], at = paper.map(key);
    if (!next) return say('Nothing chosen: pick a question first.');
    remember();
    if (next.id === old.id) return say('That question is already here.', true);
    const dup = at.indexOf(next.id);
    if (dup >= 0) return say(`Question ${i + 1} was not changed. ${source(next)} is already question ${dup + 1} of this paper.`);
    const pair = paper.findIndex(q => q.id === next.x);
    if (pair >= 0 && pair !== i) return say(`Question ${i + 1} was not changed. ${source(next)} is the other part of question ${pair + 1}, so it would give away an answer.`);
    place(i, next, old);
  } });
  return el('div', { className: 'pick' }, field('Year', year), field('Session', session), field('Paper', num), field('Variant', variant), el('label', { className: 'field wide' }, 'Question', which), go);
}

function editor(q, i) {
  const ch = el('select'), d = el('select');
  for (const [code, name] of Object.entries(NAMES)) ch.add(new Option(name, code));
  if (q.t.length > 1) ch.add(new Option(q.t.map(c => NAMES[c]).join(' / '), q.t.join(',')), 0);
  ch.value = q.t.join(',');
  for (const [v, name] of Object.entries(LEVEL)) d.add(new Option(name, v));
  d.value = q.d;
  ch.onchange = d.onchange = () => {
    fixes[q.id] = { t: ch.value.split(','), d: d.value };
    store.set('fixes', fixes);
    paper[i] = bank().find(x => x.id === q.id);
    showFixes(); refresh(); show();
  };
  return el('div', { className: 'edit' }, el('label', { className: 'field' }, 'Subchapter', ch), el('label', { className: 'field' }, 'Difficulty', d));
}
const showFixes = () => {
  const list = Object.entries(fixes);
  $('fixes').value = list.map(([id, v]) => `${id}: ${v.t.join(',')} ${v.d}`).join('\n');
  $('fixCount').textContent = list.length ? ` (${list.length})` : '';
  $('copyFix').disabled = $('clearFix').disabled = !list.length;
};

/* ---------- settings ---------- */
const COLOURS = { colour: '#14224a', edge: '#14224a', line: '#6e0b1e' }; // navy and maroon
const settings = {
  cover: true, title: 'Physics Practice Paper', school: '',
  instructions: 'Answer all questions.\nWrite your answer to each question in the space provided.\nFor multiple-choice questions, circle the letter of the correct answer.\nYou may use a calculator.\nYou should show all your working and use appropriate units.\nTake the weight of 1.0 kg to be 9.8 N (acceleration of free fall = 9.8 m/s\u00b2).',
  nameLines: true, showTime: true, headR: 'Cambridge IGCSE Physics 0972', foot: '',
  pageNo: true, numbering: '1', size: '9', gap: '8', source: false,
  coverTopics: '', sep: '', sepD: false, sepOrder: 'topic', watermark: false, bw: false, wmText: '', teacher: BRAND.name, wmStrength: '0.1', ...COLOURS, ...store.get('settings', {})
};
// one-time update of settings saved by earlier versions: empty name -> built-in name; old watermark text cleared
if (store.get('brandV', 0) < 1) {
  if (!settings.teacher.trim() || settings.teacher.trim() === 'Makone Karam') settings.teacher = BRAND.name;
  if (settings.wmText.trim() === 'Makone Karam') settings.wmText = '';
  store.set('settings', settings); store.set('brandV', 1);
}
// version 3: grey colours from a short-lived version -> the navy defaults (colours the teacher chose stay)
if (store.get('brandV', 0) < 3) {
  const GREY = { colour: '#333333', edge: '#333333', line: '#777777' };
  for (const k in GREY) if ((settings[k] || '').toLowerCase() === GREY[k]) settings[k] = COLOURS[k];
  store.set('settings', settings); store.set('brandV', 3);
}
// the teacher's logo: from Page design (saved on this device), else the one built into brand.js, else none
let logoImage = null;
let brandReady = Promise.resolve();
function setLogo(src) {
  logoImage = null;
  brandReady = !src ? Promise.resolve() : new Promise(done => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 600 / Math.max(img.width, img.height));
      const c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // transparent parts print white
      g.drawImage(img, 0, 0, c.width, c.height);
      logoImage = c; done();
    };
    img.onerror = () => { say('The logo could not be read. Choose a JPG or PNG picture.'); done(); };
    img.src = src;
  });
  return brandReady;
}
// the logo is the one built into brand.js (no logo controls in Page design)
const logoSrc = () => BRAND.logo;
function showBrand() {
  const src = logoSrc();
  $('brandLogo').hidden = !src; if (src) $('brandLogo').src = src;
  $('brandName').textContent = settings.teacher.trim() || 'Paper Builder';
}
function paint() {
  document.documentElement.style.setProperty('--c', settings.colour);
  document.documentElement.style.setProperty('--l', settings.line);
  document.documentElement.style.setProperty('--e', settings.edge);
}
function saveSettings() {
  store.set('settings', settings);
  paint();
  $('ready').replaceChildren();
}
const sepOrderShown = () => { $('sepOrderBox').hidden = !(settings.sep && settings.sepD); };
function buildSettings() {
  setTimeout(sepOrderShown);
  document.querySelectorAll('[data-s]').forEach(i => {
    const k = i.dataset.s, check = i.type === 'checkbox';
    i[check ? 'checked' : 'value'] = settings[k];
    i.addEventListener('input', () => {
      settings[k] = check ? i.checked : i.value;
      if (k === 'wmText' && i.value.trim()) settings.watermark = document.querySelector('[data-s=watermark]').checked = true;
      saveSettings();
      if (k === 'sep' || k === 'sepD' || k === 'sepOrder') { show(); sepOrderShown(); }
      if (k === 'teacher') showBrand();
    });
  });
  $('logoColours').onclick = () => {
    Object.assign(settings, COLOURS);
    for (const k in COLOURS) document.querySelector(`[data-s=${k}]`).value = COLOURS[k];
    saveSettings();
  };
  setLogo(logoSrc()); showBrand();
  paint();
}

/* ---------- export ---------- */
async function exportPdf(kind, button) {
  if (!paper.length) return say('No PDF made: there are no questions in the paper. Tap "Make paper" first.');
  button.disabled = true; say('Preparing PDF...', true);
  try {
    const chosen = paper.slice(), items = [], heads = {};
    for (const q of chosen) {
      const data = await load(q.f);
      items.push({ q, data: data.q[q.k], source: source(q), group: groupOf(q), num: items.length + 1 }); heads[q.f] = data.head;
    }
    await brandReady;
    const total = marks(chosen);
    const kinds = [...new Set(chosen.map(q => q.paper[0]))].sort();
    const info = { marks: total, time: time(chosen), topics: topicsIn(chosen), subtitle: 'Cambridge IGCSE (9\u20131) Physics 0972 \u2013 ' + (kinds.length === 1 ? PAPERNAME[kinds[0]] : 'Papers ' + kinds.join(', ').replace(/, (?=[^,]*$)/, ' and ')) };
    const s = { ...settings, logoImage, teacher: settings.teacher.trim() };
    if (s.bw) Object.assign(s, { colour: '#000000', edge: '#555555', line: '#999999' }); // the logo itself is not touched
    const blob = kind === 'qp' ? PDF.questionPaper(items, s, info) : PDF.markScheme(items, heads, s, info);
    const name = `${(settings.title || 'Paper').replace(/[\\/:*?"<>|]+/g, '-')} - ${kind === 'qp' ? 'Questions' : 'Mark Scheme'}.pdf`;
    offer(kind, blob, name); say('PDF ready: use the buttons under "Your paper".', true);
  } catch (e) { say('The PDF was not made. ' + e.message); }
  button.disabled = false;
}
// iPhone only opens the share sheet from a fresh tap, so show buttons once the file is ready
const urls = {};
function offer(kind, blob, name) {
  $('ready').querySelectorAll(`[data-k=${kind}]`).forEach(e => e.remove());
  if (urls[kind]) URL.revokeObjectURL(urls[kind]);
  urls[kind] = URL.createObjectURL(blob);
  const a = el('a', { href: urls[kind], download: name, textContent: `Download: ${name}` });
  a.dataset.k = kind; $('ready').append(a);
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    const b = el('button', { type: 'button', className: 'primary', textContent: `Share or save: ${name}`,
      onclick: () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') say('Sharing did not work in this browser. Use the Download button instead.'); }) });
    b.dataset.k = kind; $('ready').append(b);
  }
}

buildChoices(); buildSettings(); showFixes(); refresh();
for (const id of ['unit', 'chapters', 'sessions', 'total', 'pE', 'pM', 'pH'])
  $(id).addEventListener('change', e => {
    if (['pE', 'pM', 'pH'].includes(id)) mixSets[mixBy()] = ['pE', 'pM', 'pH'].map(k => +$(k).value || 0);
    if (!e.target.classList.contains('group')) refresh();
  });
for (const id of ['sizeBy', 'mixBy']) $(id).addEventListener('change', () => { showMix(); refresh(); });
$('all').onclick = () => { $('chapters').querySelectorAll('input').forEach(i => i.checked = true); refresh(); };
$('none').onclick = () => { $('chapters').querySelectorAll('input').forEach(i => i.checked = false); refresh(); };
$('make').onclick = make;
$('toastClose').onclick = () => say('');
document.querySelectorAll('[data-pdf]').forEach(b => b.onclick = () => exportPdf(b.dataset.pdf, b));
$('copyFix').onclick = () => navigator.clipboard?.writeText($('fixes').value).then(() => say('Copied.', true), () => { $('fixes').select(); say('Copying was blocked. The text is selected: copy it by hand.'); });
$('clearFix').onclick = () => { if (!confirm('Reset all your corrections?')) return; fixes = {}; store.set('fixes', fixes); paper = []; showFixes(); refresh(); show(); };
