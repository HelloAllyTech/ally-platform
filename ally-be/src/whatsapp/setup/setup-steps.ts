/**
 * WA-G §2: the guided setup's live checklist, as data and pure transitions.
 *
 * Each step is done, waiting (on Meta, Gupshup or the Ally team, with why), needs you (with the
 * one thing to do), or not yet. The screen shows exactly this, with the honest time each step
 * usually takes (TEXTS-WA-G.md); nothing here is guessed from a clock. Stored as jsonb on
 * `wa_number_setups.steps`, so a person who leaves for days comes back to where they were.
 */
import { GupshupSetupEvent } from '../util/gupshup-webhook';

/**
 * The ways to connect (WA-G §2, question 2). WA-G2: 'gupshup_own', a number that already works
 * through the organisation's own Gupshup account.
 */
export const SETUP_ROUTES = [
  'gupshup',
  'gupshup_own',
  'meta_own_app',
  'ask_ally',
] as const;
export type SetupRoute = (typeof SETUP_ROUTES)[number];

/** The checklist, in the order it is shown. */
export const SETUP_STEPS = [
  'business',
  'number',
  'display_name',
  'assistant',
  'templates',
  'payment',
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type StepState = 'done' | 'waiting' | 'needs_you' | 'not_yet';

/**
 * Why a step is where it is: a key into the texts file (`SETUP_REASONS` in the copy), never free
 * text, plus Meta's own words where Meta gave a reason (`detail`).
 */
export type StepReason =
  | 'sign_up' // needs you: open "Connect with Meta" and finish signing up
  | 'meta_signup' // waiting: for the Facebook sign-up to finish
  | 'meta_business' // waiting: Meta is confirming the business
  | 'business_rejected' // needs you: Meta didn't confirm the business
  | 'meta_display_name' // waiting: Meta is checking the display name
  | 'display_name_rejected' // needs you: Meta turned the display name down
  | 'test_message' // needs you: send a message to the number from your phone
  | 'templates_none' // needs you: add a message template
  | 'meta_templates' // waiting: Meta is reviewing the templates
  | 'template_rejected' // needs you: Meta rejected a template
  | 'not_needed_now' // not yet: payment isn't needed until the number is connected
  | 'through_ally' // done: included through Ally (Gupshup route, once connected)
  | 'add_payment_method' // needs you: add a payment method in Meta Business
  | 'own_app_details' // needs you: enter your Meta app's details
  | 'ally_team' // waiting: the Ally team is setting it up
  | 'gupshup_error' // waiting: Gupshup didn't answer; Ally is told and tries again
  | 'own_gupshup_details' // needs you: enter your Gupshup app's details (WA-G2)
  | 'already_live' // done: already working in your Gupshup account (WA-G2)
  | 'paid_by_gupshup'; // done: paid from your Gupshup wallet, as now (WA-G2)

export interface StepStatus {
  state: StepState;
  reason?: StepReason;
  /** Meta's own reason, when it gave one (a rejected display name). */
  detail?: string;
  /** When the step last changed (ISO). */
  at: string;
}

export type SetupSteps = Record<SetupStep, StepStatus>;

/** The setup as a whole. */
export type SetupStatus = 'started' | 'waiting' | 'connected' | 'cancelled';

function step(
  at: string,
  state: StepState,
  reason?: StepReason,
  detail?: string,
): StepStatus {
  return {
    state,
    ...(reason ? { reason } : {}),
    ...(detail ? { detail: detail.slice(0, 300) } : {}),
    at,
  };
}

/** Where each route starts; no route yet (before question 2) is all "not yet". */
export function initialSteps(route: SetupRoute | null, now: Date): SetupSteps {
  const at = now.toISOString();
  const notYet = step(at, 'not_yet');
  if (route === null) {
    return {
      business: notYet,
      number: notYet,
      display_name: notYet,
      assistant: notYet,
      templates: notYet,
      payment: step(at, 'not_yet', 'not_needed_now'),
    };
  }
  // Payment is never asked for, or ticked, before the number is connected.
  const payment = step(at, 'not_yet', 'not_needed_now');
  if (route === 'ask_ally') {
    // The screen says once, above the list, that the Ally team is on it; the rows show only
    // their state and time.
    const team = step(at, 'waiting', 'ally_team');
    return {
      business: team,
      number: team,
      display_name: team,
      assistant: team,
      templates: notYet,
      payment,
    };
  }
  if (route === 'gupshup_own') {
    return {
      business: step(at, 'needs_you', 'own_gupshup_details'),
      number: notYet,
      display_name: notYet,
      assistant: notYet,
      templates: notYet,
      payment,
    };
  }
  if (route === 'meta_own_app') {
    return {
      business: step(at, 'needs_you', 'own_app_details'),
      number: notYet,
      display_name: notYet,
      assistant: notYet,
      templates: notYet,
      payment,
    };
  }
  return {
    business: step(at, 'needs_you', 'sign_up'),
    number: notYet,
    display_name: notYet,
    assistant: notYet,
    templates: notYet,
    payment,
  };
}

/**
 * Own Meta app: Meta accepted the app's details and the number was saved. Meta itself checks the
 * display name; the number answers once Meta calls our webhook and a first message arrives.
 */
export function ownAppConnected(steps: SetupSteps, now: Date): SetupSteps {
  const at = now.toISOString();
  let next = set(steps, 'business', step(at, 'done'));
  next = set(next, 'number', step(at, 'done'));
  if (next.display_name.state === 'not_yet') {
    next = set(next, 'display_name', step(at, 'waiting', 'meta_display_name'));
  }
  if (next.assistant.state !== 'done') {
    next = set(next, 'assistant', step(at, 'needs_you', 'test_message'));
  }
  if (next.templates.state === 'not_yet') {
    next = set(next, 'templates', step(at, 'needs_you', 'templates_none'));
  }
  return next;
}

/**
 * WA-G2: the organisation's own Gupshup app is linked (Ally's webhook added, or pasted by the
 * owner). The number already works in their account, so the business, the number and its name
 * are done; templates are done if the account already has an approved one. The assistant
 * answers once the test message arrives.
 */
export function gupshupOwnLinked(
  steps: SetupSteps,
  now: Date,
  hasApprovedTemplate: boolean,
): SetupSteps {
  const at = now.toISOString();
  let next = set(steps, 'business', step(at, 'done', 'already_live'));
  next = set(next, 'number', step(at, 'done', 'already_live'));
  next = set(next, 'display_name', step(at, 'done', 'already_live'));
  if (next.assistant.state !== 'done') {
    next = set(next, 'assistant', step(at, 'needs_you', 'test_message'));
  }
  if (next.templates.state !== 'done') {
    next = set(
      next,
      'templates',
      hasApprovedTemplate
        ? step(at, 'done')
        : step(at, 'needs_you', 'templates_none'),
    );
  }
  return next;
}

function set(steps: SetupSteps, key: SetupStep, next: StepStatus): SetupSteps {
  const current = steps[key];
  if (
    current &&
    current.state === next.state &&
    current.reason === next.reason &&
    current.detail === next.detail
  ) {
    return steps;
  }
  return { ...steps, [key]: next };
}

/** The person opened Meta's sign-up (the Gupshup route's "Connect with Meta"). */
export function signupOpened(steps: SetupSteps, now: Date): SetupSteps {
  if (steps.business.state === 'done') return steps;
  return set(
    steps,
    'business',
    step(now.toISOString(), 'waiting', 'meta_signup'),
  );
}

/** Gupshup couldn't be reached while setting up; Ally is told and the person waits. */
export function gupshupTrouble(steps: SetupSteps, now: Date): SetupSteps {
  if (steps.business.state === 'done') return steps;
  return set(
    steps,
    'business',
    step(now.toISOString(), 'waiting', 'gupshup_error'),
  );
}

/** One event from Gupshup or Meta, applied. Done steps only go back when Meta reverses itself. */
export function applySetupEvent(
  steps: SetupSteps,
  event: GupshupSetupEvent,
  now: Date,
): SetupSteps {
  const at = now.toISOString();
  switch (event.kind) {
    case 'live': {
      let next = set(steps, 'business', step(at, 'done'));
      next = set(next, 'number', step(at, 'done'));
      if (next.display_name.state === 'not_yet') {
        next = set(
          next,
          'display_name',
          step(at, 'waiting', 'meta_display_name'),
        );
      }
      if (next.assistant.state === 'not_yet') {
        next = set(next, 'assistant', step(at, 'needs_you', 'test_message'));
      }
      if (next.templates.state === 'not_yet') {
        next = set(next, 'templates', step(at, 'needs_you', 'templates_none'));
      }
      return next;
    }
    case 'display_name':
      if (event.decision === 'APPROVED') {
        return set(steps, 'display_name', step(at, 'done'));
      }
      if (event.decision === 'REJECTED') {
        return set(
          steps,
          'display_name',
          step(
            at,
            'needs_you',
            'display_name_rejected',
            event.reason ?? undefined,
          ),
        );
      }
      return set(
        steps,
        'display_name',
        step(at, 'waiting', 'meta_display_name'),
      );
    case 'business_review':
      return event.decision === 'APPROVED'
        ? set(steps, 'business', step(at, 'done'))
        : set(steps, 'business', step(at, 'needs_you', 'business_rejected'));
    case 'template':
      if (steps.templates.state === 'done') return steps;
      if (event.event === 'APPROVED') {
        return set(steps, 'templates', step(at, 'done'));
      }
      if (event.event === 'REJECTED') {
        return set(
          steps,
          'templates',
          step(at, 'needs_you', 'template_rejected', event.reason ?? undefined),
        );
      }
      if (event.event === 'PENDING') {
        return set(steps, 'templates', step(at, 'waiting', 'meta_templates'));
      }
      return steps;
    case 'number':
      // Learning the number's id is the webhook's business (it connects the number); the
      // checklist moves when that is done (`numberConnected`).
      return steps;
  }
}

/**
 * The number is connected to the assistant: the test message arrived. Only now does payment
 * mean anything: included through Ally on the Gupshup route, the organisation's own Meta payment
 * method on their own app, and the Ally team's to sort out when Ally set it up.
 */
export function numberConnected(
  steps: SetupSteps,
  now: Date,
  route: SetupRoute | null = 'gupshup',
): SetupSteps {
  const at = now.toISOString();
  let next = set(steps, 'assistant', step(at, 'done'));
  if (next.payment.state === 'not_yet') {
    next = set(
      next,
      'payment',
      route === 'gupshup'
        ? step(at, 'done', 'through_ally')
        : route === 'gupshup_own'
          ? step(at, 'done', 'paid_by_gupshup')
          : route === 'meta_own_app'
            ? step(at, 'needs_you', 'add_payment_method')
            : step(at, 'waiting', 'ally_team'),
    );
  }
  // A message can only reach a live number, so these are done too even if Gupshup's live event
  // was missed.
  if (next.number.state !== 'done')
    next = set(next, 'number', step(at, 'done'));
  if (next.business.state !== 'done' && next.business.state !== 'needs_you') {
    next = set(next, 'business', step(at, 'done'));
  }
  return next;
}

/** A template was submitted for review from the setup (or the templates screen). */
export function templatesSubmitted(steps: SetupSteps, now: Date): SetupSteps {
  if (steps.templates.state === 'done') return steps;
  return set(
    steps,
    'templates',
    step(now.toISOString(), 'waiting', 'meta_templates'),
  );
}

/** The setup as a whole, from its steps. */
export function statusOf(steps: SetupSteps, cancelled = false): SetupStatus {
  if (cancelled) return 'cancelled';
  if (steps.assistant.state === 'done') return 'connected';
  const touched = SETUP_STEPS.some(
    (key) => steps[key].state === 'waiting' || steps[key].state === 'done',
  );
  return touched ? 'waiting' : 'started';
}

/** Steps read back from the database: anything missing or malformed reads as not yet. */
export function readSteps(
  raw: unknown,
  route: SetupRoute | null,
  now: Date,
): SetupSteps {
  const base = initialSteps(route, now);
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base };
  for (const key of SETUP_STEPS) {
    const value = (raw as Record<string, unknown>)[key] as
      | Partial<StepStatus>
      | undefined;
    if (
      value &&
      ['done', 'waiting', 'needs_you', 'not_yet'].includes(String(value.state))
    ) {
      out[key] = {
        state: value.state as StepState,
        ...(value.reason ? { reason: value.reason } : {}),
        ...(value.detail ? { detail: String(value.detail) } : {}),
        at: String(value.at ?? base[key].at),
      };
    }
  }
  return out;
}
