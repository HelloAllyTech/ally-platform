# TE1 working files

- `screens/`: what an owner sees today on the Create tab and after setting up the Helpline template (Stop 1, own stack).
- `sheets_data.py`: the "After TE1" half of each template sheet.
- `gen.py`: builds `docs/agents-v2/TE1-TEMPLATE-SHEETS.md` from the code and `sheets_data.py`.

Regenerate the sheets:

```bash
cd ally-be
# dump what the catalogue serves (guided sessions on) and every list definition
cat > src/__te1_dump.ts <<'TS'
import { builtInTemplates } from './bot-draft/templates/template-registry.service';
import { TEMPLATES, TEMPLATE_GROUPS } from './chatbot/templates/templates';
import { TEMPLATE_LISTS } from './chatbot/templates/template-lists';
import { READY_MADE } from './chatbot/lists/ready-made-lists';
process.stdout.write(JSON.stringify({ groups: TEMPLATE_GROUPS, served: builtInTemplates(), v1Count: TEMPLATES.length, templateLists: TEMPLATE_LISTS, readyMade: READY_MADE }));
TS
OUT=$(mktemp -d)
npx ts-node --transpile-only src/__te1_dump.ts > $OUT/templates.json && rm src/__te1_dump.ts
python3 -c "import json,sys;d=json.load(open(sys.argv[1]+'/templates.json'));L={l['key']:l for l in d['templateLists']};[L.setdefault(l['key'],l) for p in d['readyMade'] for l in p['lists']];json.dump(L,open(sys.argv[1]+'/lists.json','w'))" $OUT
cp ../docs/agents-v2/te1/sheets_data.py $OUT/
python3 ../docs/agents-v2/te1/gen.py $OUT ../docs/agents-v2/TE1-TEMPLATE-SHEETS.md
```
