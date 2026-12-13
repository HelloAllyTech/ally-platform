import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import type { ChatTurn } from '../../engine/chatbot-engine.types';
import {
  parseSessionScript,
  SESSION_LIMITS,
  sessionScriptProblems,
  translationFor,
  type SessionScript,
} from '../../sessions/session-script';
import { SessionService } from '../../sessions/session.service';
import {
  SESSION_TEMPLATE_IDS,
  scriptWithName,
  sessionScriptFor,
} from '../session-templates';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

/**
 * RX1 D1 (decision 7): every built-in session ships Ally-drafted Hindi and Hinglish versions,
 * waiting for a reader's check, complete step for step, and current for the script.
 */
describe('the built-in sessions in Hindi and Hinglish (RX1 D1)', () => {
  const scripts = SESSION_TEMPLATE_IDS.map(
    (id) => [id, sessionScriptFor(id)!] as const,
  );

  it('covers all nine built-in sessions', () => {
    expect(scripts).toHaveLength(9);
  });

  it.each(scripts)(
    '%s: both versions are complete, current, valid and wait for a reader',
    (_id, script) => {
      expect(sessionScriptProblems(script, { practice: true })).toEqual([]);
      for (const language of ['hi', 'hi-latn']) {
        const found = translationFor(script, language);
        expect(found).not.toBeNull();
        expect(found!.translation.review).toBe('needs_reader');
        for (const step of found!.translation.steps) {
          expect(step.text.length).toBeLessThanOrEqual(
            SESSION_LIMITS.textChars,
          );
          for (const choice of step.choices ?? []) {
            expect(choice.length).toBeLessThanOrEqual(
              SESSION_LIMITS.choiceChars,
            );
          }
        }
      }
      // The Hindi version is in Devanagari; the Hinglish one in Latin letters.
      const hi = script.translations!.hi!.steps;
      const latn = script.translations!['hi-Latn']!.steps;
      expect(hi.every((s) => /[ऀ-ॿ]/.test(s.text))).toBe(true);
      expect(latn.some((s) => /[ऀ-ॿ]/.test(s.text))).toBe(false);
    },
  );

  it.each(scripts)(
    '%s: the bot never speaks of itself in a gendered form (TE1 decision 2)',
    (_id, script) => {
      const all = [
        ...script.translations!.hi!.steps,
        ...script.translations!['hi-Latn']!.steps,
      ]
        .map((s) => s.text)
        .join('\n');
      expect(all).not.toMatch(
        /सकता हूँ|सकती हूँ|बताऊँगा|बताऊँगी|sakta hoon|sakti hoon|bataunga|bataungi/i,
      );
      // "stop" stays the word code reads to end a session.
      const welcome = script.steps[0];
      const hiWelcome = script.translations!.hi!.steps[0];
      if (/write stop/.test(welcome.text)) {
        expect(hiWelcome.text).toContain('stop');
      }
    },
  );

  it('installs with the name filled in, and stays current', () => {
    const script = scriptWithName(
      sessionScriptFor('ssi_reaching_out')!,
      'Umeed',
    );
    const found = translationFor(script, 'hi-latn');
    expect(found).not.toBeNull();
    const all = found!.translation.steps.map((s) => s.text).join('\n');
    expect(all).toContain('Umeed');
    expect(all).not.toContain('{name}');
    // Saved through the parser, as settings are.
    expect(parseSessionScript(script).translations).toEqual(
      script.translations,
    );
  });

  describe('Talking to someone, written in Hinglish', () => {
    function build(script: SessionScript) {
      const sessions = new Map<string, unknown>();
      const db = {
        query: jest.fn(async (sql: string, params: unknown[]) => {
          if (sql.includes("metadata -> 'session'")) {
            return [{ session: sessions.get(params[0] as string) ?? null }];
          }
          if (sql.includes('UPDATE chatbot_conversations')) {
            sessions.set(params[0] as string, JSON.parse(params[1] as string));
          }
          return [];
        }),
      };
      const service = new SessionService(
        db as never,
        {
          get: (k: string) =>
            k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
        } as never,
      );
      const turn = (text: string): ChatTurn =>
        ({
          chatbot: {
            id: 'bot-1',
            name: 'Umeed',
            purpose: 'session',
            safetyPack: 'mental_health',
            settings: {
              session: script,
              helplineNumbers: 'Umeed helpline 022 2754 6669',
            },
          },
          settings: {},
          text,
          history: [],
          sender: { label: 'test' },
          channel: { type: 'page' },
          conversationId: CONVERSATION,
        }) as unknown as ChatTurn;
      return { service, turn };
    }

    it('delivers every step, and every button, from the stored Hinglish version', async () => {
      const script = scriptWithName(
        sessionScriptFor('ssi_reaching_out')!,
        'Umeed',
      );
      const hinglish = new Map(
        script.translations!['hi-Latn']!.steps.map((s) => [s.id, s]),
      );
      const { service, turn } = build(script);
      // What a Hinglish writer sends, step by step (a rating or a button has no language of its
      // own, and keeps the session's).
      const said = [
        'hi, mujhe kisi se baat karni hai',
        '2',
        'mujhe lagta hai main bojh ban jaunga',
        'Helpline',
        'aaj raat bhai ko message karunga',
        'Hi bhai, kya hum is hafte baat kar sakte hain?',
        'agar woh jawab nahi dega to main dost ko call karunga',
        'jo log parwah karte hain woh jaanna chahte hain',
        '4',
      ];
      const delivered: string[] = [];
      const buttons: string[][] = [];
      for (const text of said) {
        const prepared = await service.prepare(turn(text));
        if (prepared?.mode !== 'running') throw new Error('not running');
        const { decision } = await service.compose(
          turn(text),
          prepared,
          { handledBy: WaHandledBy.RAG, body: '' },
          { session: { move: 'answered', rating: Number(text) || null } },
        );
        delivered.push(...decision.body.split('\n\n'));
        if (decision.sessionChoices) {
          buttons.push(decision.sessionChoices.options);
        }
      }
      for (const step of script.steps) {
        expect(delivered).toContain(hinglish.get(step.id)!.text);
        expect(delivered).not.toContain(step.text);
      }
      expect(buttons).toContainEqual(hinglish.get('which')!.choices);
      // "Helpline", the Hinglish button, is the script's "A helpline".
      expect(delivered).toContain(
        'Aap in helplines se sampark kar sakte hain: Umeed helpline 022 2754 6669',
      );
    });
  });
});
