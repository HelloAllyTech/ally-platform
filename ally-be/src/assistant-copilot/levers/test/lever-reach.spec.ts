import { availableConfigFields, configField } from '../../config/config-fields';
import { toolForField } from '../../config/grouped-tools';
import { GUIDE_SCREENS, REFUSALS } from '../../config/refusals-and-guides';
import { AssistantCopilotActionsService } from '../../service/assistant-copilot-actions.service';
import {
  AssistantCopilotToolsService,
  batchFieldNames,
} from '../../service/assistant-copilot-tools.service';
import { LEVER_CATALOGUE } from '../lever-catalogue';
import { isLever, type Lever, type LeverReach } from '../lever.types';

/** Every tool the copilot can be given, with every option, feature and service on. */
function allToolNames(): string[] {
  const previous = process.env.ASSISTANT_SESSIONS_ENABLED;
  process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
  try {
    const dep = {} as never;
    const actions = new AssistantCopilotActionsService(
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
    );
    const service = new AssistantCopilotToolsService(
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      undefined,
      actions,
    );
    return service
      .definitions({ book: true, interview: true })
      .map((tool) => tool.name);
  } finally {
    if (previous === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
    else process.env.ASSISTANT_SESSIONS_ENABLED = previous;
  }
}

const live = LEVER_CATALOGUE.filter(isLever).filter(
  (
    lever,
  ): lever is Lever & {
    status: { kind: 'live'; fields: readonly string[]; reach: LeverReach };
  } => lever.status.kind === 'live',
);
const reachOf = (lever: (typeof live)[number]) => lever.status.reach;

/**
 * Good Bots phase 2: the copilot reaches every live lever, one way each, and the catalogue says
 * how. A field lever's settings are each changed by a grouped tool (and so on a batch card); a
 * named tool exists; a screen is one the copilot can open; a refusal is Ally's alone.
 */
describe('every live lever is reachable from the copilot', () => {
  const tools = allToolNames();

  it('names one way for each live lever', () => {
    expect(live.length).toBeGreaterThan(40);
    expect(
      live
        .filter(
          (lever) =>
            !['field', 'tool', 'screen', 'refuse'].includes(reachOf(lever)?.by),
        )
        .map((lever) => lever.key),
    ).toEqual([]);
  });

  it('changes each setting of a field lever with a grouped tool, and on a batch card', () => {
    const offered = new Set(availableConfigFields().map((f) => f.name));
    const batch = new Set(batchFieldNames());
    const missing: string[] = [];
    for (const lever of live.filter((l) => reachOf(l).by === 'field')) {
      if (!lever.status.fields.length) missing.push(`${lever.key}: no fields`);
      for (const name of lever.status.fields) {
        const field = configField(name);
        // A field waiting for a switch (or read-only here) is not offered on this platform.
        if (!field || !offered.has(name) || field.readOnly) continue;
        if (!toolForField(name))
          missing.push(`${lever.key}: ${name} (no tool)`);
        if (!field.copilotNever && !batch.has(name)) {
          missing.push(`${lever.key}: ${name} (not on a batch card)`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('names only tools the copilot has', () => {
    const named = live
      .map((lever) => reachOf(lever))
      .filter(
        (reach): reach is Extract<LeverReach, { by: 'tool' }> =>
          reach.by === 'tool',
      )
      .map((reach) => reach.tool);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((tool) => !tools.includes(tool))).toEqual([]);
  });

  it('names only screens the copilot can open', () => {
    const screens = live
      .map((lever) => reachOf(lever))
      .filter(
        (reach): reach is Extract<LeverReach, { by: 'screen' }> =>
          reach.by === 'screen',
      )
      .map((reach) => reach.screen);
    expect(screens.filter((screen) => !(screen in GUIDE_SCREENS))).toEqual([]);
    expect(tools).toContain('open_screen');
  });

  it('opens a screen for what a chat should not do: WhatsApp, archive, budget, a locked safety text', () => {
    const by = (key: string) =>
      live.find((lever) => lever.key === key)?.status.reach;
    expect(by('whatsapp')).toEqual({ by: 'screen', screen: 'whatsapp' });
    expect(by('archive')).toEqual({
      by: 'screen',
      screen: 'remove_or_archive',
    });
    expect(by('budget')).toEqual({ by: 'screen', screen: 'budget' });
    expect(by('crisis_reply')).toEqual({ by: 'screen', screen: 'safety' });
    // Going live is the go-live steps, which the copilot opens and never presses.
    expect(by('go_live')).toEqual({ by: 'tool', tool: 'open_go_live_step' });
  });

  it('refuses only what Ally alone changes, and every Ally-only lever that way', () => {
    for (const lever of live) {
      const reach = reachOf(lever);
      if (reach.by === 'refuse') {
        expect(reach.reason in REFUSALS).toBe(true);
        expect([lever.key, lever.control.class]).toEqual([
          lever.key,
          'ally_only',
        ]);
      }
      if (lever.control.class === 'ally_only') {
        expect([lever.key, reach]).toEqual([
          lever.key,
          { by: 'refuse', reason: 'ally_admin' },
        ]);
      }
    }
  });
});
