import {
  SWITCH_CATALOGUE,
  envSwitchState,
} from '../../chatbot/safety/switch-catalogue';
import {
  RETIREMENT_ALERT_DAYS,
  RETIREMENT_CI_DAYS,
  RETIREMENT_WAIVERS,
  RETIREMENT_WAIVER_MARGIN_DAYS,
} from '../../llm/constants/model-retirement.constants';
import {
  assessRetirements,
  codeModelUses,
  describeRetirement,
  type ModelUse,
} from '../../llm/router/model-retirement.util';
import { routerStage } from '../../llm/router/router-stages';
import { ROUTER_TABLE } from '../../llm/router/router-table.constants';

/**
 * FX21 (TA-9): `npm run launch:check`, what a deploy must pass before the mesh launch
 * (`docs/agents-v2/LAUNCH-MESH.md`). Pure: the script reads the database read-only and hands the
 * rows in. Each check is pass, warn (a person decides) or fail (don't go on).
 */
export type CheckLevel = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  id: string;
  level: CheckLevel;
  title: string;
  detail: string[];
}

export interface LaunchCheckInput {
  /** Compiled migrations that the database has not run. */
  pendingMigrations: readonly string[];
  env: Record<string, string | undefined>;
  /** `global_settings` rows by name (value only). */
  settings: Readonly<Record<string, unknown>>;
  today: Date;
  /** Every model use in code; the default reads them. */
  uses?: readonly ModelUse[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

export function runLaunchChecks(input: LaunchCheckInput): CheckResult[] {
  return [
    migrationsCheck(input),
    switchesCheck(input),
    whatsappCheck(input),
    retiringModelsCheck(input),
    crisisDirectCheck(input),
    routingStateCheck(input),
  ];
}

function migrationsCheck({ pendingMigrations }: LaunchCheckInput): CheckResult {
  return pendingMigrations.length
    ? {
        id: 'migrations',
        level: 'fail',
        title: `${pendingMigrations.length} migration(s) not run`,
        detail: pendingMigrations.slice(0, 20),
      }
    : {
        id: 'migrations',
        level: 'pass',
        title: 'Every migration has run',
        detail: [],
      };
}

function switchesCheck({ env }: LaunchCheckInput): CheckResult {
  const server = SWITCH_CATALOGUE.filter((row) => row.how === 'server');
  const goodBotsOff = server.filter(
    (row) => row.group === 'good-bots' && !envSwitchState(row, env),
  );
  const offFromDefault = server.filter(
    (row) => row.defaultOn && !envSwitchState(row, env),
  );
  const onFromDefault = server.filter(
    (row) => !row.defaultOn && envSwitchState(row, env),
  );
  const detail = [
    ...offFromDefault.map((row) => `off here (default on): ${row.name}`),
    ...onFromDefault.map((row) => `on here (default off): ${row.name}`),
  ];
  if (goodBotsOff.length) {
    return {
      id: 'switches',
      level: 'warn',
      title: `${goodBotsOff.length} Good Bots switch(es) turned off here`,
      detail,
    };
  }
  return {
    id: 'switches',
    level: offFromDefault.length ? 'warn' : 'pass',
    title: offFromDefault.length
      ? `${offFromDefault.length} switch(es) off that are on by default`
      : 'Every default-on switch is on',
    detail,
  };
}

function whatsappCheck({ settings }: LaunchCheckInput): CheckResult {
  const row = settings.whatsapp_bot;
  if (row === undefined) {
    return {
      id: 'whatsapp',
      level: 'fail',
      title: 'No whatsapp_bot settings row',
      detail: ['Its migration creates it: are migrations run?'],
    };
  }
  return asRecord(row).enabled === true
    ? {
        id: 'whatsapp',
        level: 'pass',
        title: 'whatsapp_bot.enabled is on',
        detail: [],
      }
    : {
        id: 'whatsapp',
        level: 'warn',
        title: 'whatsapp_bot.enabled is off: every WhatsApp message is dropped',
        detail: [
          "Turn it on once a number is connected: UPDATE global_settings SET value = jsonb_set(value, '{enabled}', 'true') WHERE name = 'whatsapp_bot';",
        ],
      };
}

function retiringModelsCheck({ today, uses }: LaunchCheckInput): CheckResult {
  const all = uses ?? codeModelUses();
  const soon = assessRetirements(all, today, RETIREMENT_ALERT_DAYS);
  const blocking: string[] = [];
  const waived: string[] = [];
  const coming: string[] = [];
  for (const f of soon) {
    const waiver = RETIREMENT_WAIVERS.find((w) => w.model === f.model);
    const lapsed = f.daysLeft <= RETIREMENT_WAIVER_MARGIN_DAYS;
    for (const where of f.where) {
      const line = describeRetirement({ ...f, where: [where] });
      if (f.daysLeft > RETIREMENT_CI_DAYS) coming.push(line);
      else if (waiver && !lapsed && waiver.uses.includes(where))
        waived.push(line);
      else blocking.push(line);
    }
  }
  if (blocking.length) {
    return {
      id: 'retiring-models',
      level: 'fail',
      title: `${blocking.length} use(s) of a model that retires within ${RETIREMENT_CI_DAYS} days`,
      detail: blocking,
    };
  }
  return {
    id: 'retiring-models',
    level: waived.length || coming.length ? 'warn' : 'pass',
    title:
      waived.length || coming.length
        ? `${waived.length} waived and ${coming.length} later use(s) of retiring models`
        : 'No job runs on a retiring model',
    detail: [...waived.map((l) => `waived: ${l}`), ...coming],
  };
}

/** The jobs on OpenRouter: the screen's saved list, else `MODEL_ROUTER_JOBS`. */
export function jobsOnRouter({ env, settings }: LaunchCheckInput): string[] {
  const saved = settings.model_router_jobs;
  const fromScreen = asRecord(saved).jobs;
  if (Array.isArray(fromScreen)) return fromScreen.map(String);
  if (Array.isArray(saved)) return saved.map(String);
  return String(env.MODEL_ROUTER_JOBS ?? '')
    .split(',')
    .map((job) => job.trim())
    .filter(Boolean);
}

function crisisDirectCheck(input: LaunchCheckInput): CheckResult {
  const safetyJobs = new Set(
    ROUTER_TABLE.filter((job) => job.safety || job.crisis).map((job) => job.id),
  );
  const routedSafety = jobsOnRouter(input).filter(
    (job) => safetyJobs.has(job) || routerStage(job) === 'safety',
  );
  return routedSafety.length
    ? {
        id: 'crisis-direct',
        level: 'fail',
        title:
          'A safety job is set to go through OpenRouter (crisis always stays direct)',
        detail: routedSafety,
      }
    : {
        id: 'crisis-direct',
        level: 'pass',
        title: 'Every safety and crisis job runs direct',
        detail: [],
      };
}

function routingStateCheck(input: LaunchCheckInput): CheckResult {
  const routerRow = SWITCH_CATALOGUE.find(
    (r) => r.name === 'MODEL_ROUTER_ENABLED',
  )!;
  const on = envSwitchState(routerRow, input.env);
  const jobs = jobsOnRouter(input);
  const key = Boolean(
    String(input.env.OPENROUTER_API_KEY ?? '').trim() ||
    asRecord(input.settings.model_router_key).enc,
  );
  const detail = [
    `MODEL_ROUTER_ENABLED: ${on ? 'on' : 'off'}`,
    `jobs on OpenRouter: ${jobs.length ? jobs.join(', ') : 'none'}`,
    `OpenRouter key: ${key ? 'set' : 'not set'}`,
  ];
  if (on && !key) {
    return {
      id: 'routing',
      level: 'fail',
      title: 'Routing is on but no OpenRouter key is set',
      detail,
    };
  }
  return {
    id: 'routing',
    level: on ? 'warn' : 'pass',
    title: on
      ? 'Routing is on: check each job against LAUNCH-MESH.md'
      : 'Routing is off (the starting point of LAUNCH-MESH.md)',
    detail,
  };
}

/** Exit code: 1 on any fail, 0 otherwise (warnings are a person's call). */
export const launchExitCode = (results: readonly CheckResult[]): number =>
  results.some((r) => r.level === 'fail') ? 1 : 0;

export function formatLaunchReport(results: readonly CheckResult[]): string {
  const mark: Record<CheckLevel, string> = {
    pass: 'PASS',
    warn: 'WARN',
    fail: 'FAIL',
  };
  return results
    .map((r) =>
      [
        `${mark[r.level]}  ${r.title}`,
        ...r.detail.map((d) => `      ${d}`),
      ].join('\n'),
    )
    .join('\n');
}
