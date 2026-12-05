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
