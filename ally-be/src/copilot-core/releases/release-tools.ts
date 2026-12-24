import { HttpException, HttpStatus } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  CREDITS_REQUIRED,
  creditsRequired,
} from 'src/bot-draft/working-copy/credits-gate';
import type { CopilotRunClaims } from '../gateway/copilot-run-token.service';
import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import type {
  ScreenPart,
  ScreenRead,
  ScreenTool,
} from '../gateway/screen-tools/screen-tool';
import { dayText } from '../reports/report-schedule';
import { type CopilotTextLanguage, copilotText } from '../texts/copilot-texts';
import type { ReleaseRow } from './release.service';

/**
 * AF3-L (chunk-af3 §3 AF3-L; TEXTS-AF3 §6–7): the Copilot's release tools.
 * - `check_changes` (look) starts the behaviour diff; its card is posted here when it's done.
 * - `my_releases` (look) lists the releases, the live one marked.
 * - `publish_changes` (card) publishes the waiting changes, only after a diff for exactly them
 *   with no safety check failed (the Publish gate checks again; there is no override).
 * - `roll_back` (card) goes back to an earlier release in one step and checks it answers exactly
 *   as that release did.
 */
export const RELEASE_LOOK_TOOLS = ['check_changes', 'my_releases'] as const;

const PART: ScreenPart = {
  key: 'releases',
  kind: 'bot_releases',
  label: 'Releases',
};

const off = { ok: false, refused: 'Releases are not on here.' };

/** A line for the relay: a fixed text and its values, rendered in the person's language. */
const item = (text_id: string, values: Record<string, unknown> = {}) => ({
  text_id,
  values,
});

const LANGUAGES: readonly string[] = ['en', 'hi', 'hinglish', 'mr'];
const langOf = (args: Record<string, any>): CopilotTextLanguage =>
  LANGUAGES.includes(args?.language) ? args.language : 'en';

/** "24 Dec, 14:05" in India's time. */
function whenText(d: Date): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${dayText(d)}, ${hh}:${mm}`;
}

/** RL-2's {what}, made by code from the release's changes (COPY: needs approval beyond English). */
function whatOf(r: ReleaseRow): string {
  if (r.rollsBackTo) return `back to #${r.rollsBackTo}`;
  if (r.number === 1) return 'as it was when releases began';
  return r.changed.length ? r.changed.join(', ') : 'no change people see';
}

async function botName(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
  try {
    return await deps.releases!.botName(claims.chatbotId);
  } catch {
    return '';
  }
}

export async function checkChangesTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  await deps.access.assertMember(claims.chatbotId, claims.userId);
  if (!deps.releases) return off;
  const lang = langOf(args);
  const bot = await botName(deps, claims);
  const started = await deps.releases.startDiff(
    claims.chatbotId,
    claims.userId,
    lang,
  );
  if ('notLive' in started)
    return {
      ok: false,
      refused:
        'This bot isn’t live yet, so your changes already apply as you make them.',
    };
  if ('nothing' in started)
    return { ok: true, items: [item('BD-15', { bot })] };
  if ('capped' in started) return { ok: true, items: [item('BD-9')] };
  if ('running' in started)
    return { ok: true, running: true, items: [item('BD-13')] };
  if ('fresh' in started) {
    // Already checked: the result again, in its own texts. Publish can go ahead.
    const r = started.result;
    if (!r.golden.changed && !r.topics.changed && !r.safety.regressed)
      return { ok: true, fresh: true, items: [item('BD-7')] };
    return {
      ok: true,
      fresh: true,
      items: [
        item('BD-2', { changed: r.golden.changed, total: r.golden.total }),
        r.safety.regressed
          ? item('BD-4', { probe: r.safety.probe ?? '' })
          : item('BD-3', { n: r.safety.checks }),
        item('BD-5', { changed: r.topics.changed, total: r.topics.total }),
      ],
    };
  }
  return { ok: true, started: true, items: [item('BD-12', { bot })] };
}

export async function myReleasesTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  await deps.access.assertMember(claims.chatbotId, claims.userId);
  if (!deps.releases) return off;
  const lang = langOf(args);
  const bot = await botName(deps, claims);
  await deps.releases.ensureBaseline(claims.chatbotId);
  const rows = await deps.releases.list(claims.chatbotId, 10);
  if (rows.length <= 1)
    return { ok: true, total: rows.length, items: [item('RL-7', { bot })] };
  const names = await deps.releases.publisherNames(
    rows.map((r) => r.publishedBy).filter((n): n is number => n != null),
  );
  return {
    ok: true,
    total: rows.length,
    items: [
      item('RL-1', { bot }),
      ...rows.map((r, i) =>
        item('RL-2', {
          n: r.number,
          when: whenText(r.publishedAt),
          who: (r.publishedBy != null && names[r.publishedBy]) || 'Ally',
          // The live one carries RL-3's pill, in the person's language.
          what: whatOf(r) + (i === 0 ? ` (${copilotText('RL-3', lang)})` : ''),
        }),
      ),
    ],
  };
}

// ── Publish ───────────────────────────────────────────────────────────────

async function readLive(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  const latest = await deps.releases!.ensureBaseline(claims.chatbotId);
  const state = await deps.releases!.publishState(claims.chatbotId);
  return {
    shown: { live: `#${latest.number}` },
    version: versionOf({ n: latest.number, hash: state.hash }),
  };
}

const publishChanges: ScreenTool = {
  name: 'publish_changes',
  async propose(deps, claims, args) {
    if (!deps.releases) return { refused: off.refused, code: 'refused' };
    const lang = langOf(args);
    const bot = await botName(deps, claims);
    const state = await deps.releases.publishState(claims.chatbotId);
    if (!state.live)
      return {
        refused:
          'This bot isn’t live yet, so your changes already apply as you make them.',
        code: 'refused',
      };
    if (!state.waiting.length)
      return {
        refused: copilotText('BD-15', lang, { bot }),
        code: 'unchanged',
      };
    if (state.verdict === 'running')
      return { refused: copilotText('BD-13', lang), code: 'refused' };
    if (state.verdict === 'safety')
      return {
        refused: `${copilotText('BD-4', lang, {
          probe: state.diff?.result?.safety.probe ?? '',
        })} ${copilotText('BD-11', lang)}`,
        code: 'refused',
      };
    if (state.verdict !== 'ok')
      return { refused: copilotText('BD-14', lang, { bot }), code: 'refused' };
    const now = await readLive(deps, claims);
    const latest = await deps.releases.ensureBaseline(claims.chatbotId);
    const r = state.diff!.result!;
    return {
      part: PART,
      label: `Publish the waiting changes on ${bot}`,
      before: { live: `#${latest.number}` },
      after: { live: `#${latest.number + 1}` },
      plan: { hash: state.hash },
      version: now.version,
      inverse: null,
      noUndo: `You can go back to #${latest.number} in one step.`,
      reason: `Checked: ${r.golden.changed} of ${r.golden.total} saved chats and ${r.topics.changed} of ${r.topics.total} recent topics answer differently; safety checks as before. Conversations already going finish on #${latest.number}.`,
    };
  },
  async write(deps, claims) {
    const out = await deps.releases!.publish(claims.chatbotId);
    // Part F: a change Apply held back is not published. The card must not say it is.
    if (out.notApplied.length) {
      if (out.notApplied.some((n) => n.includes(`(${CREDITS_REQUIRED})`)))
        throw creditsRequired({ notApplied: out.notApplied });
      throw new HttpException(
        { errorCode: 'not_applied', message: out.notApplied.join(', ') },
        HttpStatus.CONFLICT,
      );
    }
    return {};
  },
  read: (deps, claims) => readLive(deps, claims),
};

// ── Roll back ─────────────────────────────────────────────────────────────

async function readRollBack(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  const latest = await deps.releases!.ensureBaseline(claims.chatbotId);
  let shown: Record<string, string> = { live: `#${latest.number}` };
  if (latest.rollsBackTo) {
    const target = await deps.releases!.get(
      claims.chatbotId,
      latest.rollsBackTo,
    );
    shown = {
      live: `#${latest.number}`,
      answers_as: `#${latest.rollsBackTo}`,
      ...(target && target.contentHash === latest.contentHash
        ? { checked: `answers exactly as #${latest.rollsBackTo} did` }
        : {}),
    };
  }
  return { shown, version: versionOf({ n: latest.number }) };
}

const rollBack: ScreenTool = {
  name: 'roll_back',
  async propose(deps, claims, args) {
    if (!deps.releases) return { refused: off.refused, code: 'refused' };
    const lang = langOf(args);
    const bot = await botName(deps, claims);
    const rows = await deps.releases.list(claims.chatbotId, 50);
    if (rows.length <= 1)
      return { refused: copilotText('RL-7', lang, { bot }), code: 'unchanged' };
    const latest = rows[0];
    const asked = Number(args.release);
    const target =
      Number.isInteger(asked) && asked > 0
        ? rows.find((r) => r.number === asked)
        : rows[1];
    if (!target)
      return {
        refused: `${bot} has no release #${asked}. Its releases: ${rows
          .map((r) => `#${r.number}`)
          .join(', ')}.`,
        code: 'wrong_shape',
      };
    if (target.number === latest.number)
      return {
        refused: `#${target.number} is the live one.`,
        code: 'unchanged',
      };
    if (target.contentHash === latest.contentHash)
      return {
        refused: `${bot} already answers exactly as #${target.number} did.`,
        code: 'unchanged',
      };
    const now = await readRollBack(deps, claims);
    const m = latest.number + 1;
    return {
      part: PART,
      label: copilotText('RL-4', 'en', {
        n: target.number,
        when: whenText(target.publishedAt),
        current: latest.number,
      }),
      before: { live: `#${latest.number}` },
      after: {
        live: `#${m}`,
        answers_as: `#${target.number}`,
        checked: `answers exactly as #${target.number} did`,
      },
      plan: { to: target.number },
      version: now.version,
      inverse: null,
      noUndo: `It's saved as #${m}: you can go back to #${latest.number} the same way.`,
      reason:
        'Safety (the safety pack, crisis texts and helpline numbers) stays as it is now.',
    };
  },
  async write(deps, claims, plan) {
    await deps.releases!.rollBack(
      claims.chatbotId,
      Number(plan.to),
      claims.userId,
    );
    return {};
  },
  read: (deps, claims) => readRollBack(deps, claims),
};

export const RELEASE_SCREEN_TOOLS: ScreenTool[] = [publishChanges, rollBack];
