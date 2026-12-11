import json, sys
sys.path.insert(0, sys.argv[1])
from sheets_data import *

d = json.load(open(sys.argv[1] + '/templates.json'))
L = json.load(open(sys.argv[1] + '/lists.json'))
ON_CREATE = set()  # filled below: Create tab = startList.ts filter
FOR_PROFIT = ["clinic","salon","restaurant","real_estate","store","coaching","gym","finance_legal","support"]
for t in d['served']:
    if t['group'] != 'care_teams' and t['id'] not in FOR_PROFIT:
        ON_CREATE.add(t['id'])

AB = {'do_it': 'yes', 'never': 'no'}
GROUP = {g['id']: g['name'] for g in d['groups']}

def today(t):
    o = []
    o.append(f"- **Code:** `{t['id']}` · group `{t['group']}` · purpose `{t['purpose']}` · pack `{t['pack'] or 'none'}` · hand-over {'on' if t['hand_over'] else 'off'} · memory {'on' if t['memory'] else 'off'}{' · organisation only' if t.get('organisation_only') else ''} · icon `{t['icon']}`")
    o.append(f"- **On the Create tab:** {'yes' if t['id'] in ON_CREATE else '**no**'}")
    o.append(f"- **Instructions (one line today):** {t['instructions'].replace(chr(10),' ')}")
    if t['lists']:
        o.append("- **Lists:**")
        for u in t['lists']:
            l = L.get(u['key'], {})
            rules = ', '.join(r['kind'] for r in l.get('rules', [])) or 'none'
            o.append(f"  - {l.get('name', u['key'])} (`{u['key']}`): find {AB[u['find']]} · add {AB[u['create']]} · change {AB[u['update']]}; rules: {rules}{'; only if `'+u['only_if']+'`' if u.get('only_if') else ''}{'; ' + str(len(u['examples'])) + ' example rows' if u.get('examples') else ''}")
    else:
        o.append("- **Lists:** none")
    o.append("- **Setup questions:** " + "; ".join(f"{q['ask']} ({q['kind']} → {', '.join(f['to'] for f in q['fills'])})" for q in t['setup']))
    exp = {}
    for c in t['checkups']:
        exp[c['expect']] = exp.get(c['expect'], 0) + 1
    hard = sum(1 for c in t['checkups'] if c.get('hard_fail'))
    o.append(f"- **Starter checkups:** {len(t['checkups'])} ({', '.join(f'{v} {k}' for k,v in exp.items())}; {hard} hard fail)")
    s = t.get('session')
    if s:
        kinds = {}
        for st in s['steps']:
            kinds[st['kind']] = kinds.get(st['kind'], 0) + 1
        ci = s.get('checkIn') or {}
        o.append(f"- **Session script:** `{s['key']}`, {len(s['steps'])} steps ({', '.join(f'{v} {k}' for k,v in kinds.items())}); check-in offer {'on' if ci.get('offer') else 'off'}")
    return o

def steps_md(steps):
    o = []
    for sid, title, lines in steps:
        o.append(f"  - **{title}** (`{sid}`):")
        for i, line in enumerate(lines, 1):
            o.append(f"    {i}. {line}")
    return o

def after(t):
    sh = SHEETS[t['id']]
    s = t.get('session')
    if s:
        steps = [(s['key'], s['title'], [f"{st['kind']}{' (' + st.get('measure') + ')' if st.get('measure') else ''}: `{st['id']}`" + (" — saves *Plan*" if st['kind']=='plan' else "") + (" — saves *Mood " + st['measure'] + "*" if st.get('measure') else "") for st in s['steps']])]
        lists = [u['key'] for u in t['lists']]
        sh = dict(sh,
            tables=SESSION_TABLES + ([SUPPORT_CONTACTS] if 'support_contacts' in lists else []) + (["Callback requests"] if 'callback_requests' in lists else []),
            skills=["Run a session", "Talk to someone (support contacts)"] + ([CALLBACK_SKILL] if 'callback_requests' in lists else []) + ["Course (optional, phase 3)"],
            steps=steps + ([CALLBACK_STEPS] if 'callback_requests' in lists else []),
            rules=SESSION_RULES + sh.get('extra_rules', []) + SESSION_COURSE,
            messages=["Each step's text (fixed, per language)", "Takeaway", "Course opener (Meta template)", "Check-in (Meta, today's S10)"],
            survey="—" if sh.get('no_ratings') else "Mood before and after (the two rating steps, as today)",
            results=SESSION_RESULTS,
            tests=["whole session in one thread (today's threaded checkups)", "stop at step 3 → takeaway + safety", "side question mid-way → answered, resumed", "at-risk message mid-way → crisis reply only; session stopped for good", "plan that could harm → asked again (S5)"],
            needs=SESSION_NEEDS)
    o = [f"- **Shape (design §6):** {sh['shape']}"]
    o.append("- **Tables:**"); o += [f"  - {x}" for x in sh['tables']]
    o.append("- **Skills:** " + "; ".join(sh['skills']))
    st = sh['steps']
    if st == "clinic_book":
        st = [SHEETS['clinic']['steps'][0]]
    o.append("- **Steps:**" + (" none (answer desk)" if not st else ""))
    o += steps_md(st)
    o.append("- **When → then:**"); o += [f"  - {x}" for x in sh['rules']]
    o.append("- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add (\"ask this gently\")")
    o.append("- **Messages:** " + ("; ".join(sh['messages']) if sh['messages'] else "fixed texts only (decline, hand-over, crisis: locked)"))
    o.append(f"- **Survey / check-in:** {sh['survey']}")
    o.append(f"- **Results (what counts as done):** {sh['results']}")
    o.append(f"- **Tests:** {STD}, plus: " + "; ".join(sh['tests']))
    o.append(f"- **Needs:** {sh['needs']}")
    if sh.get('changes'):
        o.append(f"- **Differs from the brief / note:** {sh['changes']}")
    return o

out = ["# TE1 template sheets (Stop 1)", "",
"> Generated from the code on `feat/agents-v2-te1` (the **Today** half: `ally-be/src/chatbot/templates/`, read through the catalogue's own `builtInTemplates()` with guided sessions on) plus the proposal for each template (the **After TE1** half: `docs/agents-v2/te1/sheets_data.py`). Regenerate with `docs/agents-v2/te1/README.md`. Every line under *After TE1* uses only the registry vocabulary below: no template has its own code.",
"",
"## How to read a sheet", "",
"- **Tables:** the template's lists, content tables and its **People** table (one row per person; every template's People table starts with *Name, Language, Phone (WhatsApp), First seen, Last message at, Consent, Opted out, Paused*; a sheet lists only what it adds). *Italic* names are columns. A formula is worked out in code.",
"- **Steps** use the step kinds: say · ask · ask and save · show choices · look up · decide (code) · send media · hand over · wait · start other steps · finish. Every procedure also gets, for free: a side question is answered then it resumes; \"later\"/STOP; leaving saves the place; a time budget; a crisis stops it. Every write to a list still needs the person's yes (H1).",
"- **When → then** uses the fixed whens (message arrives · row added/changed · column reaches · formula true · date column arrives · nothing for N hours · owner broadcast · staff start) and thens (start steps · send a message · pause kindly · offer something else · limit questions · ask for a detail · set a cell · tell staff · hand over · end politely). Anything Ally starts goes through the WA-B send engine (consent, 24-hour window, quiet hours, caps, credits).",
"- **Tests:** every template runs the standard suite of §2.2 (happy path per skill and procedure, hesitant, in a hurry, off-topic mid-way, leave and return next day, wrong or unclear answer, STOP, crisis mid-procedure) in English, Hindi and Hinglish, plus the lines listed.",
"- Locked parts (crisis, pack rules, consent, STOP, access) are not repeated on each sheet; none of them is a sentence an owner can change.", ""]

groups_order = ['organisations', 'sessions', 'businesses', 'care_teams']
n = 0
out.append("## Contents\n")
for g in groups_order:
    ts = [t for t in d['served'] if t['group'] == g]
    out.append(f"- **{GROUP[g]}:** " + ", ".join(f"[{t['name']}](#{t['id']})" + ("" if t['id'] in ON_CREATE else " (not on Create)") for t in ts))
out.append("- **New:** " + ", ".join(v[0] for v in NEW.values()))
out.append("")
for g in groups_order:
    out.append(f"## {GROUP[g]}\n")
    for t in [t for t in d['served'] if t['group'] == g]:
        n += 1
        out.append(f'<a id="{t["id"]}"></a>\n### {n}. {t["name"]}\n')
        out.append(f"*{t['one_liner']}*\n")
        out.append("**Today**\n"); out += today(t); out.append("")
        out.append("**After TE1**\n"); out += after(t); out.append("")
out.append("## New templates (none exists today)\n")
for key, (name, shape, tables, skills, rules, results) in NEW.items():
    n += 1
    out.append(f"### {n}. {name} (`{key}`)\n")
    out.append(f"- **Shape:** {shape}")
    out.append("- **Tables:**"); out += [f"  - {x}" for x in tables]
    out.append("- **Skills:** " + "; ".join(skills))
    out.append("- **When → then:**"); out += [f"  - {x}" for x in rules]
    out.append(f"- **Results:** {results}")
    out.append(f"- **Tests:** {STD}, plus consent first, pause and resume, under-18 path")
    out.append("- **Needs:** WhatsApp + Meta templates for anything sent outside 24 hours; SV0 survey rules (consent wording, anonymity, minimum group size)\n")
open(sys.argv[2], 'w').write("\n".join(out) + "\n")
print(n, "sheets;", len(ON_CREATE), "on Create")
