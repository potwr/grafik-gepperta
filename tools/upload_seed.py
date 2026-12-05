#!/usr/bin/env python3
"""Wgrywa data/seed.json do Supabase przez REST. Użycie: upload_seed.py URL ANON_KEY data/seed.json"""
import json, sys, urllib.request
url, key, path = sys.argv[1:4]
d = json.load(open(path))

def post(table, rows, ret=False):
    for i in range(0, len(rows), 500):
        req = urllib.request.Request(f"{url}/rest/v1/{table}", data=json.dumps(rows[i:i+500]).encode(), method='POST',
            headers={'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
                     'Prefer': 'return=representation' if ret else 'return=minimal'})
        with urllib.request.urlopen(req) as r:
            if ret: return json.load(r)

docs = post('doctors', d['doctors'], ret=True)
ids = {x['initials']: x['id'] for x in docs}
post('shifts', [{'date': s['date'], 'slot': s['slot'], 'room': s['room'], 'doctor_id': ids[s['doctor']]} for s in d['shifts']])
post('day_notes', d['day_notes'])
post('absences', [{'doctor_id': ids[a['doctor']], 'date': a['date'], 'type': a['type']} for a in d['absences']])
post('quotas', [{'doctor_id': ids[q['doctor']], **{k: v for k, v in q.items() if k != 'doctor'}} for q in d['quotas']])
post('history', [{'doctor_id': ids[h['doctor']], **{k: v for k, v in h.items() if k != 'doctor'}} for h in d['history']])
post('adjustments', [{'doctor_id': ids[h['doctor']], **{k: v for k, v in h.items() if k != 'doctor'}} for h in d['adjustments']])
print('wgrano', {k: len(v) for k, v in d.items() if isinstance(v, list)})
