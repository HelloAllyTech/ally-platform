import { recordedWebhook } from '../../test/fixtures/recorded';
import { parseGupshupSetupEvents } from '../../util/gupshup-webhook';
import {
  SETUP_STEPS,
  SetupSteps,
  applySetupEvent,
  gupshupOwnLinked,
  gupshupTrouble,
  initialSteps,
  numberConnected,
  ownAppConnected,
  readSteps,
  signupOpened,
  statusOf,
  templatesSubmitted,
} from '../setup-steps';

const T0 = new Date('2026-12-03T10:00:00Z');
const T1 = new Date('2026-12-04T10:00:00Z');
const states = (steps: SetupSteps) =>
  Object.fromEntries(
    SETUP_STEPS.map((k) => [
      k,
      `${steps[k].state}${steps[k].reason ? `:${steps[k].reason}` : ''}`,
    ]),
  );
const events = (name: string) =>
  parseGupshupSetupEvents(recordedWebhook(`gupshup/${name}`));
const apply = (steps: SetupSteps, name: string, at = T1) =>
  events(name).reduce((s, e) => applySetupEvent(s, e, at), steps);

/** WA-G §2: the honest checklist, step by step, as Meta and Gupshup answer. */
describe('WA-G setup checklist', () => {
  it('the Gupshup route starts with the one thing to do; payment not needed yet', () => {
    expect(states(initialSteps('gupshup', T0))).toEqual({
      business: 'needs_you:sign_up',
      number: 'not_yet',
      display_name: 'not_yet',
      assistant: 'not_yet',
      templates: 'not_yet',
      payment: 'not_yet:not_needed_now',
    });
    expect(statusOf(initialSteps('gupshup', T0))).toBe('started');
  });

  it('own Meta app: their details first; payment not needed until connected', () => {
    let steps = initialSteps('meta_own_app', T0);
    expect(states(steps)).toMatchObject({
      business: 'needs_you:own_app_details',
      payment: 'not_yet:not_needed_now',
    });
    steps = ownAppConnected(steps, T1);
    expect(states(steps)).toMatchObject({
      business: 'done',
      number: 'done',
      display_name: 'waiting:meta_display_name',
      assistant: 'needs_you:test_message',
      templates: 'needs_you:templates_none',
      payment: 'not_yet:not_needed_now',
    });
    steps = numberConnected(steps, T1, 'meta_own_app');
    expect(states(steps).payment).toBe('needs_you:add_payment_method');
  });

  it('"Ask Ally": the team is on it', () => {
    const steps = initialSteps('ask_ally', T0);
    expect(states(steps)).toMatchObject({
      business: 'waiting:ally_team',
      number: 'waiting:ally_team',
      payment: 'not_yet:not_needed_now',
    });
    expect(statusOf(steps)).toBe('waiting');
    expect(states(numberConnected(steps, T1, 'ask_ally')).payment).toBe(
      'waiting:ally_team',
    );
  });

  it('the whole Gupshup route, event by event', () => {
    let steps = initialSteps('gupshup', T0);
    steps = signupOpened(steps, T0);
    expect(states(steps).business).toBe('waiting:meta_signup');
    expect(statusOf(steps)).toBe('waiting');

    steps = apply(steps, 'account-live');
    expect(states(steps)).toEqual({
      business: 'done',
      number: 'done',
      display_name: 'waiting:meta_display_name',
      assistant: 'needs_you:test_message',
      templates: 'needs_you:templates_none',
      payment: 'not_yet:not_needed_now',
    });

    steps = templatesSubmitted(steps, T1);
    expect(states(steps).templates).toBe('waiting:meta_templates');
    steps = apply(steps, 'display-name-approved');
    steps = apply(steps, 'template-status-approved');
    expect(states(steps)).toMatchObject({
      display_name: 'done',
      templates: 'done',
    });
    expect(statusOf(steps)).toBe('waiting');

    // Payment is never ticked before the number is connected.
    expect(states(steps).payment).toBe('not_yet:not_needed_now');
    steps = numberConnected(steps, T1);
    expect(states(steps).assistant).toBe('done');
    expect(states(steps).payment).toBe('done:through_ally');
    expect(statusOf(steps)).toBe('connected');
  });

  it("a rejected display name needs the person, with Meta's reason", () => {
    const steps = apply(
      apply(initialSteps('gupshup', T0), 'account-live'),
      'display-name-rejected',
    );
    expect(steps.display_name).toEqual({
      state: 'needs_you',
      reason: 'display_name_rejected',
      detail: 'NAME_FORMAT_UNACCEPTABLE',
      at: T1.toISOString(),
    });
  });

  it('an approved template stays done when a later one is rejected', () => {
    let steps = apply(initialSteps('gupshup', T0), 'template-status-approved');
    steps = applySetupEvent(
      steps,
      { kind: 'template', event: 'REJECTED', reason: 'SCAM' },
      T1,
    );
    expect(steps.templates.state).toBe('done');
  });

  it('a rejected first template needs the person', () => {
    const steps = applySetupEvent(
      initialSteps('gupshup', T0),
      { kind: 'template', event: 'REJECTED', reason: 'INVALID_FORMAT' },
      T1,
    );
    expect(steps.templates).toMatchObject({
      state: 'needs_you',
      reason: 'template_rejected',
      detail: 'INVALID_FORMAT',
    });
  });

  it('Meta not confirming the business needs the person', () => {
    const steps = applySetupEvent(
      initialSteps('gupshup', T0),
      { kind: 'business_review', decision: 'REJECTED' },
      T1,
    );
    expect(states(steps).business).toBe('needs_you:business_rejected');
  });

  it('a message proves the number is live even if the live event was missed', () => {
    const steps = numberConnected(
      signupOpened(initialSteps('gupshup', T0), T0),
      T1,
    );
    expect(states(steps)).toMatchObject({
      business: 'done',
      number: 'done',
      assistant: 'done',
    });
  });

  it('Gupshup trouble says waiting, never goes back on a done step', () => {
    expect(
      states(gupshupTrouble(initialSteps('gupshup', T0), T1)).business,
    ).toBe('waiting:gupshup_error');
    const live = apply(initialSteps('gupshup', T0), 'account-live');
    expect(gupshupTrouble(live, T1)).toBe(live);
  });

  it('an unchanged event keeps the step and its time', () => {
    const once = apply(initialSteps('gupshup', T0), 'account-live', T0);
    const twice = apply(once, 'account-live', T1);
    expect(twice.business.at).toBe(T0.toISOString());
  });

  it('reads stored steps back, and anything malformed as not yet', () => {
    const stored = JSON.parse(
      JSON.stringify(apply(initialSteps('gupshup', T0), 'account-live')),
    );
    expect(readSteps(stored, 'gupshup', T1)).toEqual(stored);
    const broken = readSteps(
      { business: { state: 'nonsense' }, number: 7 },
      'gupshup',
      T1,
    );
    expect(states(broken)).toEqual(states(initialSteps('gupshup', T1)));
    expect(readSteps(null, 'ask_ally', T1).business.reason).toBe('ally_team');
  });

  it('a cancelled setup is cancelled whatever its steps say', () => {
    expect(
      statusOf(numberConnected(initialSteps('gupshup', T0), T1), true),
    ).toBe('cancelled');
  });

  describe('WA-G2: an own Gupshup account', () => {
    it("starts on the app's details", () => {
      expect(initialSteps('gupshup_own', T0).business).toMatchObject({
        state: 'needs_you',
        reason: 'own_gupshup_details',
      });
    });

    it('once linked, the live number is done and only the test message is left', () => {
      const linked = gupshupOwnLinked(
        initialSteps('gupshup_own', T0),
        T1,
        true,
      );
      expect(linked.business).toMatchObject({
        state: 'done',
        reason: 'already_live',
      });
      expect(linked.number.state).toBe('done');
      expect(linked.display_name.state).toBe('done');
      expect(linked.assistant).toMatchObject({
        state: 'needs_you',
        reason: 'test_message',
      });
      expect(linked.templates.state).toBe('done');
      expect(linked.payment.reason).toBe('not_needed_now');
      expect(statusOf(linked)).toBe('waiting');
      expect(
        gupshupOwnLinked(initialSteps('gupshup_own', T0), T1, false).templates,
      ).toMatchObject({ state: 'needs_you', reason: 'templates_none' });
    });

    it('connected, its messages are paid from their own Gupshup wallet', () => {
      const linked = gupshupOwnLinked(
        initialSteps('gupshup_own', T0),
        T1,
        true,
      );
      const done = numberConnected(linked, T1, 'gupshup_own');
      expect(done.payment).toMatchObject({
        state: 'done',
        reason: 'paid_by_gupshup',
      });
      expect(statusOf(done)).toBe('connected');
    });
  });
});
