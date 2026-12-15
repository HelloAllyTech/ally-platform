# MESH2 notes: wallet, caps, usage report, the builder's own key and AI settings

Brief: `chunk-mesh2.md`. Step 0: `MESH2-STEP0.md`. Plan: `MODEL-MESH-PLAN.md`.

Started from `origin/master` @ `4112eb3e8` (15 Dec 2026), with MESH1 in it.

## Decisions

### 15 Dec 2026: Step 0 approved by Shehbaz

1. **Crisis and safety checks always run on Ally's key, paid by Ally**, whatever the builder's key. That covers the three crisis jobs, `output-screen`, `apply-safety-judge` and `safety-rule-judge`.
2. **The own-key option is hidden** wherever `MODEL_ROUTER_ENABLED` is off.
3. **Voice notes and embeddings are taken from credits**, like WhatsApp fees, and shown as "Voice and search" in usage. An own key covers model calls only; the own-key card says so.
4. **ally-be's uncharged calls are charged** behind the switch: exact answers, output screen, practice, knowledge conflict and campaign drafts. The output screen and crisis are never refused for money.
5. **The budget pot stays exactly as it is.** The monthly cap is a separate, optional limit.
6. **Dollars, as Credits shows today.** The currency lives in one place so ₹ can be added later.
7. **The §7 defaults are approved.**
8. **Fix the OpenRouter overcharge and add the shared call id** as planned.
9. **The production query** (`mesh2/prod-readonly.sql`): Shehbaz runs it. Don't wait on it. Use a placeholder ceiling hint and flag it.
