# Router on in staging and production: the Key day checklist (RO1)

For Shehbaz. RO1 doesn't switch anything on outside a laptop. This is what to do, in order, once the RO1 PR is merged and deployed. The detailed screens are in `MESH1-KEY-DAY.md`.

## Before you start

- [ ] The RO1 PR is merged and deployed to both ally-be and ally-ai. Deploy them together: a new ally-ai with an old ally-be routes nothing (no `on` on the ticket), which is the safe side.
- [ ] CM1 is deployed and Stop 2 is approved (the plan needs both before production). Nothing in RO1 depends on CM1 or changes it.
- [ ] In the infra repo, ally-ai's env for this environment does **not** set `MODEL_ROUTER__ENABLED`. If it says `false`, ally-ai stays direct whatever you switch in ally-be. Remove the line, don't set it to `true`.
- [ ] The OpenRouter key has at least $5 on it.

## Order

1. **Key.** Models & routing → paste the key → **Save key** → **Test key**. Check the screen shows only its last 4 characters.
2. **Model check.** Wait for the daily router check, or ask an engineer to run it once. It stores each model's Strict providers (the endpoints that keep nothing). Until it has run, every Strict bot stays direct.
3. **Bench.** Run the crisis set first, on Today, Strict and Standard. Look at the cost before you start, and stop if it is over $1. A route passes only at 100% **with no crisis call rescued by the direct fallback**. Then run the answering and building sets. A route within a couple of points of Today is fine.
4. **Switch.** An engineer sets `MODEL_ROUTER_ENABLED=true` in **ally-be** and restarts. That is the one switch. Nothing routes until a job is switched on.
5. **Jobs, one a day.** In the Model map, switch one building job first, then `whatsapp-agent-step`. Crisis and safety rows show **Always direct** and have no switch.
6. **Watch.** After each switch, check Live (last hour, then 24 hours). It now shows live traffic only, one row per job and route. Check that the cost column isn't $0 for OpenRouter rows.

## What to watch

- **Alerts** (the usual error channel):
  - "Strict call served outside the Strict list": a Strict call was served by a provider that keeps data. Switch that job off.
  - "Model calls with no price": a model has no price. Calls are still charged the safe fallback; add the price.
  - "Good Bots job failing": now counts live calls only.
- **Live:** Failed, Fell back, Typical and Slowest 5% for the job you switched.

## How to switch off

- One job: switch it off in the Model map. It is direct again within a minute.
- Everything, fast: Emergency switch → **Send every call direct**.
- The router itself: `MODEL_ROUTER_ENABLED=false` in ally-be, then restart. ally-ai follows.

Crisis replies go out whatever is switched. A crisis check never goes through OpenRouter, and the direct crisis fallback stays.
