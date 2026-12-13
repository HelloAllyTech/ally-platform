import re, os, sys, json
ROOT = sys.argv[1]
tables = {k: set(v) for k, v in json.load(open(sys.argv[2])).items()}
# migrations: CREATE TABLE and ADD COLUMN
mig = os.path.join(ROOT, 'src/database/migrations')
for f in sorted(os.listdir(mig)):
    s = open(os.path.join(mig, f), encoding='utf8').read()
    for m in re.finditer(r'CREATE TABLE (?:IF NOT EXISTS )?"?(?:public"?\."?)?([a-z0-9_]+)"?\s*\((.*?)\)\s*[`;"\']', s, re.S):
        t = m.group(1); cols = tables.setdefault(t, set())
        for line in re.split(r',\s*\n|,\s*(?=")', m.group(2)):
            cm = re.match(r'\s*"?([A-Za-z_][A-Za-z0-9_]*)"?\s+[a-zA-Z]', line)
            if cm and cm.group(1).upper() not in ('CONSTRAINT','PRIMARY','UNIQUE','FOREIGN','CHECK','EXCLUDE'):
                cols.add(cm.group(1))
    for m in re.finditer(r'ALTER TABLE (?:IF EXISTS )?(?:ONLY )?"?([a-z0-9_]+)"?((?:\s*(?:ADD|DROP|RENAME|ALTER)[^;`]*?)+)[;`]', s, re.S):
        t = m.group(1); cols = tables.setdefault(t, set())
        for am in re.finditer(r'ADD (?:COLUMN )?(?:IF NOT EXISTS )?"?([A-Za-z_][A-Za-z0-9_]*)"?', m.group(2)):
            if am.group(1).upper() not in ('CONSTRAINT','PRIMARY','UNIQUE','FOREIGN','CHECK'): cols.add(am.group(1))
        for rm in re.finditer(r'RENAME COLUMN "?([A-Za-z_][A-Za-z0-9_]*)"? TO "?([A-Za-z_][A-Za-z0-9_]*)"?', m.group(2)):
            cols.add(rm.group(2))
KW = set('select where and or on join left right inner outer full cross lateral as group order by limit offset set values returning having union all distinct not null is in exists case when then else end with using into from update delete insert natural true false any coalesce filter over partition'.split())
out = []
for d, _, fs in os.walk(os.path.join(ROOT, 'src')):
    if '/migrations' in d: continue
    for f in fs:
        if not f.endswith('.ts') or f.endswith('.spec.ts') or '/test' in d: continue
        p = os.path.join(d, f); s = open(p, encoding='utf8').read()
        for m in re.finditer(r'\.query(?:<[^>]*>)?\(\s*`((?:[^`\\]|\\.)*)`', s, re.S):
            sql = re.sub(r'\$\{[^}]*\}', ' X ', m.group(1))
            line = s[:m.start()].count('\n') + 1
            # strip string literals
            sql2 = re.sub(r"'(?:[^']|'')*'", "''", sql)
            refs = {}
            for tm in re.finditer(r'\b(?:FROM|JOIN|UPDATE|INTO)\s+"?([a-z][a-z0-9_]*)"?(?:\s+(?:AS\s+)?([a-z][a-z0-9_]*))?', sql2, re.I):
                t = tm.group(1); a = tm.group(2)
                if t not in tables: continue
                refs[t] = t
                if a and a.lower() not in KW: refs[a] = t
            if not refs: continue
            union = set().union(*[tables[t] for t in set(refs.values())])
            probs = []
            for rm in re.finditer(r'\b([a-z][a-z0-9_]*)\.("?)([A-Za-z_][A-Za-z0-9_]*)\2', sql2):
                a, q, c = rm.group(1), rm.group(2), rm.group(3)
                if a in refs:
                    if not q and c.lower() != c: probs.append(f'{a}.{c} unquoted camelCase')
                    elif c not in tables[refs[a]] and c != '*': probs.append(f'{a}.{q}{c}{q} not in {refs[a]}')
            # bare quoted identifiers not after AS / not alias.
            for qm in re.finditer(r'(?<![.\w])"([A-Za-z_][A-Za-z0-9_]*)"', sql2):
                pre = sql2[:qm.start()].rstrip()
                if re.search(r'\bAS$', pre, re.I): continue
                nxt = sql2[qm.end():qm.end()+1]
                if nxt == '.': continue
                c = qm.group(1)
                if c in refs: continue
                if c not in union: probs.append(f'"{c}" not in {sorted(set(refs.values()))}')
            # bare snake created_at/updated_at
            for bm in re.finditer(r'(?<![."\w])(created_at|updated_at)(?![\w"])', sql2):
                pre = sql2[:bm.start()].rstrip()
                if re.search(r'\bAS$', pre, re.I): continue
                if bm.group(1) not in union: probs.append(f'{bm.group(1)} not in {sorted(set(refs.values()))}')
            if probs: out.append((os.path.relpath(p, ROOT), line, sorted(set(probs))))
for p, l, pr in out: print(f'{p}:{l}: ' + '; '.join(pr))
print(len(out), 'queries flagged', file=sys.stderr)
