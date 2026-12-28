# The analyze sandbox (AF3-X)

The Copilot's `analyze` tool runs Python that a model wrote, over a builder's own records. This
page covers what the sandbox is, how to run it on a laptop and in CI, and the plan for the
servers. Stop 1 (23 Dec 2026) picked **an Incus container on our servers**; Docker runs the same
image with the same limits locally and in CI. The comparison is in `SANDBOX-CHOICE.md`.

## What goes in and what comes out

1. **Ally's code reads the data.** For the run's bot it reads conversations, replies, guided
   sessions, usage (the bot's creator only) and one table per list, plus any spreadsheet the person
   uploaded. It never reads message text, summaries or contact details. Code:
   `ally-be/src/copilot-core/analyze/analyze-datasets.service.ts` and `uploads.ts`.
2. **Ally's code masks it.** Names, phones, emails and IDs become stable tokens (`PERSON_…`,
   `PHONE_…`, `EMAIL_…`, `ID_…`), and free text becomes `TEXT_…`. The tokens come from an HMAC keyed
   per org, so the same person has the same token within one org and a different one in another.
   Kept columns are scanned again for anything that looks like a phone, email or ID. Masking:
   `masking.ts`, with its test in `test/masking.spec.ts`.
3. **The sandbox runs the code** over masked CSV files, sent as JSON on stdin. Nothing is mounted,
   and there is no network. Code can hand back only what it gives to `out`: named numbers, tables
   (500 rows at most) and charts (an SVG plus the rows behind it). Runner: `ally-be/sandbox/analyze/`.
4. **Ally's code checks what came back** (names, sizes, shapes) and cleans each SVG (no scripts,
   event handlers or outside links). Every run has a receipt: the code's hash, each input's row
   count and hash, the outputs' names, the runtime and the time. It comes back with the tool's
   answer; Part C's action log keeps it.
5. **Numbers in the answer come from the outputs, by code.** The model writes `{{name}}`, and the
   relay fills it in. A fact with any other figure that neither the outputs nor the builder's own
   message hold is not said.
6. **The model never sees an unmasked value or an SVG.** A chart waits in Redis (30 minutes) for the
   panel. An output table's rows, with the org's tokens put back, wait in Redis (30 minutes) only so
   an import card can show and write them. Uploaded spreadsheets wait in Redis for two hours.

## Limits

| What | Limit | Where it is set |
|---|---|---|
| Network | none | Docker `--network none`; Incus: no NIC |
| Root filesystem | read-only (Docker); a 256 MiB disk owned by root (Incus) | flags / instance spec |
| User | 65534 (nobody), no capabilities, no new privileges | image, flags, instance spec |
| Memory | 512 MiB, no swap (400 MB address space for the code) | flags / spec, runner rlimit |
| CPU | 1 core, 12 s CPU, 15 s wall in the runner, 30 s for the whole run | flags, runner, `analyze-runtime.ts` |
| Processes | 64 (16 for the code) | `--pids-limit` / `limits.processes`, runner rlimit |
| Files written | 8 MB each; outputs 2 MB in all; the answer 4 MiB | runner rlimits, `MAX_RESULT_BYTES` |
| Runs at once | 2 per backend | `MAX_PARALLEL` |
| Code | 8,000 characters | `MAX_CODE_CHARS` |
| Input | 50,000 rows in all, 20,000 per dataset | `MAX_INPUT_ROWS`, `DATASET_ROW_CAP` |
| Lifetime | one run: a fresh container each time, removed after | `--rm` / ephemeral instance |

## On a laptop

```bash
cd ally-be
docker build -t ally-analyze-sandbox:1 sandbox/analyze   # once, and after the image changes
npm run start:dev                                       # ANALYZE_RUNTIME defaults to docker off production
```

Environment (ally-be):

| Variable | Meaning |
|---|---|
| `ANALYZE_RUNTIME` | `docker`, `incus` or `off`. Default: `docker`, and `off` when `NODE_ENV=production`. |
| `ANALYZE_IMAGE` | The Docker image, default `ally-analyze-sandbox:1`. |
| `ANALYZE_MASK_SECRET` | The masking key. Falls back to the PHI key, then the JWT secret. Set it on servers. |

With the runtime off, `analyze` answers that it is off, and the Copilot says so.

## Tests

```bash
cd ally-be
npx jest src/copilot-core/analyze                        # unit tests: masking, receipts, binding, import
ANALYZE_E2E=1 npx jest src/copilot-core/analyze          # + the hostile suite against the real image
ANALYZE_E2E=1 ANALYZE_E2E_INCUS_LIKE=1 npx jest src/copilot-core/analyze/test/analyze-hostile.spec.ts
```

The hostile suite tries: the network (a connection, DNS, the cloud metadata address), reading
`/etc/shadow`, writing to the runner and `/usr`, a setuid binary, looking for host mounts, a fork
bomb, a memory bomb, a 200 MB file, a print flood, too many tables, a busy loop, a long sleep, and
reading another run's files. Each must be refused or killed, and none may hand back a number.

**CI:** the `Sandbox (hostile code)` job in `.github/workflows/test-ally-be.yml` builds the image
and runs the suite twice: with Docker's flags, and with the Incus-like ones (no read-only root, no
tmpfs).

## On the servers: a plan for Shehbaz (nothing here has been done)

AF3 never touches a server. When the sandbox goes live, these are the steps, in order.

1. **An Incus project for the sandbox only**, named `sandbox`, with its own storage pool, also named
   `sandbox`:
   - `restricted=true`
   - `restricted.containers.privilege=unprivileged`
   - `restricted.containers.nesting=block`
   - `restricted.devices.nic=block`
   - `restricted.devices.disk=managed`
   - `restricted.idmap.uid` and `restricted.idmap.gid` unset
   - `limits.instances` set to a small number (for example 8)
   - `features.images=true` and `features.profiles=true`, so nothing is shared with the default
     project
2. **A restricted TLS client for ally-be**, trusted for the `sandbox` project only
   (`incus config trust add-certificate … --restricted --projects sandbox`). Its certificate and key
   go to ally-be's environment as base64 in Ansible Vault: `ANALYZE_INCUS_CERT`, `ANALYZE_INCUS_KEY`
   and, if the server's certificate is self-signed, `ANALYZE_INCUS_CA`.
3. **The image.** Build `ally-be/sandbox/analyze/Dockerfile` in CI and push it to the registry. On
   the Incus host, import it as an OCI image into the `sandbox` project under the alias
   `ally-analyze-1` (`ANALYZE_INCUS_IMAGE` to change it). Bump the alias with every image change, so
   a run never starts on a half-replaced image.
4. **ally-be's environment:** `ANALYZE_RUNTIME=incus`, `ANALYZE_INCUS_URL` (the host's API on the
   private network, never public), `ANALYZE_INCUS_PROJECT=sandbox`, and `ANALYZE_MASK_SECRET` (new,
   in the Vault).
5. **Check it before turning it on:** run the hostile suite against the real host from a machine on
   the VPN, by pointing a test runtime at it (or by running the same probes as `analyze` calls with a
   test bot), and check that `incus list --project sandbox` is empty after each run.

### How the Incus container differs from Docker

- **The root disk is writable** (256 MiB, owned by root). The code runs as 65534 and can write only
  to `/work` and `/tmp`, which are world-writable with the sticky bit. Docker's root is read-only,
  with `/work` and `/tmp` on tmpfs.
- **No tmpfs:** files are written to the instance's own disk, which is removed with the instance
  (ephemeral, force-stopped after every run).
- **The input arrives by file push** (`/work/request.json`, owner 65534, mode 0400) and runs by
  `exec`, whose output is recorded and read back. Docker uses stdin and stdout.
- **The limits are the instance's own** (`limits.*`) plus the runner's rlimits, which are the same in
  both.

The CI job's Incus-like pass runs with Docker but without the read-only root and the tmpfs, which is
the closest a runner gets to the Incus container.
