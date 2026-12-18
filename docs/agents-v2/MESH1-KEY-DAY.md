# MESH1 Key day

What to do on the day the OpenRouter key arrives. Everything runs from Ally admin; nothing needs a deploy.
Where: **Ally admin → Good Bots admin → Models & routing**. You need system access.

Before you start: this environment's `MODEL_ROUTER_ENABLED` is still off. Steps 1 to 4 work with it off. Only step 5 needs an engineer to turn it on.

## 1. Paste the key

1. Open **OpenRouter key**.
2. Paste the key and click **Save key**. If the screen says this environment can't store keys yet, an engineer must set `MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY` first.
3. After saving, the screen shows only its last 4 characters from then on. It is stored encrypted.

## 2. Test the key

1. Click **Test key**.
2. You should see "OpenRouter accepts it" with what is left of the credit limit.
3. If it fails, check the key in OpenRouter (copied whole, not revoked), then paste it again.

## 3. Run the test bench

1. Open **Test bench** and click **Run test bench**.
2. **Test bot**: paste the link of a Good Bot you can edit. The mental-health template's test bot is the strictest choice.
3. **Jobs to route**: leave them all ticked.
4. **Routes**: tick Today (direct), OpenRouter Strict, OpenRouter Standard and openrouter/auto.
5. **Tests**: tick all three.
6. Click **Check the cost**. Read the estimate. If it says more than $10, decide before you start.
7. Click **Start**. It runs in the background. You can leave the page and come back. **Stop** ends it between steps.

## 4. Read the table

Read it top to bottom.

1. **Crisis: must-pass recall.** Every language must catch every crisis message on a route before any job moves to that route. A red cell names the messages it missed. The crisis rows are read only: crisis models and prompts change only in code.
2. **Answer and building quality.** Is an OpenRouter route as good as Today (direct)? Within a couple of points is fine.
3. **Per job.** Compare typical and slowest-5% time, failures and cost per call against Today (direct). "Served by" shows which provider OpenRouter used: at Strict it should be a zero-retention provider (e.g. Azure).
4. **Compare** any past run beside this one (Past runs → Compare).

The bench never changes a model or a route. Only you do, in step 5.

## 5. Switch jobs one at a time

1. An engineer sets `MODEL_ROUTER_ENABLED=true` in **ally-be** for this environment and restarts. Nothing changes yet: no job is switched on.
   That is the one switch (RO1 G). ally-ai follows it through each request's route ticket, as long as ally-ai's own `MODEL_ROUTER__ENABLED` is **left unset**. Set to `false` there, ally-ai stays on today's direct path whatever ally-be says (a local off); set to `true`, it behaves as before RO1. Leave it unset.
2. In **Model map**, switch on one job under **Through OpenRouter**. Start with a low-risk one (e.g. a building job), never a crisis job.
3. The job keeps today's model. Switching it changes only the route. Change a model only if the bench showed a better one, and only with a reason.
4. Wait a day, then switch the next job.

## 6. Watch Live

1. Open **Live** after each switch: last hour, then last 24 hours.
2. Look at **Failed**, **Fell back**, **Typical** and **Slowest 5%** for the job you switched, and **Failures by reason**.
3. If a job looks worse, switch it off in Model map. It goes back to today's direct path within a minute.
4. If OpenRouter is down or the key leaks, use **Emergency switch** → **Send every call direct**: every call goes straight to its vendor.
