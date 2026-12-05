#!/usr/bin/env python3
"""data/seed.json -> supabase_seed.sql (INSERT-y). Użycie: python3 tools/make_seed_sql.py data/seed.json supabase_seed.sql"""
import json, sys
d = json.load(open(sys.argv[1]))
q = lambda s: "'" + str(s).replace("'", "''") + "'"
did = lambda ini: f"(select id from doctors where initials={q(ini)})"
out = ["begin;", "truncate shifts, day_notes, absences, quotas, history, adjustments, requests, doctors restart identity cascade;"]
rows = [f"({q(x['initials'])},{q(x['name'])},{q(x['color_bg'])},{q(x['color_fg'])},{str(x['is_resident']).lower()},"
        f"{x['hierarchy_pos'] if x['hierarchy_pos'] else 'null'},{x['sort_order']})" for x in d['doctors']]
out.append("insert into doctors(initials,name,color_bg,color_fg,is_resident,hierarchy_pos,sort_order) values\n" + ",\n".join(rows) + ";")
def chunked(sql, items, n=400):
    for i in range(0, len(items), n):
        out.append(sql + "\n" + ",\n".join(items[i:i+n]) + ";")
chunked("insert into shifts(date,slot,room,doctor_id) values",
        [f"({q(s['date'])},{q(s['slot'])},{s['room']},{did(s['doctor'])})" for s in d['shifts']])
chunked("insert into day_notes(date,kind,text) values",
        [f"({q(n['date'])},{q(n['kind'])},{q(n['text'])})" for n in d['day_notes']])
chunked("insert into absences(doctor_id,date,type) values",
        [f"({did(a['doctor'])},{q(a['date'])},{q(a['type'])})" for a in d['absences']])
chunked("insert into quotas(doctor_id,program_morning,program_afternoon,claimed_morning,claimed_afternoon) values",
        [f"({did(x['doctor'])},{x['program_morning']},{x['program_afternoon']},{x['claimed_morning']},{x['claimed_afternoon']})" for x in d['quotas']])
chunked("insert into history(doctor_id,year,month,morning,afternoon) values",
        [f"({did(x['doctor'])},{x['year']},{x['month']},{x['morning']},{x['afternoon']})" for x in d['history']])
chunked("insert into adjustments(doctor_id,year,month,morning,afternoon,note) values",
        [f"({did(x['doctor'])},{x['year']},{x['month']},{x['morning']},{x['afternoon']},{q(x['note'])})" for x in d['adjustments']])
out.append("commit;")
open(sys.argv[2], 'w').write("\n".join(out) + "\n")
print('ok', sum(len(o) for o in out), 'bytes')
