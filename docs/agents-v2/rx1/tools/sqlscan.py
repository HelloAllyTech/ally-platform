import re, os, sys, json
ROOT = sys.argv[1]
ent_files = []
for d, _, fs in os.walk(os.path.join(ROOT, 'src')):
    for f in fs:
        if f.endswith('.ts') and not f.endswith('.spec.ts'):
            ent_files.append(os.path.join(d, f))
tables = {}  # table -> set(cols)
base_cols = {'BaseWithoutTenantEntity': {'createdAt','updatedAt'}, 'BaseEntity': {'createdAt','updatedAt','tenant_id'}}
for p in ent_files:
    s = open(p, encoding='utf8').read()
    for m in re.finditer(r"@Entity\(\s*(?:\{\s*name:\s*)?['\"]([a-z0-9_]+)['\"][^)]*\)\s*(?:@[A-Za-z]+\([^)]*\)\s*)*export (?:abstract )?class (\w+)(?: extends (\w+))?", s):
        t, cls, base = m.group(1), m.group(2), m.group(3)
        # class body: from match end to next "\n}\n"
        body = s[m.end(): s.find('\n}\n', m.end())]
        cols = set(base_cols.get(base, set()))
        # decorators followed by property
        for dm in re.finditer(r"@(PrimaryGeneratedColumn|PrimaryColumn|Column|CreateDateColumn|UpdateDateColumn|DeleteDateColumn|JoinColumn|ManyToOne|OneToOne)\b(\((?:[^()]|\([^()]*\))*\))?\s*(?:@\w+(?:\((?:[^()]|\([^()]*\))*\))?\s*)*(\w+)[!?]?\s*:", body):
            kind, args, prop = dm.group(1), dm.group(2) or '', dm.group(3)
            nm = re.search(r"name:\s*['\"]([A-Za-z0-9_]+)['\"]", args)
            if kind in ('ManyToOne','OneToOne'):
                continue
            if kind == 'JoinColumn':
                if nm: cols.add(nm.group(1))
                continue
            cols.add(nm.group(1) if nm else prop)
        # JoinColumn on relation props
        for jm in re.finditer(r"@JoinColumn\(\s*\{\s*name:\s*['\"]([A-Za-z0-9_]+)['\"]", body):
            cols.add(jm.group(1))
        tables.setdefault(t, set()).update(cols)
json.dump({k: sorted(v) for k, v in tables.items()}, open(sys.argv[2], 'w'), indent=1)
print(len(tables), 'tables')
