"""Summarise chapter_prototype.py output as markdown. Usage: python3 score_chapters.py raw.json"""

import json
import sys
from itertools import combinations


def norm(t):
    return " ".join(t.lower().split())


def jacc(a, b):
    a, b = {norm(x) for x in a}, {norm(x) for x in b}
    return len(a & b) / len(a | b) if a | b else 1.0


def rand_index(r1, r2, n):
    def lab(r):
        m = {}
        for i, ch in enumerate(r["chapters"]):
            for p in ch["passages"]:
                m.setdefault(p, i)
        return m
    l1, l2 = lab(r1), lab(r2)
    pairs = list(combinations(range(n), 2))
    if not pairs:
        return 1.0
    agree = sum((l1.get(a) == l1.get(b)) == (l2.get(a) == l2.get(b)) for a, b in pairs)
    return agree / len(pairs)


def main():
    d = json.load(open(sys.argv[1]))
    A, B, C, R = d["A"], d["B"], d["C"], d["C_rerun"]
    print("# Chaptering prototype results\n")
    print("Model gpt-4o-mini, temperature 0, one call per document. Runs: A alone, B = A repeated, "
          "C = added one by one to one growing book, then documents 1 and 2 re-chaptered against the full book.\n")
    print("| Doc | Passages | Lang (script) | Lang (model) | Chapters A | Titles A=B | Grouping A~B (Rand) | Coverage A (missing / duplicated) | Masked before model | Regex PII left in prompt | Titles in doc script | Descriptions one sentence |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    tok_in = tok_out = 0
    for a, b in zip(A, B):
        n = a["n_passages"]
        cov = "ok" if a["coverage_ok"] else f"{len(a['missing'])} / {len(a['duplicated'])}"
        one = sum(a["desc_one_sentence"])
        print(f"| {a['key']} | {n} | {a['script_language']} | {a['model_language']} | {len(a['chapters'])} | "
              f"{jacc([c['title'] for c in a['chapters']], [c['title'] for c in b['chapters']]):.2f} | "
              f"{rand_index(a, b, n):.2f} | {cov} | {a['mask_counts'] or '-'} | {len(a['prompt_residual_pii'])} | "
              f"{'yes' if a['title_script_ok'] else 'NO'} | {one}/{len(a['chapters'])} |")
    for run in (A, B, C, R):
        for r in run:
            tok_in += r["usage"]["in"]
            tok_out += r["usage"]["out"]
    runs = len(A) + len(B) + len(C) + len(R)
    print(f"\nTokens over all {runs} calls: {tok_in} in, {tok_out} out "
          f"(mean {tok_in // runs} in / {tok_out // runs} out per document).\n")

    print("## Coverage failures (model output, before any repair)\n")
    for run_name, run in (("A", A), ("B", B), ("C", C)):
        bad = [r for r in run if not r["coverage_ok"]]
        print(f"- Run {run_name}: {len(bad)}/{len(run)} documents had a passage missing or in two chapters; "
              f"passages missing in total {sum(len(r['missing']) for r in bad)} of {sum(r['n_passages'] for r in run)}, "
              f"duplicated {sum(len(r['duplicated']) for r in bad)}.")
    print()

    print("## Privacy checks\n")
    for r in A + B + C + R:
        if r["prompt_residual_pii"] or r["output_residual_pii"] or r["planted_in_output"] or r["placeholder_in_output"]:
            print(f"- {r['key']}: prompt residual {r['prompt_residual_pii']}, output residual {r['output_residual_pii']}, "
                  f"planted in output {r['planted_in_output']}, placeholder in output {r['placeholder_in_output']}")
    planted = [r for r in A if r["key"] == "pdf-planted-pii"][0]
    print(f"- Planted document: values still in the prompt after masking: {planted['planted_in_prompt']} "
          "(names: the regex patterns do not cover names).")
    print(f"- Across all {runs} calls, regex-pattern personal data left in a prompt: "
          f"{sum(len(r['prompt_residual_pii']) for r in A + B + C + R)}; in a title or description: "
          f"{sum(len(r['output_residual_pii']) for r in A + B + C + R)}; planted values in an output: "
          f"{sum(len(r['planted_in_output']) for r in A + B + C + R)}.\n")

    print("## Stability as the book grows (run C)\n")
    for i, rr in enumerate(R):
        first = [c["title"] for c in C[i]["chapters"]]
        again = [c["title"] for c in rr["chapters"]]
        kept = len({norm(t) for t in first} & {norm(t) for t in again})
        print(f"- {rr['key']}: first pass {first}; after all 10 documents {again}; titles kept {kept}/{len(first)}.")
    reused = sum(1 for i, r in enumerate(C) for c in r["chapters"]
                 if any(norm(c["title"]) == norm(x["title"]) for prev in C[:i] for x in prev["chapters"]))
    print(f"- Titles reused from an earlier document while the book grew: {reused}. Book size after 10 documents: {len(d['book'])} chapters.\n")

    print("## Chapters and descriptions, run A\n")
    for r in A:
        print(f"### {r['key']}\n")
        for c in r["chapters"]:
            print(f"- **{c['title']}** ({len(c['passages'])}): {c['description']}")
        print()


main()
