import * as api from './api.js';
import { db, dayShifts, dayAbsences, dayNotes, whereIs, substituteFor, countShifts } from './api.js';
import { h, toast, store, MONTHS, DOW_SHORT, SLOTS, ABSENCE_TYPES, INTERNSHIP_DEPTS, iso, isoOf, parseIso, daysInMonth,
  todayIso, isWeekend, addDays, longDate, shortDate } from './util.js';

const now = new Date();
const state = {
  me: Number(store.get('me')) || null,
  year: now.getFullYear(), month: now.getMonth() + 1,
  onlyMine: false, yearDoctor: 'all', admin: false, summaryYear: now.getFullYear(), summaryDoctor: null, pending: 0, reqMode: 'status',
};
const $view = document.getElementById('view');
const $sheet = document.getElementById('sheet');
const SLOT_LABEL = { morning: 'Rano', afternoon: 'Popołudnie' };

/* ---------- drobne klocki ---------- */
const tag = (doc, extra) => h('span', { class: 'tag', style: { background: doc.color_bg, color: doc.color_fg }, ...extra }, doc.initials);
const activeDoctors = () => db.doctors.filter(d => d.active);
/** Jak replaceChildren, ale pomija puste wartości (null/false), które inaczej stałyby się tekstem "null". */
const mount = (...nodes) => $view.replaceChildren(...nodes.flat(Infinity).filter(n => n != null && n !== false));
const loading = () => h('div', { class: 'loading' }, 'Ładowanie…');

function sheet(title, ...body) {
  $sheet.replaceChildren(h('div', { class: 'sheet' },
    h('div', { class: 'sheet-head' }, h('h3', null, title),
      h('button', { class: 'btn small', type: 'button', onclick: () => $sheet.close() }, 'Zamknij')),
    h('div', { class: 'sheet-body' }, ...body)));
  if (!$sheet.open) $sheet.showModal();
}
$sheet.addEventListener('click', e => { if (e.target === $sheet) $sheet.close(); });

/** Własne okno potwierdzenia (zamiast systemowego confirm). Zwraca Promise<boolean>. */
const $confirm = document.getElementById('confirm');
function confirmBox(message, { title = 'Potwierdź', ok = 'Potwierdź', cancel = 'Anuluj', danger = false } = {}) {
  const lines = String(message).split('\n\n');
  return new Promise(resolve => {
    const done = v => { $confirm.onclose = null; $confirm.close(); resolve(v); };
    $confirm.replaceChildren(h('div', { class: 'confirm' },
      h('h3', null, title),
      h('div', { class: 'confirm-body' }, lines.map(l => h('p', null, l))),
      h('div', { class: 'confirm-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => done(false) }, cancel),
        h('button', { class: 'btn primary' + (danger ? ' danger-fill' : ''), type: 'button', onclick: () => done(true) }, ok))));
    $confirm.onclose = () => resolve(false);
    $confirm.onclick = e => { if (e.target === $confirm) done(false); };
    $confirm.showModal();
    $confirm.querySelector('.btn.primary').focus();
  });
}

async function guard(fn) {
  try { return await fn(); } catch (e) { console.error(e); toast(e.message || 'Coś poszło nie tak', true); }
}

/* ---------- kto jest kim ---------- */
function refreshMeButton() {
  const btn = document.getElementById('meBtn'), me = db.byId.get(state.me);
  btn.textContent = me ? me.initials : 'Wybierz lekarza';
  btn.classList.toggle('set', !!me);
}
function openMePicker() {
  sheet('Kim jesteś?',
    h('p', { class: 'muted' }, 'Wybór zostanie zapamiętany w tej przeglądarce. Dzięki niemu Twoje zmiany są podświetlone i widzisz swój grafik.'),
    h('div', { class: 'pick' }, activeDoctors().map(d => h('button', { type: 'button', onclick: () => { state.me = d.id; store.set('me', d.id); refreshMeButton(); $sheet.close(); render(); } },
      tag(d), h('span', { class: 'st' }, d.name)))),
    state.me && h('button', { class: 'btn', type: 'button', onclick: () => { state.me = null; store.set('me', ''); refreshMeButton(); $sheet.close(); render(); } }, 'Wyczyść wybór'));
}

/* ---------- kopiowanie i przenoszenie dni (admin) ---------- */
const hasShifts = date => { const ds = dayShifts(date); return [...ds.morning, ...ds.afternoon].some(x => x != null); };
/** Przeciąganie myszką tylko tam, gdzie jest mysz; na telefonie zostaje kopiowanie na zakres dat. */
const canDrag = () => state.admin && matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Jak render(), ale zostaje w tym samym miejscu strony (widok roczny sam przewija do bieżącego miesiąca). */
async function rerender() {
  const y = window.scrollY;
  await render();
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
}

/** Ostrzeżenia przed wpisaniem obsady z `src` w dni `targets`. */
function copyWarnings(src, targets) {
  const out = [], day = dayShifts(src), ids = [...day.morning, ...day.afternoon].filter(x => x != null);
  const filled = targets.filter(hasShifts).length;
  if (filled) out.push(targets.length === 1 ? 'W tym dniu jest już obsada, zostanie zastąpiona.' : `W ${filled} z tych dni jest już obsada, zostanie zastąpiona.`);
  const off = targets.reduce((n, t) => n + ids.filter(id => dayAbsences(t).has(id)).length, 0);
  if (off) out.push(`Wpisy na lekarzy ze statusem (urlop, staż…) w dniu docelowym: ${off}.`);
  const odd = targets.filter(t => isWeekend(t) || dayNotes(t).holiday).length;
  if (odd) out.push(targets.length === 1 ? 'To weekend lub święto.' : `${odd} z tych dni to weekend lub święto.`);
  return out;
}

async function loadYearsOf(...dates) { for (const y of new Set(dates.map(d => +d.slice(0, 4)))) await api.loadYear(y); }

/** Po upuszczeniu dnia na inny: pytanie, czy przenieść, czy skopiować. */
async function openMoveCopy(src, tgt) {
  await guard(() => loadYearsOf(src, tgt));
  const warns = copyWarnings(src, [tgt]);
  const run = move => guard(async () => {
    await api.copyDay(src, [tgt], { move });
    $sheet.close(); await rerender();
    toast(`${move ? 'Przeniesiono' : 'Skopiowano'}: ${shortDate(src)} → ${shortDate(tgt)}`);
  });
  sheet(`${shortDate(src)} → ${shortDate(tgt)}`,
    h('p', { class: 'muted' }, `Obsada z dnia ${longDate(src)} na ${longDate(tgt)}.`),
    gridFor(src),
    warns.map(w => h('div', { class: 'banner warn' }, w)),
    h('div', { class: 'inline' },
      h('button', { class: 'btn primary', type: 'button', style: { flex: 1 }, onclick: () => run(false) }, 'Kopiuj'),
      h('button', { class: 'btn', type: 'button', style: { flex: 1 }, onclick: () => run(true) }, 'Przenieś')),
    h('button', { class: 'btn', type: 'button', onclick: () => $sheet.close() }, 'Anuluj'));
}

/** Kopiowanie obsady jednego dnia na zakres dat (bez weekendów i świąt). */
function openCopyRange(date) {
  sheet('Kopiuj dzień na zakres dat',
    h('form', { class: 'form', onsubmit: e => { e.preventDefault(); guard(async () => {
      const x = new FormData(e.target), src = x.get('src'), from = x.get('from'), to = x.get('to') || from;
      if (to < from) throw new Error('Data końcowa jest przed początkową');
      await loadYearsOf(src, from, to);
      if (!hasShifts(src)) throw new Error(`${shortDate(src)}: ten dzień nie ma obsady, nie ma czego kopiować`);
      const dates = (await workdaysBetween(from, to)).filter(d => d !== src);
      if (!dates.length) throw new Error('W tym zakresie nie ma dni roboczych');
      const warns = copyWarnings(src, dates);
      if (!await confirmBox([`Skopiować obsadę z ${shortDate(src)} na ${dates.length} dni roboczych (bez weekendów i świąt)?`, ...warns].join('\n\n'), { title: 'Kopiowanie obsady', ok: 'Kopiuj' })) return;
      await api.copyDay(src, dates);
      $sheet.close(); await rerender(); toast(`Skopiowano na ${dates.length} dni`);
    }); } },
      h('label', { class: 'f' }, 'Kopiuj z dnia', h('input', { type: 'date', name: 'src', required: true, value: date,
        // domyślnie: od = do = następny dzień po źródle
        onchange: e => { const f = e.target.form, next = e.target.value && addDays(e.target.value, 1); if (next) f.from.value = f.to.value = next; } })),
      h('div', { class: 'inline' },
        h('label', { class: 'f', style: { flex: 1 } }, 'Na dni od', h('input', { type: 'date', name: 'from', required: true, value: addDays(date, 1),
          onchange: e => { const f = e.target.form; if (e.target.value && (!f.to.value || f.to.value < e.target.value)) f.to.value = e.target.value; } })),
        h('label', { class: 'f', style: { flex: 1 } }, 'do', h('input', { type: 'date', name: 'to', value: addDays(date, 1) }))),
      h('p', { class: 'muted' }, 'Weekendy i święta są pomijane. Obsada w dniach docelowych zostanie zastąpiona.'),
      h('button', { class: 'btn primary', type: 'submit' }, 'Kopiuj')),
    h('button', { class: 'btn', type: 'button', onclick: () => openDay(date) }, '‹ Wstecz'));
}

/** Przeciąganie dni (widok miesiąca i roczny): delegacja zdarzeń na #view, bo widoki są przebudowywane. */
function initDragDrop() {
  let src = null, over = null;
  const dayEl = e => e.target.closest?.('[data-date]');
  const unmark = () => { over?.classList.remove('drop-target'); over = null; };
  $view.addEventListener('dragstart', e => {
    const el = dayEl(e);
    if (!el || el.getAttribute('draggable') !== 'true') return;
    src = el.dataset.date;
    e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', src);
    requestAnimationFrame(() => el.classList.add('dragging'));
  });
  $view.addEventListener('dragover', e => {
    const el = dayEl(e);
    if (!src || !el || el.dataset.date === src) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    if (el !== over) { unmark(); over = el; el.classList.add('drop-target'); }
  });
  $view.addEventListener('drop', e => {
    const el = dayEl(e), from = src;
    unmark();
    if (!from || !el || el.dataset.date === from) return;
    e.preventDefault();
    openMoveCopy(from, el.dataset.date);
  });
  $view.addEventListener('dragend', () => { src = null; unmark(); $view.querySelector('.dragging')?.classList.remove('dragging'); });
}

/* ---------- widok miesiąca ---------- */
function cell(date, slot, room, { editable = false } = {}) {
  const id = dayShifts(date)[slot][room - 1], doc = id != null ? db.byId.get(id) : null;
  const abs = doc && dayAbsences(date).get(doc.id);
  const cls = ['cell', !doc && 'empty-cell', doc && doc.id === state.me && 'me', abs && 'clash', editable && 'editable'].filter(Boolean).join(' ');
  const el = h(editable ? 'button' : 'div', {
    class: cls, type: editable ? 'button' : null,
    style: doc ? { background: doc.color_bg, color: doc.color_fg } : null,
    title: doc ? `${doc.name} · ${SLOT_LABEL[slot]} · Gabinet ${room}${abs ? ` · kolizja: ${abs.type}` : ''}` : (editable ? 'Dodaj lekarza' : null),
    'aria-label': doc ? `${doc.name}, ${SLOT_LABEL[slot]}, gabinet ${room}${abs ? `, kolizja: ${abs.type}` : ''}` : `Wolne, ${SLOT_LABEL[slot]}, gabinet ${room}`,
  }, doc ? doc.initials : (editable ? '+' : ''));
  if (editable) el.addEventListener('click', () => pickDoctor(date, slot, room));
  return el;
}

function gridFor(date, opts) {
  const kids = [h('div'), ...[1, 2, 3].map(r => h('div', { class: 'hd' }, `Gabinet ${r}`))];
  for (const [slot, label] of SLOTS) {
    kids.push(h('div', { class: 'rl' }, label === 'Popołudnie' ? 'Pop.' : label));
    for (const r of [1, 2, 3]) kids.push(cell(date, slot, r, opts));
  }
  return h('div', { class: 'grid' }, kids);
}

function dayCard(date) {
  const d = parseIso(date), notes = dayNotes(date), mine = state.me && dayAbsences(date).get(state.me);
  const ds = dayShifts(date), empty = ![...ds.morning, ...ds.afternoon].some(x => x != null);
  const compact = empty && (isWeekend(date) || notes.holiday);
  return h('button', {
    class: ['day', isWeekend(date) && 'weekend', notes.holiday && 'holiday', compact && 'compact', date === todayIso() && 'today'].filter(Boolean).join(' '),
    type: 'button', dataset: { date }, onclick: () => openDay(date), draggable: canDrag() && !empty ? 'true' : null,
    'aria-label': `Szczegóły dnia ${longDate(date)}`,
  },
    h('div', { class: 'day-head' }, h('span', { class: 'dnum' }, d.getDate()), h('span', { class: 'dow' }, DOW_SHORT[d.getDay()]),
      notes.holiday ? h('span', { class: 'hol', title: notes.holiday }, notes.holiday, notes.pickup && h('b', { class: 'pickup' }, 'Do odbioru')) : compact && !isWeekend(date) && h('span', { class: 'none' }, 'brak zmian')),
    !compact && gridFor(date),
    notes.comment && h('div', { class: 'note' }, notes.comment),
    mine && h('div', { class: 'mystatus' }, `Ty: ${mine.type}`));
}

/** Pasek wyboru miesiąca: lata strzałkami, miesiące jednym dotknięciem. Przyklejony pod nagłówkiem. */
function monthStrip() {
  const { year, month } = state;
  const pick = (y, m) => { state.year = y; state.month = m; window.scrollTo(0, 0); render(); };
  const chips = h('div', { class: 'mchips' }, MONTHS.map((name, i) => h('button', {
    class: 'mchip' + (i + 1 === month ? ' on' : '') + (year === now.getFullYear() && i === now.getMonth() ? ' cur' : ''),
    type: 'button', 'aria-label': `${name} ${year}`, 'aria-current': i + 1 === month ? 'true' : null, onclick: () => pick(year, i + 1),
  }, name.slice(0, 3))));
  requestAnimationFrame(() => { const on = chips.querySelector('.on'); if (on) chips.scrollLeft = on.offsetLeft - (chips.clientWidth - on.offsetWidth) / 2; });
  return h('div', { class: 'mstrip' },
    h('div', { class: 'ystep' },
      h('button', { class: 'btn small', type: 'button', 'aria-label': 'Poprzedni rok', onclick: () => pick(year - 1, month) }, '‹'),
      h('b', null, String(year)),
      h('button', { class: 'btn small', type: 'button', 'aria-label': 'Następny rok', onclick: () => pick(year + 1, month) }, '›')),
    chips);
}

async function viewMonth() {
  mount(loading());
  await api.loadYear(state.year);
  const { year, month } = state, n = daysInMonth(year, month);
  const go = delta => { let m = state.month + delta, y = state.year; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } state.year = y; state.month = m; render(); };
  const dates = Array.from({ length: n }, (_, i) => iso(year, month, i + 1));
  const isMine = d => !state.onlyMine || !state.me || whereIs(state.me, d).shifts.length || whereIs(state.me, d).absence;
  const card = d => { const el = dayCard(d); if (!isMine(d)) el.classList.add('not-mine'); return el; };
  mount(
    !state.me && h('div', { class: 'banner' }, h('span', null, 'Wybierz, kim jesteś, aby podświetlić swoje zmiany.'),
      h('button', { class: 'btn small primary', type: 'button', onclick: openMePicker }, 'Wybieram')),
    monthStrip(),
    h('div', { class: 'bar bar-month' },
      h('div', { class: 'bar-nav' },
        h('button', { class: 'btn', type: 'button', onclick: () => go(-1), 'aria-label': 'Poprzedni miesiąc' }, '‹'),
        h('h2', null, `${MONTHS[month - 1]} ${year}`),
        h('button', { class: 'btn', type: 'button', onclick: () => go(1), 'aria-label': 'Następny miesiąc' }, '›')),
      h('div', { class: 'bar-tools' },
        h('button', { class: 'btn small', type: 'button', onclick: () => { state.year = now.getFullYear(); state.month = now.getMonth() + 1; render(); } }, 'Dziś'),
        state.me && h('button', { class: 'chip-toggle', type: 'button', 'aria-pressed': String(state.onlyMine), onclick: () => { state.onlyMine = !state.onlyMine; render(); } }, 'Tylko moje'))),
    dates.some(isMine) ? h('div', { class: 'days cal', style: { '--start': (parseIso(dates[0]).getDay() + 6) % 7 + 1 } },
      WEEKDAYS.map(w => h('div', { class: 'calwd' }, w)), dates.map(card)) : h('div', { class: 'empty' }, 'Brak Twoich zmian w tym miesiącu.'));
  const today = $view.querySelector('.day.today');
  if (today && !viewMonth.scrolled) { viewMonth.scrolled = true; today.scrollIntoView({ block: 'center' }); }
}

/* ---------- widok roczny ---------- */
const WEEKDAYS = ['Pn', 'Wt', 'Śr', 'Czw', 'Pt', 'Sb', 'Nd'];
const absShort = t => ({ 'Odbiór dnia wolnego': 'Odb', 'ZUS ZLA': 'ZLA', 'Blokada': 'Blok' }[t] || t.slice(0, 4));

function yearDay(date, docId) {
  const n = +date.slice(8), notes = dayNotes(date), ds = dayShifts(date);
  const cls = ['ycell', isWeekend(date) && 'weekend', notes.holiday && 'holiday', date === todayIso() && 'today'].filter(Boolean).join(' ');
  const attrs = { class: cls, type: 'button', dataset: { date }, onclick: () => openDay(date) };
  if (docId) {
    const doc = db.byId.get(docId), w = whereIs(docId, date);
    const parts = [];
    for (const s of w.shifts) parts.push(h('span', { class: 'chipy' + (w.absence ? ' clash' : ''), style: { background: doc.color_bg, color: doc.color_fg } }, `${s.slot === 'morning' ? 'R' : 'P'}${s.room}`));
    if (w.absence) parts.push(h('span', { class: 'chipy off' }, absShort(w.absence.type)));
    const label = [...w.shifts.map(s => `${SLOT_LABEL[s.slot]} gabinet ${s.room}`), w.absence?.type].filter(Boolean).join(', ');
    return h('button', { ...attrs, 'aria-label': `${longDate(date)}${notes.holiday ? ` (${notes.holiday})` : ''}: ${label || 'brak wpisu'}` }, h('span', { class: 'yn' }, n), notes.holiday && h('span', { class: 'yhol' }, notes.holiday), h('span', { class: 'ychips' }, parts));
  }
  const pips = slot => h('span', { class: 'pips' }, ds[slot].map(id => {
    const d = id != null ? db.byId.get(id) : null;
    const abs = d && dayAbsences(date).get(d.id);
    return h('i', { class: d ? 'ini' + (abs ? ' clash' : '') : 'ini none', style: d ? { background: d.color_bg, color: d.color_fg } : null, title: abs ? `${d.initials}: kolizja (${abs.type})` : null }, d ? d.initials : '');
  }));
  const filled = ['morning', 'afternoon'].map(s => ds[s].filter(x => x != null).length);
  return h('button', { ...attrs, draggable: canDrag() && filled[0] + filled[1] ? 'true' : null, 'aria-label': `${longDate(date)}${notes.holiday ? ` (${notes.holiday})` : ''}: rano ${filled[0]} z 3, popołudnie ${filled[1]} z 3` },
    h('span', { class: 'yn' }, n), notes.holiday && h('span', { class: 'yhol' }, notes.holiday), filled[0] + filled[1] ? [pips('morning'), pips('afternoon')] : null);
}

async function viewYear() {
  mount(loading());
  const year = state.year;
  await api.loadYear(year);
  const docId = state.yearDoctor === 'all' ? null : Number(state.yearDoctor);
  const showWeekend = [...db.shifts].some(([d, day]) => d.startsWith(String(year)) && isWeekend(d) && [...day.morning, ...day.afternoon].some(x => x != null));
  const cols = showWeekend ? 7 : 5;
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1, n = daysInMonth(year, m), cells = [];
    for (let d = 1; d <= n; d++) {
      const date = iso(year, m, d), col = (parseIso(date).getDay() + 6) % 7;
      if (col >= cols) continue;
      const c = yearDay(date, docId);
      if (!cells.length) c.style.gridColumnStart = col + 1;
      cells.push(c);
    }
    return h('section', { class: 'ymonth', style: { '--cols': cols } },
      h('button', { class: 'ymh', type: 'button', onclick: () => { state.month = m; if (location.hash === '#/month') render(); else location.hash = '#/month'; } }, MONTHS[i]),
      h('div', { class: 'ygrid' }, WEEKDAYS.slice(0, cols).map(w => h('div', { class: 'ywd' }, w)), cells));
  });
  mount(
    h('div', { class: 'ystrip' },
      h('div', { class: 'bar' },
        h('button', { class: 'btn', type: 'button', onclick: () => { state.year--; render(); }, 'aria-label': 'Poprzedni rok' }, '‹'),
        h('h2', null, String(year)),
        h('button', { class: 'btn', type: 'button', onclick: () => { state.year++; render(); }, 'aria-label': 'Następny rok' }, '›')),
      yearPicker(docId)),
    docId
      ? h('p', { class: 'muted ylegend' }, 'R = rano, P = popołudnie, cyfra = gabinet. Inne napisy to status (staż, urlop…).')
      : h('p', { class: 'muted ylegend' }, 'Górny rząd — zmiana poranna, dolny rząd — zmiana popołudniowa.', h('br'), 'Od lewej: gabinet 1, gabinet 2, gabinet 3.'),
    h('div', { class: 'ymonths' }, months));
  // bieżący rok: ustaw widok na aktualnym miesiącu, z kawałkiem poprzedniego nad nim (żeby było widać, że "coś jest wyżej")
  requestAnimationFrame(() => {
    const cur = year === now.getFullYear() ? $view.querySelectorAll('.ymonth')[now.getMonth()] : null;
    const peek = 72, topbar = document.querySelector('.topbar').offsetHeight + ($view.querySelector('.ystrip')?.offsetHeight || 0);
    window.scrollTo(0, cur ? Math.max(0, cur.getBoundingClientRect().top + window.scrollY - topbar - peek) : 0);
  });
}

/* własna lista wyboru "Pokaż" (zamiast systemowego selecta) */
function yearPicker(docId) {
  const opts = [{ id: null, label: 'Wszyscy', sub: 'obsadzone zmiany' }, ...activeDoctors().map(d => ({ id: d.id, doc: d, label: d.name }))];
  const cur = opts.find(o => o.id === docId) || opts[0];
  const face = (o, bare) => [o.doc ? tag(o.doc) : (!bare && h('span', { class: 'tag all' }, '∗')), h('span', { class: 'pk-name' }, o.label, o.sub && h('small', null, o.sub))];
  const list = h('div', { class: 'pk-list', role: 'listbox', hidden: true },
    opts.map(o => h('button', { type: 'button', role: 'option', class: 'pk-opt', 'aria-selected': String(o.id === cur.id), onclick: () => { state.yearDoctor = o.id == null ? 'all' : String(o.id); render(); } }, face(o))));
  const btn = h('button', { type: 'button', class: 'pk-btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' },
    h('span', { class: 'pk-lbl' }, 'Pokaż'), face(cur, true), h('span', { class: 'pk-chev', 'aria-hidden': 'true' }, '▾'));
  const root = h('div', { class: 'pk' }, btn, list);
  const close = () => { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); };
  const away = e => { if (!root.contains(e.target)) close(); };
  btn.onclick = () => {
    if (!list.hidden) return close();
    list.hidden = false; btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', away, true);
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  };
  root.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); btn.focus(); } });
  return root;
}

/* ---------- szczegóły dnia ---------- */
function statusLine(doc, date) {
  const w = whereIs(doc.id, date), parts = w.shifts.map(s => `${SLOT_LABEL[s.slot]} · Gabinet ${s.room}`);
  if (w.absence) parts.push(w.absence.type + (w.absence.note ? ` (${w.absence.note})` : ''));
  return parts.length ? parts.join(', ') : 'brak wpisu';
}

function openDay(date) {
  const notes = dayNotes(date), admin = state.admin;
  const docs = activeDoctors().map(d => ({ d, w: whereIs(d.id, date) }));
  const rank = x => (x.w.shifts.length ? 0 : x.w.absence ? 1 : 2);
  docs.sort((a, b) => rank(a) - rank(b));
  const rows = docs.map(({ d, w }) => {
    const first = w.shifts[0], sub = first && d.hierarchy_pos != null ? substituteFor(d.id, date, first.slot) : null;
    const select = admin && h('select', { 'aria-label': `Status ${d.initials}`, onchange: e => guard(async () => {
      await api.setAbsences(d.id, [date], e.target.value || null); render(); openDay(date);
    }) },
      h('option', { value: '' }, '— status —'),
      ABSENCE_TYPES.map(t => h('option', { value: t, selected: w.absence?.type === t }, t)));
    return h('div', { class: 'who-row' + (w.absence ? ' off' : '') },
      tag(d),
      h('div', { class: 'st' }, statusLine(d, date), sub && h('div', { class: 'sub' }, `zastępstwo: ${sub.initials}`)),
      select);
  });
  sheet(longDate(date),
    notes.holiday && h('div', { class: 'banner warn' }, notes.pickup ? `${notes.holiday} · święto w sobotę, dzień do odbioru` : notes.holiday),
    gridFor(date, { editable: admin }),
    admin
      ? h('label', { class: 'f' }, 'Komentarz dnia', h('input', { type: 'text', value: notes.comment || '', maxlength: 200,
        onchange: e => guard(async () => { await api.setNote(date, 'comment', e.target.value.trim()); render(); toast('Zapisano komentarz'); }) }))
      : notes.comment && h('div', { class: 'note' }, notes.comment),
    h('div', null, h('h3', { style: { margin: '0 0 8px', fontSize: '1rem' } }, 'Gdzie są lekarze'),
      h('div', { class: 'who' }, rows)),
    admin && h('button', { class: 'btn', type: 'button', onclick: () => openCopyRange(date) }, 'Kopiuj ten dzień na zakres dat…'),
    h('div', { class: 'inline' },
      h('button', { class: 'btn', type: 'button', onclick: () => openDay(addDays(date, -1)) }, '‹ Poprzedni'),
      h('button', { class: 'btn', type: 'button', onclick: () => openDay(addDays(date, 1)) }, 'Następny ›')));
  const y = +date.slice(0, 4); if (!db.years.has(y)) api.loadYear(y).then(() => openDay(date));
}

function pickDoctor(date, slot, room) {
  const cur = dayShifts(date)[slot][room - 1];
  const items = activeDoctors().map(d => {
    const w = whereIs(d.id, date), same = w.shifts.find(s => s.slot === slot && s.room !== room);
    const bad = w.absence || same;
    const text = same ? `już ${SLOT_LABEL[slot]} · Gabinet ${same.room}` : w.absence ? w.absence.type : statusLine(d, date);
    return h('button', { type: 'button', class: bad ? 'bad' : '', onclick: () => guard(async () => {
      if (bad && !await confirmBox(`${d.name}: ${text}. Mimo to wpisać?`, { title: 'Konflikt w grafiku', ok: 'Wpisz mimo to' })) return;
      await api.setShift(date, slot, room, d.id); render(); openDay(date);
    }) }, tag(d), h('span', { class: 'st' }, `${d.name} · ${text}`));
  });
  sheet(`${shortDate(date)} · ${SLOT_LABEL[slot]} · Gabinet ${room}`,
    h('div', { class: 'pick' }, items),
    cur != null && h('button', { class: 'btn danger', type: 'button', onclick: () => guard(async () => { await api.setShift(date, slot, room, null); render(); openDay(date); }) }, 'Wyczyść komórkę'),
    h('button', { class: 'btn', type: 'button', onclick: () => openDay(date) }, '‹ Wstecz'));
}

/* ---------- mój grafik ---------- */
async function viewMe() {
  const me = db.byId.get(state.me);
  if (!me) { mount(h('div', { class: 'empty' }, 'Wybierz, kim jesteś.', h('div', null, h('button', { class: 'btn primary', type: 'button', onclick: openMePicker }, 'Wybieram')))); return; }
  mount(loading());
  await api.loadYear(state.year);
  const { year, month } = state, n = daysInMonth(year, month);
  const go = delta => { let m = state.month + delta, y = state.year; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } state.year = y; state.month = m; render(); };
  const rows = [];
  let mShifts = 0, aShifts = 0, offDays = 0;
  for (let i = 1; i <= n; i++) {
    const date = iso(year, month, i), w = whereIs(me.id, date), hol = dayNotes(date).holiday;
    if (!w.shifts.length && !w.absence) continue;
    w.shifts.forEach(s => { s.slot === 'morning' ? mShifts++ : aShifts++; });
    if (w.absence) offDays++;
    const d = parseIso(date);
    rows.push(h('button', { class: 'row' + (isWeekend(date) ? ' weekend' : ''), type: 'button', onclick: () => openDay(date), style: { textAlign: 'left' } },
      h('span', { class: 'when' }, `${d.getDate()} ${DOW_SHORT[d.getDay()]}`),
      h('span', { class: 'what' }, w.shifts.map(s => h('div', null, `${SLOT_LABEL[s.slot]} · Gabinet ${s.room}`)),
        w.absence && h('div', { class: 'muted' }, w.absence.type + (w.absence.note ? ` · ${w.absence.note}` : '')), hol && h('div', { class: 'muted' }, hol))));
  }
  // najbliższa zmiana
  const t = todayIso(); let next = null;
  for (let k = 0; k < 120 && !next; k++) { const dt = addDays(t, k); if (db.years.has(+dt.slice(0, 4)) && whereIs(me.id, dt).shifts.length) next = dt; }
  mount(
    monthStrip(),
    h('div', { class: 'bar' },
      h('button', { class: 'btn', type: 'button', onclick: () => go(-1), 'aria-label': 'Poprzedni miesiąc' }, '‹'),
      h('h2', null, `${me.name}`, h('div', { class: 'muted', style: { fontSize: '.9rem', fontWeight: 500 } }, `${MONTHS[month - 1]} ${year}`)),
      h('button', { class: 'btn', type: 'button', onclick: () => go(1), 'aria-label': 'Następny miesiąc' }, '›')),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('b', null, mShifts), h('span', null, 'zmian rano')),
      h('div', { class: 'kpi' }, h('b', null, aShifts), h('span', null, 'zmian po południu')),
      h('div', { class: 'kpi' }, h('b', null, offDays), h('span', null, 'dni poza pracą/status')),
      next && h('div', { class: 'kpi' }, h('b', null, shortDate(next)), h('span', null, 'najbliższa zmiana'))),
    rows.length ? h('div', { class: 'list' }, rows) : h('div', { class: 'empty' }, 'Brak wpisów w tym miesiącu.'));
}

/* ---------- podsumowanie ---------- */
async function viewSummary() {
  mount(loading());
  const thisYear = now.getFullYear(), years = [];
  for (let y = 2026; y <= Math.max(thisYear, 2026) + 4; y++) years.push(y);
  await Promise.all(years.map(api.loadYear));
  const counts = countShifts();
  const resid = activeDoctors().filter(d => db.quotas.has(d.id));
  const sums = id => { let m = 0, a = 0; for (const v of (counts.get(id) || new Map()).values()) { m += v.morning; a += v.afternoon; } return { m, a }; };
  const sgn = v => (v < 0 ? '\u2212' + Math.abs(v) : String(v));
  const cell = (label, v, signed) => h('span', { class: 's-c' + (signed ? (v < 0 ? ' neg' : ' pos') : '') }, h('small', null, label), h('b', null, signed ? sgn(v) : v));
  const group = (cls, title, prog, done) => h('span', { class: 's-grp ' + cls }, h('span', { class: 's-gt' }, title),
    cell('Program', prog), cell('Wyrobione', done), cell('Zostało', prog - done, true));
  /* lata rezydentury: rok 1 = pierwszy rok ze zmianami, pokazujemy 5 lat, a przy dłuższej rezydenturze więcej */
  const yearsOf = id => {
    const per = new Map();
    for (const [key, v] of (counts.get(id) || new Map())) { const y = Math.floor(key / 100), c = per.get(y) || { m: 0, a: 0 }; c.m += v.morning; c.a += v.afternoon; per.set(y, c); }
    const used = [...per].filter(([, c]) => c.m + c.a > 0).map(([y]) => y);
    const first = used.length ? Math.min(...used) : thisYear;
    const last = Math.max(first + 4, used.length ? Math.max(...used) : first, thisYear >= first ? thisYear : first);
    const list = []; for (let y = first; y <= last; y++) list.push({ y, n: y - first + 1, ...(per.get(y) || { m: 0, a: 0 }) });
    return list;
  };
  /* miesiące wybranego roku: przedłużenie karty lekarza pod paskiem lat */
  const months = d => {
    const per = counts.get(d.id) || new Map(), y = state.summaryYear;
    let tm = 0, ta = 0;
    const rows = MONTHS.map((mn, i) => { const v = per.get(y * 100 + i + 1) || { morning: 0, afternoon: 0 }; tm += v.morning; ta += v.afternoon;
      return h('tr', null, h('td', null, mn), h('td', null, v.morning), h('td', null, v.afternoon), h('td', null, v.morning + v.afternoon)); });
    return h('div', { class: 's-months', id: 'sumDetail' }, h('hr'), h('h3', null, `Zmiany w miesiącach ${y}`),
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ['Miesiąc', 'Rano', 'Popołudnie', 'Razem'].map(t => h('th', null, t)))),
        h('tbody', null, rows),
        h('tfoot', null, h('tr', null, h('th', null, 'Razem'), h('th', null, tm), h('th', null, ta), h('th', null, tm + ta))))));
  };
  const body = resid.map(d => {
    const q = db.quotas.get(d.id), s = sums(d.id);
    const kor = db.adjustments.filter(a => a.doctor_id === d.id).reduce((x, a) => x + a.morning + a.afternoon, 0);
    const claimed = q.claimed_morning + q.claimed_afternoon;
    const left = q.program_morning + q.program_afternoon - (s.m + s.a + kor + claimed);
    const toggle = y => { if (state.summaryDoctor === d.id && state.summaryYear === y) state.summaryDoctor = null; else { state.summaryDoctor = d.id; state.summaryYear = y; } render(); };
    return h('div', { class: 'srow' },
      h('div', { class: 's-head' },
        h('span', { class: 's-who' }, tag(d), h('span', { class: 's-name' }, d.name)),
        h('span', { class: 's-total' + (left < 0 ? ' neg' : '') }, h('small', null, 'Zostało łącznie'), h('b', null, sgn(left)))),
      group('g-rano', SLOT_LABEL.morning, q.program_morning, s.m),
      group('g-pop', SLOT_LABEL.afternoon, q.program_afternoon, s.a),
      h('span', { class: 's-extra' }, h('span', { class: 's-gt' }), cell('Do odbioru', claimed), state.admin && cell('Korekta', kor)),
      h('div', { class: 's-yearswrap' }, h('span', { class: 's-gt' }, 'Zmiany w latach'),
        h('div', { class: 's-years' }, yearsOf(d.id).map(r => h('button', { class: 's-y' + (r.m + r.a ? '' : ' none'), type: 'button', 'aria-current': r.y === thisYear ? 'true' : null, 'aria-label': `${r.y}: ${r.m} rano, ${r.a} po południu`, 'aria-expanded': String(state.summaryDoctor === d.id && state.summaryYear === r.y), onclick: () => toggle(r.y) },
          h('span', { class: 's-yy' }, r.y),
          h('span', { class: 's-ym' }, h('small', null, 'RANO'), h('small', null, 'POPOŁ.'), h('b', null, r.m + r.a ? r.m : '—'), h('b', null, r.m + r.a ? r.a : '—')))))),
      state.summaryDoctor === d.id && months(d));
  });
  mount(
    h('div', { class: 'bar' }, h('h2', { style: { textAlign: 'left' } }, 'Rozliczenie dni')),
    h('p', { class: 'muted' }, 'Podsumowanie dni przepracowanych w POZ na zmianie porannej i popołudniowej. Rozliczenie dni względem programu specjalizacji.', h('br'), 'Kliknij na rok, aby otworzyć szczegółową listę z podziałem na miesiące.'),
    h('div', { class: 'sum' },
      ...body));
  requestAnimationFrame(() => { document.getElementById('sumDetail')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); document.querySelectorAll('.s-years').forEach(w => { const c = w.querySelector('[aria-current]'); if (c && w.scrollWidth > w.clientWidth) w.scrollLeft = c.offsetLeft - (w.clientWidth - c.offsetWidth) / 2; }); });
}

/* własna lista wyboru do formularzy: wartość trafia do ukrytego inputu (FormData) */
function fieldPicker({ name, label, options, value = '', placeholder = 'wybierz…', onchange }) {
  const input = h('input', { type: 'hidden', name, value });
  const face = o => [o.doc ? tag(o.doc) : null, h('span', { class: 'pk-name' }, o.label)].filter(Boolean);
  const btn = h('button', { type: 'button', class: 'pk-btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
  const list = h('div', { class: 'pk-list', role: 'listbox', hidden: true });
  const root = h('div', { class: 'pk pk-form' }, input, btn, list);
  const draw = () => {
    const cur = options.find(o => o.value === input.value);
    btn.replaceChildren(...(cur ? face(cur) : [h('span', { class: 'pk-name pk-ph' }, placeholder)]), h('span', { class: 'pk-chev', 'aria-hidden': 'true' }, '▾'));
    list.replaceChildren(...options.map(o => h('button', { type: 'button', role: 'option', class: 'pk-opt', 'aria-selected': String(o.value === input.value),
      onclick: () => { input.value = o.value; close(); draw(); onchange?.(o.value); } }, face(o))));
  };
  const away = e => { if (!root.contains(e.target)) close(); };
  const close = () => { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); };
  btn.onclick = () => {
    if (!list.hidden) return close();
    list.hidden = false; btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', away, true);
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  };
  root.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); btn.focus(); } });
  draw();
  return h('div', { class: 'f' }, h('span', null, label), root);
}

/* Typ + (dla stażu) lista dziedzin; dziedzina trafia na początek notatki */
function typeAndDept(typeOpts, { extra = [], label = 'Czego dotyczy' } = {}) {
  const opt = t => ({ value: t, label: t });
  const deptField = fieldPicker({ name: 'dept', label: 'Staż – dziedzina', value: '',
    options: [{ value: '', label: '(bez wskazania)' }, ...INTERNSHIP_DEPTS.map(opt)] });
  const sync = v => { deptField.hidden = v !== 'Staż'; if (deptField.hidden) deptField.querySelector('input').value = ''; };
  const typeField = fieldPicker({ name: 'type', label, value: typeOpts[0],
    options: [...typeOpts.map(opt), ...extra], onchange: sync });
  sync(typeOpts[0]);
  return [typeField, deptField];
}
const withDept = (f, max) => [f.get('dept'), (f.get('note') || '').trim()].filter(Boolean).join(' | ').slice(0, max);

/* ---------- wnioski ---------- */
async function viewRequests() {
  const types = ABSENCE_TYPES;
  if (!state.admin) { // zamiana wybiera spośród przyszłych zmian, więc potrzebne są wczytane lata
    mount(loading());
    await Promise.all([...new Set([todayIso(), addDays(todayIso(), SWAP_HORIZON)].map(d => +d.slice(0, 4)))].map(api.loadYear));
  }
  const code = store.get('teamCode') || '';
  const form = h('form', { class: 'form cardx', onsubmit: e => { e.preventDefault(); guard(async () => {
    const f = new FormData(e.target), doctorId = Number(f.get('doctor'));
    if (!doctorId) throw new Error('Wybierz, kim jesteś.');
    await api.submitRequest({ code: f.get('code').trim(), doctorId, type: f.get('type'), from: f.get('from'), to: f.get('to'), note: withDept(f, 500) });
    store.set('teamCode', f.get('code').trim()); toast('Wniosek wysłany. Admin go rozpatrzy.'); render();
  }); } },
    h('h3', null, 'Nowy wniosek grafikowy'),
    fieldPicker({ name: 'doctor', label: 'Kim jesteś', value: state.me ? String(state.me) : '',
      options: activeDoctors().map(d => ({ value: String(d.id), label: d.name, doc: d })) }),
    ...typeAndDept(types),
    h('div', { class: 'inline' },
      h('label', { class: 'f', style: { flex: 1 } }, 'Od', h('input', { type: 'date', name: 'from', required: true })),
      h('label', { class: 'f', style: { flex: 1 } }, 'Do', h('input', { type: 'date', name: 'to', required: true }))),
    h('label', { class: 'f' }, 'Uwagi', h('textarea', { name: 'note', rows: 3, maxlength: 500, placeholder: 'np. staż w szpitalu X, kurs, ważna sprawa…' })),
    h('label', { class: 'f' }, 'Kod zespołu', h('input', { name: 'code', type: 'text', value: code, required: true, autocomplete: 'off', placeholder: 'dostaniesz go od administratora' })),
    h('button', { class: 'btn primary', type: 'submit' }, 'Wyślij wniosek'));
  if (!state.admin) {
    const modes = [['status', 'Status / urlop'], ['swap', 'Zamiana zmianami']];
    const body = h('div');
    const show = m => { state.reqMode = m; body.replaceChildren(m === 'swap' ? swapForm(code) : form);
      seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m))); };
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Rodzaj wniosku' },
      modes.map(([m, label]) => h('button', { type: 'button', dataset: { mode: m }, onclick: () => show(m) }, label)));
    mount(h('div', { class: 'bar' }, h('h2', { style: { textAlign: 'left' } }, 'Wnioski')), seg, body);
    show(state.reqMode);
    return;
  }
  // Administrator widzi tylko skrzynkę. Montujemy raz, po pobraniu danych (bez dopisywania po await,
  // które przy równoległych renderach dawało zdublowaną zawartość).
  const list = await api.listRequests();
  await Promise.all([...new Set(list.filter(isSwap).flatMap(r => [r.give_date, r.take_date]).map(d => +d.slice(0, 4)))].map(api.loadYear));
  state.pending = list.filter(r => r.status === 'pending').length; refreshBadge();
  mount(h('div', { class: 'bar' }, h('h2', { style: { textAlign: 'left' } }, 'Skrzynka')),
    requestSection('Do rozpatrzenia', list.filter(r => r.status === 'pending'), 'Brak wniosków do rozpatrzenia.'),
    list.some(r => r.status !== 'pending') && requestSection('Rozpatrzone', list.filter(r => r.status !== 'pending')));
}

/* ---------- zamiana zmianami ---------- */
const SWAP_HORIZON = 180; // ile dni naprzód można wybrać zmianę do zamiany
const isSwap = r => r.swap_doctor_id != null;
const shortRoom = r => `Gab. ${r}`;
const dowShort = date => DOW_SHORT[parseIso(date).getDay()].toLowerCase();
/** Etykieta zmiany: „pn 14 gru · Rano · Gab. 2”. */
const shiftLabel = (date, slot, room) => `${dowShort(date)} ${shortDate(date)} · ${SLOT_LABEL[slot]}${room ? ` · ${shortRoom(room)}` : ''}`;
/** Przyszłe zmiany lekarza (od jutra), do wyboru w formularzu. */
function upcomingShifts(docId) {
  const out = [];
  for (let k = 1; k <= SWAP_HORIZON; k++) {
    const date = addDays(todayIso(), k);
    for (const s of whereIs(docId, date).shifts) out.push({ date, slot: s.slot, room: s.room });
  }
  return out;
}
const shiftKey = s => `${s.date}|${s.slot}`;
const parseShiftKey = v => { const [date, slot] = v.split('|'); return { date, slot }; };

function swapForm(code) {
  const mine = state.me ? String(state.me) : '';
  const summary = h('div', { class: 'swap-sum', 'aria-live': 'polite' });
  const slots = { me: h('div'), other: h('div') };
  let meId = mine, otherId = '', give = '', take = '';
  const doctorOpt = d => ({ value: String(d.id), label: d.name, doc: d });
  const shiftField = (which, name, label, docId, onpick) => {
    const doc = db.byId.get(Number(docId)), opts = docId ? upcomingShifts(Number(docId)) : [];
    slots[which].replaceChildren(fieldPicker({ name, label, value: '',
      placeholder: !docId ? 'najpierw wybierz lekarza' : opts.length ? 'wybierz zmianę…' : 'brak nadchodzących zmian',
      options: opts.map(o => ({ value: shiftKey(o), label: shiftLabel(o.date, o.slot, o.room), doc })), onchange: onpick }));
  };
  const redraw = () => {
    const a = db.byId.get(Number(meId)), b = db.byId.get(Number(otherId));
    if (!a || !b || !give || !take) { summary.replaceChildren(); summary.hidden = true; return; }
    const g = parseShiftKey(give), t = parseShiftKey(take);
    const line = (from, to, s) => h('div', { class: 'swap-line' }, tag(to), h('span', { class: 'swap-what' }, 'przejmuje: ',
      shiftLabel(s.date, s.slot, whereIs(from.id, s.date).shifts.find(x => x.slot === s.slot)?.room)));
    summary.hidden = false;
    summary.replaceChildren(h('b', null, 'Po zamianie'), line(a, b, g), line(b, a, t));
  };
  const setMe = v => { meId = v; give = ''; shiftField('me', 'give', 'Twoja zmiana (oddajesz)', v, x => { give = x; redraw(); }); redraw(); };
  const setOther = v => { otherId = v; take = ''; shiftField('other', 'take', 'Zmiana tej osoby (przejmujesz)', v, x => { take = x; redraw(); }); redraw(); };
  const others = () => activeDoctors().filter(d => String(d.id) !== meId);
  const otherPicker = h('div');
  const drawOther = () => {
    if (String(otherId) === meId) otherId = '';
    otherPicker.replaceChildren(fieldPicker({ name: 'with', label: 'Zamieniasz się z', value: otherId, options: others().map(doctorOpt), onchange: setOther }));
    if (!otherId) setOther('');
  };
  summary.hidden = true;
  const meField = fieldPicker({ name: 'doctor', label: 'Kim jesteś', value: mine, options: activeDoctors().map(doctorOpt), onchange: v => { setMe(v); drawOther(); } });
  setMe(mine); drawOther();
  return h('form', { class: 'form cardx', onsubmit: e => { e.preventDefault(); guard(async () => {
    const f = new FormData(e.target), doctorId = Number(f.get('doctor')), withId = Number(f.get('with'));
    if (!doctorId) throw new Error('Wybierz, kim jesteś.');
    if (!withId) throw new Error('Wybierz osobę, z którą się zamieniasz.');
    if (!f.get('give') || !f.get('take')) throw new Error('Wybierz obie zmiany do zamiany.');
    if (f.get('agreed') !== 'on') throw new Error('Potwierdź, że zamiana jest uzgodniona z drugą osobą.');
    await api.submitSwapRequest({ code: f.get('code').trim(), doctorId, withId, give: parseShiftKey(f.get('give')), take: parseShiftKey(f.get('take')), note: (f.get('note') || '').trim() });
    store.set('teamCode', f.get('code').trim()); toast('Wniosek o zamianę wysłany. Admin go rozpatrzy.'); render();
  }); } },
    h('h3', null, 'Zamiana zmianami'),
    h('p', { class: 'muted' }, 'Dwie osoby wymieniają się swoimi zmianami. Gabinety zostają na swoich miejscach, zmieniają się tylko osoby.'),
    meField, otherPicker, slots.me, slots.other, summary,
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'agreed' }), 'Zamiana jest uzgodniona z drugą osobą'),
    h('label', { class: 'f' }, 'Uwagi (opcjonalnie)', h('textarea', { name: 'note', rows: 2, maxlength: 500, placeholder: 'np. powód zamiany' })),
    h('label', { class: 'f' }, 'Kod zespołu', h('input', { name: 'code', type: 'text', value: code, required: true, autocomplete: 'off', placeholder: 'dostaniesz go od administratora' })),
    h('button', { class: 'btn primary', type: 'submit' }, 'Wyślij wniosek o zamianę'));
}

/** Skrzynka admina: wiersz zamiany z dwiema zmianami; wykrywa, że grafik zmienił się po złożeniu wniosku. */
function swapDetails(r) {
  const a = db.byId.get(r.doctor_id), b = db.byId.get(r.swap_doctor_id);
  const side = (who, date, slot) => {
    const found = whereIs(who.id, date).shifts.find(s => s.slot === slot);
    return h('div', { class: 'swap-line' }, tag(who), h('span', { class: 'swap-what' }, 'oddaje: ', shiftLabel(date, slot, found?.room)),
      r.status === 'pending' && !found && h('span', { class: 'swap-stale' }, 'już nie w grafiku'));
  };
  return [side(a, r.give_date, r.give_slot), side(b, r.take_date, r.take_slot)];
}

function requestSection(title, items, emptyText) {
  return h('section', { class: 'req-sec' },
    h('h3', null, title, items.length ? h('span', { class: 'muted' }, ` (${items.length})`) : null),
    items.length ? h('div', { class: 'list' }, items.map(requestRow)) : h('div', { class: 'empty' }, emptyText));
}

function requestRow(r) {
  const d = db.byId.get(r.doctor_id), pending = r.status === 'pending';
  const yr = iso => iso.slice(0, 4);
  const range = r.date_from === r.date_to ? `${shortDate(r.date_from)} ${yr(r.date_from)}`
    : yr(r.date_from) === yr(r.date_to) ? `${shortDate(r.date_from)} – ${shortDate(r.date_to)} ${yr(r.date_to)}`
    : `${shortDate(r.date_from)} ${yr(r.date_from)} – ${shortDate(r.date_to)} ${yr(r.date_to)}`;
  const swap = isSwap(r) && db.byId.has(r.swap_doctor_id);
  return h('div', { class: 'row req' + (swap ? ' swap' : ''), style: { flexWrap: 'wrap' } },
    d ? tag(d, { class: 'tag req-av' }) : '?', h('div', { class: 'what' },
      swap ? [h('b', null, 'Zamiana zmian'), h('div', { class: 'swap-box' }, swapDetails(r))] : h('b', null, r.type, h('span', { class: 'sep' }, ' | '), range),
      r.note && h('div', { class: 'muted' }, r.note.replace(' · ', ' | ')),
      !pending && h('div', { class: 'muted' }, r.status === 'approved' ? 'zatwierdzony' : 'odrzucony')),
    pending && h('div', { class: 'inline' },
      h('button', { class: 'btn small primary', type: 'button', onclick: () => guard(() => approveRequest(r)) }, 'Zatwierdź'),
      h('button', { class: 'btn small', type: 'button', onclick: () => guard(async () => { await api.setRequestStatus(r.id, 'rejected'); render(); }) }, 'Odrzuć')));
}

async function workdaysBetween(from, to) {
  const out = [];
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) await api.loadYear(y);
  for (let d = from; d <= to; d = addDays(d, 1)) if (!isWeekend(d) && !dayNotes(d).holiday) out.push(d);
  return out;
}
/** Zatwierdzenie zamiany: ostrzeżenia o konfliktach, potem zamiana obu wpisów w jednym zapytaniu. */
async function approveSwap(r) {
  await loadYearsOf(r.give_date, r.take_date);
  const a = db.byId.get(r.doctor_id), b = db.byId.get(r.swap_doctor_id), warns = [];
  const has = (id, date, slot) => whereIs(id, date).shifts.some(s => s.slot === slot);
  if (!has(a.id, r.give_date, r.give_slot) || !has(b.id, r.take_date, r.take_slot))
    throw new Error('Grafik zmienił się od czasu złożenia wniosku. Zamiana nie jest już możliwa, odrzuć wniosek.');
  // po zamianie: b pracuje w dniu give_date, a w dniu take_date
  const check = (who, date, slot) => {
    const w = whereIs(who.id, date);
    if (w.absence) warns.push(`${who.name}: ${shortDate(date)} ma status „${w.absence.type}”.`);
    if (w.shifts.some(s => s.slot === slot)) warns.push(`${who.name}: ${shortDate(date)} ma już zmianę „${SLOT_LABEL[slot]}”.`);
  };
  check(b, r.give_date, r.give_slot); check(a, r.take_date, r.take_slot);
  [r.give_date, r.take_date].forEach(d => { if (isWeekend(d) || dayNotes(d).holiday) warns.push(`${shortDate(d)} to weekend lub święto.`); });
  const msg = [`${a.name} przejmuje: ${shiftLabel(r.take_date, r.take_slot)}`, `${b.name} przejmuje: ${shiftLabel(r.give_date, r.give_slot)}`, ...warns];
  if (!await confirmBox(msg.join('\n\n'), { title: 'Zatwierdzić zamianę?', ok: 'Zamień' })) return;
  await api.swapShifts({ doctorId: a.id, date: r.give_date, slot: r.give_slot }, { doctorId: b.id, date: r.take_date, slot: r.take_slot });
  await api.setRequestStatus(r.id, 'approved'); toast('Zatwierdzono i zamieniono w grafiku'); render();
}
async function approveRequest(r) {
  if (isSwap(r)) return approveSwap(r);
  const dates = await workdaysBetween(r.date_from, r.date_to);
  if (!await confirmBox(`Wpisać "${r.type}" w ${dates.length} dni roboczych (bez weekendów i świąt)?`, { title: 'Zatwierdzić wniosek?', ok: 'Zatwierdź' })) return;
  await api.setAbsences(r.doctor_id, dates, r.type, r.note || null);
  await api.setRequestStatus(r.id, 'approved'); toast('Zatwierdzono i wpisano do grafiku'); render();
}

/* ---------- admin ---------- */
function openAdmin() {
  if (!state.admin) {
    sheet('Logowanie administratora',
      h('form', { class: 'form', onsubmit: e => { e.preventDefault(); guard(async () => {
        const f = new FormData(e.target); await api.signIn(f.get('login'), f.get('password')); $sheet.close(); toast('Zalogowano');
      }); } },
        h('label', { class: 'f' }, 'Login', h('input', { name: 'login', required: true, autocomplete: 'username', autocapitalize: 'none' })),
        h('label', { class: 'f' }, 'Hasło', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
        h('button', { class: 'btn primary', type: 'submit' }, 'Zaloguj')));
    return;
  }
  sheet('Panel administratora',
    h('div', { class: 'pick' },
      h('button', { type: 'button', onclick: openDoctors }, h('span', { class: 'st' }, 'Lekarze, kolejność zastępstw, limity')),
      h('button', { type: 'button', onclick: openRange }, h('span', { class: 'st' }, 'Ustaw status w zakresie dat (staż, urlop…)')),
      h('button', { type: 'button', onclick: openTeamCode }, h('span', { class: 'st' }, 'Kod zespołu dla wniosków'))),
    h('button', { class: 'btn danger', type: 'button', onclick: () => guard(async () => { await api.signOut(); $sheet.close(); toast('Wylogowano'); }) }, 'Wyloguj'));
}

function openDoctors() {
  const sorted = [...db.doctors].sort((a, b) => (a.hierarchy_pos ?? 99) - (b.hierarchy_pos ?? 99) || a.sort_order - b.sort_order);
  sheet('Lekarze',
    h('p', { class: 'muted' }, 'Numer w nawiasie to kolejność zastępstw. Dla nowych rezydentów (NR1, NR2) zmień inicjały i nazwisko, gdy poznasz osoby.'),
    h('div', { class: 'pick' }, sorted.map(d => h('button', { type: 'button', onclick: () => editDoctor(d) },
      tag(d), h('span', { class: 'st' }, `${d.name}${d.hierarchy_pos ? ` (${d.hierarchy_pos})` : ''}${d.active ? '' : ' · nieaktywny'}`)))),
    h('button', { class: 'btn primary', type: 'button', onclick: () => editDoctor({ initials: '', name: '', color_bg: '#DAE9F8', color_fg: '#0E2841', is_resident: true, hierarchy_pos: null, active: true, sort_order: db.doctors.length + 1 }) }, 'Dodaj lekarza'),
    h('button', { class: 'btn', type: 'button', onclick: openAdmin }, '‹ Wstecz'));
}

function editDoctor(d) {
  const q = db.quotas.get(d.id) || { program_morning: 0, program_afternoon: 0, claimed_morning: 0, claimed_afternoon: 0 };
  const advs = db.adjustments.filter(a => a.doctor_id === d.id);
  const f = (label, attrs) => h('label', { class: 'f' }, label, h('input', attrs));
  sheet(d.id ? `Edycja: ${d.initials}` : 'Nowy lekarz',
    h('form', { class: 'form', onsubmit: e => { e.preventDefault(); guard(async () => {
      const x = new FormData(e.target), pos = x.get('pos');
      const saved = await api.saveDoctor({ ...(d.id ? { id: d.id } : {}), initials: x.get('ini').trim().toUpperCase(), name: x.get('name').trim(),
        color_bg: x.get('bg'), color_fg: x.get('fg'), is_resident: x.get('res') === 'on', hierarchy_pos: pos ? Number(pos) : null, active: x.get('act') === 'on', sort_order: d.sort_order });
      if (x.get('res') === 'on') await api.saveQuota({ doctor_id: saved.id, program_morning: +x.get('pm') || 0, program_afternoon: +x.get('pa') || 0, claimed_morning: +x.get('cm') || 0, claimed_afternoon: +x.get('ca') || 0 });
      toast('Zapisano'); refreshMeButton(); render(); openDoctors();
    }); } },
      f('Inicjały', { name: 'ini', value: d.initials, required: true, maxlength: 6 }),
      f('Imię i nazwisko', { name: 'name', value: d.name, required: true }),
      h('div', { class: 'inline' }, f('Tło', { name: 'bg', type: 'color', value: d.color_bg }), f('Napis', { name: 'fg', type: 'color', value: d.color_fg })),
      f('Kolejność zastępstw (puste = poza listą)', { name: 'pos', type: 'number', min: 1, value: d.hierarchy_pos ?? '' }),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'res', checked: d.is_resident }), 'Rezydent (limity zmian)'),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'act', checked: d.active }), 'Aktywny'),
      h('div', { class: 'inline' }, f('Program: rano', { name: 'pm', type: 'number', value: q.program_morning }), f('Program: pop.', { name: 'pa', type: 'number', value: q.program_afternoon })),
      h('div', { class: 'inline' }, f('Do odbioru: rano', { name: 'cm', type: 'number', value: q.claimed_morning }), f('Do odbioru: pop.', { name: 'ca', type: 'number', value: q.claimed_afternoon })),
      h('button', { class: 'btn primary', type: 'submit' }, 'Zapisz')),
    d.id && h('div', { class: 'cardx' }, h('h3', null, 'Korekty (odejmowane z puli)'),
      advs.map(a => h('div', { class: 'inline' }, h('span', { style: { flex: 1 } }, `${a.year}${a.month ? '/' + a.month : ''}: R ${a.morning}, P ${a.afternoon} ${a.note || ''}`),
        h('button', { class: 'btn small danger', type: 'button', onclick: () => guard(async () => { await api.deleteAdjustment(a.id); editDoctor(d); }) }, 'Usuń'))),
      h('form', { class: 'inline', onsubmit: e => { e.preventDefault(); guard(async () => {
        const x = new FormData(e.target);
        await api.addAdjustment({ doctor_id: d.id, year: +x.get('y'), month: null, morning: +x.get('m') || 0, afternoon: +x.get('a') || 0, note: x.get('n') });
        editDoctor(d);
      }); } },
        h('input', { name: 'y', type: 'number', value: now.getFullYear(), style: { flex: '1 1 80px' }, 'aria-label': 'Rok' }),
        h('input', { name: 'm', type: 'number', placeholder: 'rano', style: { flex: '1 1 70px' }, 'aria-label': 'Rano' }),
        h('input', { name: 'a', type: 'number', placeholder: 'pop.', style: { flex: '1 1 70px' }, 'aria-label': 'Popołudnie' }),
        h('input', { name: 'n', placeholder: 'notatka', style: { flex: '2 1 140px' } }),
        h('button', { class: 'btn small', type: 'submit' }, 'Dodaj'))),
    h('button', { class: 'btn', type: 'button', onclick: openDoctors }, '‹ Wstecz'));
}

function openRange() {
  sheet('Status w zakresie dat',
    h('form', { class: 'form', onsubmit: e => { e.preventDefault(); guard(async () => {
      const x = new FormData(e.target), from = x.get('from'), to = x.get('to') || from, type = x.get('type');
      const dates = await workdaysBetween(from, to);
      if (!Number(x.get('doctor'))) throw new Error('Wybierz lekarza.');
      if (!await confirmBox(`${type === '__clear' ? 'Wyczyścić status' : `Wpisać "${type}"`} w ${dates.length} dni roboczych?`, type === '__clear' ? { title: 'Wyczyścić status?', ok: 'Wyczyść', danger: true } : { title: 'Wpisać status?', ok: 'Wpisz' })) return;
      await api.setAbsences(Number(x.get('doctor')), dates, type === '__clear' ? null : type, (type === '__clear' ? '' : withDept(x, 100)) || null);
      toast('Zapisano'); render(); $sheet.close();
    }); } },
      fieldPicker({ name: 'doctor', label: 'Lekarz', options: activeDoctors().map(d => ({ value: String(d.id), label: d.name, doc: d })) }),
      ...typeAndDept(ABSENCE_TYPES, { extra: [{ value: '__clear', label: '(usuń status)' }], label: 'Status' }),
      h('div', { class: 'inline' },
        h('label', { class: 'f', style: { flex: 1 } }, 'Od', h('input', { type: 'date', name: 'from', required: true })),
        h('label', { class: 'f', style: { flex: 1 } }, 'Do', h('input', { type: 'date', name: 'to' }))),
      h('label', { class: 'f' }, 'Notatka (opcjonalnie)', h('input', { name: 'note', maxlength: 100 })),
      h('p', { class: 'muted' }, 'Weekendy i święta są pomijane.'),
      h('button', { class: 'btn primary', type: 'submit' }, 'Zapisz')),
    h('button', { class: 'btn', type: 'button', onclick: openAdmin }, '‹ Wstecz'));
}

async function openTeamCode() {
  const cur = await api.getSetting('team_code');
  sheet('Kod zespołu',
    h('p', { class: 'muted' }, 'Lekarze wpisują ten kod w formularzu wniosków. Podaj go im osobiście; zmiana kodu blokuje stare kopie.'),
    h('form', { class: 'form', onsubmit: e => { e.preventDefault(); guard(async () => { await api.putSetting('team_code', new FormData(e.target).get('code').trim()); toast('Zapisano kod'); openAdmin(); }); } },
      h('label', { class: 'f' }, 'Kod', h('input', { name: 'code', value: cur, required: true, minlength: 4 })),
      h('button', { class: 'btn primary', type: 'submit' }, 'Zapisz')),
    h('button', { class: 'btn', type: 'button', onclick: openAdmin }, '‹ Wstecz'));
}

/* ---------- router ---------- */
function refreshBadge() {
  const b = document.getElementById('reqBadge');
  b.hidden = !(state.admin && state.pending); b.textContent = state.pending;
}
async function render() {
  const route = (location.hash.replace(/^#\/?/, '') || 'year').split('/')[0];
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('active', a.dataset.tab === route));
  document.getElementById('view').dataset.route = route;
  document.getElementById('adminBtn').classList.toggle('on', state.admin);
  document.querySelector('.tabs a[data-tab="requests"] span').textContent = state.admin ? 'Skrzynka' : 'Wnioski';
  await guard(async () => {
    if (route === 'month') await viewMonth();
    else if (route === 'me') await viewMe();
    else if (route === 'summary') await viewSummary();
    else if (route === 'requests') await viewRequests();
    else await viewYear();
  });
}

/* ---------- motyw: auto -> jasny -> ciemny ---------- */
const THEME_LABEL = { auto: 'automatyczny (jak w systemie)', light: 'jasny', dark: 'ciemny' };
function applyTheme(pref) {
  const root = document.documentElement;
  root.dataset.pref = pref;
  if (pref === 'auto') delete root.dataset.theme; else root.dataset.theme = pref;
  const btn = document.getElementById('themeBtn');
  btn.setAttribute('aria-label', `Motyw: ${THEME_LABEL[pref]}. Kliknij, aby zmienić`);
  btn.title = `Motyw: ${THEME_LABEL[pref]}`;
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#172121' : '#0f766e';
}
function cycleTheme() {
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[document.documentElement.dataset.pref || 'auto'];
  store.set('theme', next); applyTheme(next); toast(`Motyw: ${THEME_LABEL[next]}`);
}

async function init() {
  document.documentElement.style.setProperty('--topbar-h', document.querySelector('.topbar').offsetHeight + 'px');
  applyTheme(document.documentElement.dataset.pref || 'auto');
  document.getElementById('themeBtn').addEventListener('click', cycleTheme);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(document.documentElement.dataset.pref || 'auto'));
  mount(loading());
  document.getElementById('meBtn').addEventListener('click', openMePicker);
  document.getElementById('adminBtn').addEventListener('click', openAdmin);
  window.addEventListener('hashchange', render);
  initDragDrop();
  await guard(api.loadBase);
  if (state.me && !db.byId.has(state.me)) state.me = null;
  refreshMeButton();
  state.admin = await api.isAdmin();
  api.onAuth(async on => { state.admin = on; if (on) { try { state.pending = (await api.listRequests()).filter(r => r.status === 'pending').length; } catch { /* ignoruj */ } } else state.pending = 0; refreshBadge(); render(); });
  if (state.admin) { try { state.pending = (await api.listRequests()).filter(r => r.status === 'pending').length; refreshBadge(); } catch { /* ignoruj */ } }
  await render();
}
init();
