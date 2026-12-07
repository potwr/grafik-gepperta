import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, LOGIN_DOMAIN } from './config.js';
import { plHoliday, parseIso } from './util.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/** Stan współdzielony: dane z bazy + indeksy pod szybkie wyszukiwanie. */
export const db = {
  doctors: [], byId: new Map(), byIni: new Map(),
  quotas: new Map(), history: [], adjustments: [],
  shifts: new Map(),   // date -> { morning: [id|null x3], afternoon: [...] }
  absences: new Map(), // date -> Map(doctorId -> {id, type, note})
  notes: new Map(),    // date -> { holiday, comment }
  years: new Set(),
};

async function fetchAll(table, build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(sb.from(table).select('*')).range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

export async function loadBase() {
  const [doctors, quotas, history, adjustments] = await Promise.all([
    fetchAll('doctors', q => q.order('sort_order').order('id')),
    fetchAll('quotas', q => q.order('doctor_id')),
    fetchAll('history', q => q.order('id')),
    fetchAll('adjustments', q => q.order('id')),
  ]);
  db.doctors = doctors;
  db.byId = new Map(doctors.map(d => [d.id, d]));
  db.byIni = new Map(doctors.map(d => [d.initials, d]));
  db.quotas = new Map(quotas.map(q => [q.doctor_id, q]));
  db.history = history;
  db.adjustments = adjustments;
}

export async function loadYear(year) {
  if (db.years.has(year)) return;
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const [shifts, absences, notes] = await Promise.all([
    fetchAll('shifts', q => q.gte('date', from).lte('date', to).order('date').order('slot').order('room')),
    fetchAll('absences', q => q.gte('date', from).lte('date', to).order('id')),
    fetchAll('day_notes', q => q.gte('date', from).lte('date', to).order('date')),
  ]);
  for (const s of shifts) putShift(s.date, s.slot, s.room, s.doctor_id);
  for (const a of absences) putAbsence(a.doctor_id, a.date, a);
  for (const n of notes) putNote(n.date, n.kind, n.text);
  db.years.add(year);
}

/* ---- indeksy lokalne ---- */
const emptyDay = () => ({ morning: [null, null, null], afternoon: [null, null, null] });
export const dayShifts = date => db.shifts.get(date) || emptyDay();
export const dayAbsences = date => db.absences.get(date) || new Map();
/**
 * Notatki dnia. Święto ustawowe (wyliczane w util.js) ma pierwszeństwo przed wpisem z bazy,
 * więc nazwa jest zawsze poprawna. `pickup`: święto w sobotę, za które przysługuje dzień do odbioru.
 */
export const dayNotes = date => {
  const n = db.notes.get(date) || {}, name = plHoliday(date);
  if (!name) return n;
  return { ...n, holiday: name, pickup: parseIso(date).getDay() === 6 };
};

function putShift(date, slot, room, doctorId) {
  if (!db.shifts.has(date)) db.shifts.set(date, emptyDay());
  db.shifts.get(date)[slot][room - 1] = doctorId;
}
function putAbsence(doctorId, date, row) {
  if (!db.absences.has(date)) db.absences.set(date, new Map());
  if (row) db.absences.get(date).set(doctorId, { id: row.id, type: row.type, note: row.note });
  else db.absences.get(date).delete(doctorId);
}
function putNote(date, kind, text) {
  if (!db.notes.has(date)) db.notes.set(date, {});
  if (text) db.notes.get(date)[kind] = text; else delete db.notes.get(date)[kind];
}

/* ---- zapisy (wymagają zalogowanego admina; RLS i tak pilnuje) ---- */
const check = ({ error }) => { if (error) throw error; };

export async function setShift(date, slot, room, doctorId) {
  if (doctorId == null) {
    check(await sb.from('shifts').delete().eq('date', date).eq('slot', slot).eq('room', room));
  } else {
    check(await sb.from('shifts').upsert({ date, slot, room, doctor_id: doctorId }, { onConflict: 'date,slot,room' }));
  }
  putShift(date, slot, room, doctorId);
}

/**
 * Kopiuje obsadę (6 komórek) z dnia `src` na dni `targets`; z `move` czyści potem dzień źródłowy.
 * Obsada celu jest zastępowana w całości (pusta komórka źródła czyści komórkę celu).
 */
export async function copyDay(src, targets, { move = false } = {}) {
  targets = targets.filter(t => t !== src);
  if (!targets.length) return;
  const cells = [], day = dayShifts(src);
  for (const slot of ['morning', 'afternoon']) day[slot].forEach((id, i) => cells.push({ slot, room: i + 1, id }));
  const rows = targets.flatMap(date => cells.filter(c => c.id != null).map(c => ({ date, slot: c.slot, room: c.room, doctor_id: c.id })));
  if (rows.length) check(await sb.from('shifts').upsert(rows, { onConflict: 'date,slot,room' }));
  for (const c of cells.filter(c => c.id == null))
    check(await sb.from('shifts').delete().in('date', targets).eq('slot', c.slot).eq('room', c.room));
  for (const date of targets) for (const c of cells) putShift(date, c.slot, c.room, c.id);
  if (move) {
    check(await sb.from('shifts').delete().eq('date', src));
    for (const c of cells) putShift(src, c.slot, c.room, null);
  }
}

/**
 * Zamiana zmianami: lekarz A oddaje komórkę (dateA, slotA), lekarz B komórkę (dateB, slotB).
 * Gabinety zostają na swoich miejscach, zmieniają się tylko osoby. Stan bazy czytamy na świeżo
 * (grafik mógł się zmienić od złożenia wniosku), a oba wpisy zapisujemy jednym zapytaniem, czyli atomowo.
 */
export async function swapShifts(a, b) {
  const find = async ({ doctorId, date, slot }) => {
    const { data, error } = await sb.from('shifts').select('room, doctor_id').eq('date', date).eq('slot', slot).eq('doctor_id', doctorId);
    if (error) throw error;
    return data[0] ? { date, slot, room: data[0].room } : null;
  };
  const [ca, cb] = await Promise.all([find(a), find(b)]);
  if (!ca || !cb) throw new Error('Grafik zmienił się od czasu złożenia wniosku. Zamiana nie jest już możliwa.');
  check(await sb.from('shifts').upsert([{ ...ca, doctor_id: b.doctorId }, { ...cb, doctor_id: a.doctorId }], { onConflict: 'date,slot,room' }));
  putShift(ca.date, ca.slot, ca.room, b.doctorId);
  putShift(cb.date, cb.slot, cb.room, a.doctorId);
}

export async function setAbsences(doctorId, dates, type, note = null) {
  if (!dates.length) return;
  if (type == null) {
    check(await sb.from('absences').delete().eq('doctor_id', doctorId).in('date', dates));
    for (const d of dates) putAbsence(doctorId, d, null);
    return;
  }
  const rows = dates.map(date => ({ doctor_id: doctorId, date, type, note }));
  const { data, error } = await sb.from('absences').upsert(rows, { onConflict: 'doctor_id,date' }).select();
  if (error) throw error;
  for (const r of data) putAbsence(r.doctor_id, r.date, r);
}

export async function setNote(date, kind, text) {
  if (!text) check(await sb.from('day_notes').delete().eq('date', date).eq('kind', kind));
  else check(await sb.from('day_notes').upsert({ date, kind, text }, { onConflict: 'date,kind' }));
  putNote(date, kind, text);
}

export async function saveDoctor(doc) {
  const { id, ...fields } = doc; // id jest "generated always": nie można go aktualizować
  const { data, error } = id
    ? await sb.from('doctors').update(fields).eq('id', id).select().single()
    : await sb.from('doctors').insert(doc).select().single();
  if (error) throw error;
  await loadBase();
  return data;
}

export async function saveQuota(q) {
  check(await sb.from('quotas').upsert(q, { onConflict: 'doctor_id' }));
  db.quotas.set(q.doctor_id, q);
}

export async function addAdjustment(row) {
  const { data, error } = await sb.from('adjustments').insert(row).select().single();
  if (error) throw error;
  db.adjustments.push(data);
}
export async function deleteAdjustment(id) {
  check(await sb.from('adjustments').delete().eq('id', id));
  db.adjustments = db.adjustments.filter(a => a.id !== id);
}

/* ---- wnioski ---- */
export async function submitRequest({ code, doctorId, type, from, to, note }) {
  check(await sb.rpc('submit_request', { p_code: code, p_doctor: doctorId, p_type: type, p_from: from, p_to: to, p_note: note || '' }));
}
export async function submitSwapRequest({ code, doctorId, withId, give, take, note }) {
  check(await sb.rpc('submit_swap_request', { p_code: code, p_doctor: doctorId, p_with: withId,
    p_give_date: give.date, p_give_slot: give.slot, p_take_date: take.date, p_take_slot: take.slot, p_note: note || '' }));
}
export async function listRequests() {
  const { data, error } = await sb.from('requests').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return data;
}
export async function setRequestStatus(id, status) {
  check(await sb.from('requests').update({ status }).eq('id', id));
}
export async function getSetting(key) {
  const { data, error } = await sb.from('settings').select('value').eq('key', key).maybeSingle();
  if (error) throw error;
  return data?.value ?? '';
}
export async function putSetting(key, value) {
  check(await sb.from('settings').upsert({ key, value }, { onConflict: 'key' }));
}

/* ---- logowanie admina: login+hasło ---- */
const toEmail = login => `${login.trim().toLowerCase()}@${LOGIN_DOMAIN}`;
export async function signIn(login, password) {
  const { error } = await sb.auth.signInWithPassword({ email: toEmail(login), password });
  if (error) throw new Error('Nieprawidłowy login lub hasło');
}
export const signOut = () => sb.auth.signOut();
/** Zalogowany ORAZ wpisany na listę adminów w bazie (tabela admins). */
export async function isAdmin() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return false;
  const r = await sb.rpc('is_admin');
  return r.data === true;
}
// setTimeout: supabase-js nie pozwala na wywołania async wprost w tym callbacku
export const onAuth = cb => sb.auth.onAuthStateChange((_e, session) => {
  if (!session) cb(false); else setTimeout(async () => cb(await isAdmin()), 0);
});

/* ---- logika grafiku ---- */
/** Gdzie jest lekarz danego dnia: { shifts: [{slot, room}], absence } */
export function whereIs(doctorId, date) {
  const day = dayShifts(date), shifts = [];
  for (const slot of ['morning', 'afternoon'])
    day[slot].forEach((id, i) => { if (id === doctorId) shifts.push({ slot, room: i + 1 }); });
  return { shifts, absence: dayAbsences(date).get(doctorId) || null };
}

/** Zastępca: następny na liście hierarchii (cyklicznie), który tego dnia nie jest nieobecny ani nie pracuje (na żadnej zmianie). */
export function substituteFor(doctorId, date, slot) {
  const list = db.doctors.filter(d => d.active && d.hierarchy_pos != null).sort((a, b) => a.hierarchy_pos - b.hierarchy_pos);
  const i = list.findIndex(d => d.id === doctorId);
  if (i < 0) return null;
  const day = dayShifts(date);
  for (let step = 1; step < list.length; step++) {
    const c = list[(i + step) % list.length];
    if (dayAbsences(date).has(c.id)) continue;
    if (day.morning.includes(c.id) || day.afternoon.includes(c.id)) continue; // tego dnia już pracuje
    return c;
  }
  return null;
}

/** Zliczenia zmian lekarza: { [rok]: { [miesiąc]: {morning, afternoon} } } z załadowanych lat + historii. */
export function countShifts() {
  const res = new Map();
  const bump = (id, y, m, slot, n = 1) => {
    if (!res.has(id)) res.set(id, new Map());
    const ym = res.get(id);
    const key = y * 100 + m;
    if (!ym.has(key)) ym.set(key, { morning: 0, afternoon: 0 });
    ym.get(key)[slot] += n;
  };
  for (const [date, day] of db.shifts)
    for (const slot of ['morning', 'afternoon'])
      for (const id of day[slot]) if (id != null) bump(id, +date.slice(0, 4), +date.slice(5, 7), slot);
  for (const h of db.history) { bump(h.doctor_id, h.year, h.month, 'morning', h.morning); bump(h.doctor_id, h.year, h.month, 'afternoon', h.afternoon); }
  return res;
}
