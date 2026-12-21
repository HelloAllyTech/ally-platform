import {
  CONFIG_FIELDS,
  configField,
  costNoteFor,
  isOutsideStaged,
  isStagedField,
  needsConfirm,
} from '../config/config-fields';
import { BOT_DRAFT_TONES } from '../../bot-draft/enum/bot-draft.enum';
import { EDITABLE_FIELDS } from '../../bot-draft/working-copy/staged-fields';
import { HOME_FIELDS } from '../../bot-draft/home/home-fields';
import { LEVER_CATALOGUE, ownFields } from '../levers/lever-catalogue';

describe('config registry fields', () => {
  it('names every field once', () => {
    const names = CONFIG_FIELDS.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('points each working-copy and home field at a field its service knows', () => {
    for (const field of CONFIG_FIELDS) {
      if (field.source === 'working_copy') {
        expect(EDITABLE_FIELDS as readonly string[]).toContain(field.key);
      }
      if (field.source === 'home') {
        expect(Object.keys(HOME_FIELDS)).toContain(field.key);
      }
    }
  });

  it('covers every editable working-copy field', () => {
    const covered = new Set(
      CONFIG_FIELDS.filter((f) => f.source === 'working_copy').map(
        (f) => f.key,
      ),
    );
    expect(EDITABLE_FIELDS.filter((f) => !covered.has(f))).toEqual([]);
  });

  it('hints exactly the tones a draft accepts, so the copilot and the form offer only those', () => {
    expect(configField('tone')?.hint).toBe(BOT_DRAFT_TONES.join(' | '));
    // The workspace form turns a `a | b | c` hint into a dropdown.
    expect(configField('tone')?.hint).toContain(' | ');
  });

  it('never lets the copilot press Go live', () => {
    expect(configField('pageStatus')?.readOnly).toBeTruthy();
  });

  it('asks first for safety and access, and for unstaged answer settings once live', () => {
    expect(needsConfirm(configField('safetyPack')!, false)).toBe(true);
    expect(needsConfirm(configField('accessMode')!, false)).toBe(true);
    expect(needsConfirm(configField('model')!, false)).toBe(false);
    // P6: a live answer setting outside the working copy waits for Apply instead of asking.
    expect(needsConfirm(configField('model')!, true)).toBe(false);
    expect(needsConfirm(configField('tone')!, true)).toBe(false);
  });

  // Good Bots phase 2 (decided 2026-12-09): every change to a live bot waits for Apply, safety and
  // access included (they still ask for their confirm first). Only read-only fields, and what
  // the working copy already stages, are not held here.
  it('holds every live setting outside the working copy for Apply, never read-only ones', () => {
    for (const name of [
      'model',
      'answerMode',
      'retrieval',
      'noAnswerMode',
      'language',
      'avoidTopics',
      'accessMode',
      'crisisText',
      'memory',
      'alertPolicy',
      'handover',
      'busyText',
      'timeZone',
      'pageLimits',
      'safetyPack',
    ]) {
      expect([name, isOutsideStaged(configField(name)!)]).toEqual([name, true]);
    }
    // successMeasure reaches no one (only the Scorecard), so it applies at once.
    for (const name of [
      'tone',
      'knowledgeSource',
      'abilities',
      'successMeasure',
    ]) {
      expect([name, isOutsideStaged(configField(name)!)]).toEqual([
        name,
        false,
      ]);
    }
  });

  it('stages the working copy fields that wait for Apply', () => {
    expect(isStagedField(configField('tone')!)).toBe(true);
    expect(isStagedField(configField('branding')!)).toBe(false);
    expect(isStagedField(configField('model')!)).toBe(false);
  });

  it('writes a cost note only when a change raises cost', () => {
    const model = configField('model')!;
    expect(
      costNoteFor(model, null, {
        provider: 'anthropic',
        model: 'claude-opus-4',
      }),
    ).toMatch(/costs more/);
    expect(
      costNoteFor(model, null, { provider: 'openai', model: 'gpt-4o-mini' }),
    ).toBeNull();
    const retrieval = configField('retrieval')!;
    expect(costNoteFor(retrieval, { topK: 4 }, { topK: 8 })).toMatch(
      /more credit/,
    );
    expect(costNoteFor(retrieval, { topK: 8 }, { topK: 4 })).toBeNull();
    // CR4: per-person dollar limits are no longer a copilot field.
    expect(configField('userLimits')).toBeNull();
    const limits = configField('pageLimits')!;
    expect(
      costNoteFor(limits, { messagesPerDay: 10 }, { messagesPerDay: null }),
    ).toMatch(/spend more/);
    expect(costNoteFor(configField('tone')!, 'a', 'b')).toBeNull();
  });

  /**
   * FX20 T20-12: "Who it serves (age)" showed `includes_minors` in a text box, because its row
   * listed no choices. A setting whose lever is a fixed choice lists those choices as its hint, so
   * the form draws a choice in words. The fields below still don't: each is drawn by its own control
   * or needs its words written first (FX20 open, listed in the notes); the list only shrinks.
   */
  it('lists the choices of every setting that is a fixed choice', () => {
    const notYet = new Set([
      'retrieval',
      'knowledgeSource',
      'safetyPack',
      'runMode',
      'pageStatus',
      'model',
      'modelChoice',
      'successMeasure',
    ]);
    const missing: string[] = [];
    for (const lever of LEVER_CATALOGUE) {
      const value = (lever as { value?: { kind?: string; values?: string[] } })
        .value;
      if (value?.kind !== 'choice' || !value.values) continue;
      for (const name of ownFields(lever)) {
        if (notYet.has(name)) continue;
        const hint = configField(name)?.hint ?? '';
        const choices = hint.split(' | ').map((c) => c.trim());
        if (!value.values.every((v) => choices.includes(v))) missing.push(name);
      }
    }
    expect(missing).toEqual([]);
    expect(configField('audienceAge')?.hint).toBe(
      'unstated | adults | includes_minors',
    );
  });
});
