export const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
export const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const DOW_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Czw', 'Pt', 'Sb'];
export const DOW_LONG = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
export const SLOTS = [['morning', 'Rano'], ['afternoon', 'Popołudnie']];
export const INTERNSHIP_DEPTS = ['Chirurgia', 'Dermatologia', 'Diabetologia', 'Geriatria', 'Interna', 'Kardiologia', 'Medycyna paliatywna', 'Neonatologia', 'Otorynolaryngologia', 'Pediatria', 'Psychiatria', 'SOR'];
export const ABSENCE_TYPES = ['Staż', 'Kurs', 'Urlop', 'ZUS ZLA', 'Odbiór dnia wolnego', 'Blokada', 'Inne'];

const p2 = n => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
export const isoOf = dt => iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
export const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
export const todayIso = () => isoOf(new Date());
export const isWeekend = s => [0, 6].includes(parseIso(s).getDay());
export const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return isoOf(d); };
export const longDate = s => { const d = parseIso(s); return `${DOW_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`; };
export const shortDate = s => { const d = parseIso(s); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()].slice(0, 3)}`; };

/** Mini-helper do budowania DOM bez innerHTML (bezpieczne dla danych z bazy). */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [p, val] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val); }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function toast(msg, isError) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = ''; }, 3200);
}

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* tryb prywatny */ } },
};

/** Wielkanoc (algorytm Meeusa/Jonesa/Butchera) jako ISO. */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), hh = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
  const month = Math.floor((hh + l - 7 * m + 114) / 31), day = ((hh + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}

/** Dni ustawowo wolne od pracy w Polsce (ustawa z 18.01.1951 r.; Wigilia od 2025 r.). Map: data -> nazwa. */
const holidayCache = new Map();
export function plHolidays(y) {
  if (holidayCache.has(y)) return holidayCache.get(y);
  const e = easter(y);
  const list = [
    [iso(y, 1, 1), 'Nowy Rok'], [iso(y, 1, 6), 'Trzech Króli'],
    [e, 'Wielkanoc'], [addDays(e, 1), 'Poniedziałek Wielkanocny'],
    [iso(y, 5, 1), 'Święto Pracy'], [iso(y, 5, 3), 'Święto Konstytucji 3 Maja'],
    [addDays(e, 49), 'Zielone Świątki'], [addDays(e, 60), 'Boże Ciało'],
    [iso(y, 8, 15), 'Wniebowzięcie NMP'], [iso(y, 11, 1), 'Wszystkich Świętych'], [iso(y, 11, 11), 'Święto Niepodległości'],
    ...(y >= 2025 ? [[iso(y, 12, 24), 'Wigilia']] : []),
    [iso(y, 12, 25), 'Boże Narodzenie'], [iso(y, 12, 26), 'Drugi dzień świąt'],
  ];
  const map = new Map(list);
  holidayCache.set(y, map);
  return map;
}
/** Nazwa święta ustawowego dla daty albo undefined. */
export const plHoliday = s => plHolidays(+s.slice(0, 4)).get(s);
