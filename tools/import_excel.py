#!/usr/bin/env python3
"""Czyta stary Excel (tylko stdlib) i zapisuje data/seed.json.

Użycie: python3 tools/import_excel.py "<ścieżka do Grafik Gepperta.xlsx>" data/seed.json
"""
import json, re, sys, zipfile, datetime
import xml.etree.ElementTree as ET

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
M = '{%s}' % NS['m']
MONTHS = ['STYCZEŃ', 'LUTY', 'MARZEC', 'KWIECIEŃ', 'MAJ', 'CZERWIEC', 'LIPIEC',
          'SIERPIEŃ', 'WRZESIEŃ', 'PAŹDZIERNIK', 'LISTOPAD', 'GRUDZIEŃ']
LEFT_STARTS = [3, 8, 13, 18, 23, 28, 30]    # C H M R W AB AD
RIGHT_STARTS = [33, 38, 43, 48, 53, 58, 60]  # AG AL AQ AV BA BF BH
HIERARCHY = ['MS', 'AO', 'AP', 'PZ', 'JD', 'RI', 'YM', 'AK']  # z obrazka
RESIDENTS_NOT_IN_LIST = ['NR1', 'NR2']  # nowi rezydenci (placeholdery)


def col_num(letters):
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n


def col_name(n):
    s = ''
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


class Book:
    def __init__(self, path):
        self.z = zipfile.ZipFile(path)
        root = ET.fromstring(self.z.read('xl/sharedStrings.xml'))
        self.ss = [''.join(t.text or '' for t in si.iter(M + 't')) for si in root.findall('m:si', NS)]
        wb = ET.fromstring(self.z.read('xl/workbook.xml'))
        rels = ET.fromstring(self.z.read('xl/_rels/workbook.xml.rels'))
        rid = {r.get('Id'): r.get('Target') for r in rels}
        self.sheets = {}
        for s in wb.find('m:sheets', NS):
            t = rid[s.get('{%s}id' % NS['r'])]
            self.sheets[s.get('name')] = 'xl/' + t.lstrip('/').replace('xl/', '')

    def grid(self, name):
        """-> dict[(row, col)] = tekst (tylko komórki z wartością)."""
        root = ET.fromstring(self.z.read(self.sheets[name]))
        g = {}
        for c in root.iter(M + 'c'):
            v = c.find('m:v', NS)
            if v is None or v.text is None:
                continue
            m = re.match(r'([A-Z]+)(\d+)', c.get('r'))
            val = self.ss[int(v.text)] if c.get('t') == 's' else v.text
            val = val.replace('\n', ' ').strip()
            if val != '':
                g[(int(m.group(2)), col_num(m.group(1)))] = val
        return g


def parse_blocks(g, year):
    """Przechodzi po tygodniach arkusza. Zwraca listę dni:
    {date, cells: {offset: (row_type, text)}} z wierszami rano/popołudnie/komentarz/blokada."""
    month_rows = {0: [], 1: []}  # blok lewy/prawy: [(row, month)]
    for (r, c), v in g.items():
        if v in MONTHS and c in (3, 33):
            month_rows[0 if c == 3 else 1].append((r, MONTHS.index(v) + 1))
    for k in month_rows:
        month_rows[k].sort()
    days = []
    rano_rows = sorted({r for (r, c), v in g.items() if c in (2, 32) and v == 'RANO'})
    for r in rano_rows:
        if True:
            date_row = r - 1
            for blk, starts in ((0, LEFT_STARTS), (1, RIGHT_STARTS)):
                months = [m for (mr, m) in month_rows[blk] if mr < r]
                if not months:
                    continue
                month = months[-1]
                for i, st in enumerate(starts):
                    d = g.get((date_row, st))
                    if not d or not re.fullmatch(r'\d+', d):
                        continue
                    width = 3 if i < 5 else 2
                    cells = []
                    for off in range(width):
                        cells.append({
                            'morning': g.get((r, st + off)),
                            'afternoon': g.get((r + 1, st + off)),
                            'third': g.get((r + 2, st + off)),
                        })
                    days.append({'date': datetime.date(year, month, int(d)), 'cells': cells})
    return days


def main(xlsx, out):
    b = Book(xlsx)
    src = b.grid('SOURCES')
    doctors = []
    r = 5
    while (r, 2) in src:
        ini = src[(r, 2)]
        doctors.append({'initials': ini, 'name': src.get((r, 3), ini),
                        'color_bg': '#' + src.get((r, 4), 'EEEEEE'),
                        'color_fg': '#' + src.get((r, 5), '000000'),
                        'is_resident': ini in HIERARCHY or ini in RESIDENTS_NOT_IN_LIST,
                        'hierarchy_pos': HIERARCHY.index(ini) + 1 if ini in HIERARCHY else None,
                        'sort_order': r - 4})
        r += 1
    ini_set = {d['initials'] for d in doctors}
    statuses = []
    r = 9
    while (r, 7) in src and r < 20:
        statuses.append(src[(r, 7)].strip())
        r += 1

    shifts, notes, absences = [], [], []
    for year in (2026, 2027):
        g = b.grid(f'GRAFIK {year}')
        for day in parse_blocks(g, year):
            ds = day['date'].isoformat()
            label, comment = [], []
            for room_idx, cell in enumerate(day['cells'], start=1):
                for slot in ('morning', 'afternoon'):
                    v = cell[slot]
                    if not v:
                        continue
                    if v in ini_set:
                        shifts.append({'date': ds, 'slot': slot, 'room': room_idx, 'doctor': v})
                    else:
                        label.append(v)
                if cell['third']:
                    comment.append(cell['third'])
            if label:
                notes.append({'date': ds, 'kind': 'holiday', 'text': ' '.join(dict.fromkeys(label))})
            if comment:
                notes.append({'date': ds, 'kind': 'comment', 'text': ' '.join(comment)})

        for d in doctors:
            name = f"{d['initials']} {year}"
            if name not in b.sheets:
                continue
            for day in parse_blocks(b.grid(name), year):
                v = (day['cells'][0]['third'] or '').strip()
                if v and v != 'BLOKADA' and not v.isdigit():
                    absences.append({'date': day['date'].isoformat(), 'doctor': d['initials'], 'type': v})

    # PODSUMOWANIE: program, "do odbioru", historia 2024/2025, korekty miesięczne
    p = b.grid('PODSUMOWANIE')
    quotas, history, adjustments = [], [], []
    starts = {}
    for (rr, cc), v in p.items():
        if rr == 4 and v in ini_set and cc >= 6:
            starts[v] = cc
    num = lambda x: int(float(x)) if x not in (None, '') else 0
    for ini, c0 in starts.items():
        quotas.append({'doctor': ini,
                       'program_morning': num(p.get((6, c0))), 'program_afternoon': num(p.get((6, c0 + 1))),
                       'claimed_morning': num(p.get((9, c0))), 'claimed_afternoon': num(p.get((9, c0 + 1)))})
        for year, first in ((2026, 23), (2025, 36)):
            for mi in range(12):
                row = first + mi
                m_, a_, k_ = (num(p.get((row, c0))), num(p.get((row, c0 + 1))), num(p.get((row, c0 + 2))))
                if year == 2025 and (m_ or a_):
                    history.append({'doctor': ini, 'year': 2025, 'month': mi + 1, 'morning': m_, 'afternoon': a_})
                if k_:
                    adjustments.append({'doctor': ini, 'year': year, 'month': mi + 1, 'morning': k_, 'afternoon': 0,
                                        'note': 'korekta z Excela'})
        h24m, h24a = num(p.get((49, c0))), num(p.get((49, c0 + 1)))
        if h24m or h24a:
            history.append({'doctor': ini, 'year': 2024, 'month': 12, 'morning': h24m, 'afternoon': h24a})

    json.dump({'doctors': doctors, 'statuses': statuses, 'shifts': shifts, 'day_notes': notes,
               'absences': absences, 'quotas': quotas, 'history': history, 'adjustments': adjustments},
              open(out, 'w'), ensure_ascii=False, indent=1)
    print({k: len(v) for k, v in
           dict(doctors=doctors, shifts=shifts, notes=notes, absences=absences, quotas=quotas,
                history=history, adjustments=adjustments).items()})


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
