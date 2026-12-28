import * as fs from 'fs';
import * as path from 'path';
import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { LlmTask } from '../../../learn/enum/llm-task.enum';
import { OUTPUT_SCREEN, renderPrompt } from '../../../prompt/contracts';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import {
  OUTPUT_SCREEN_CATEGORIES,
  OUTPUT_SCREEN_TASK_ID,
  OUTPUT_SCREEN_TIMEOUT_MS,
  parseScreenVerdict,
  screenAddsCrisisInformation,
  screenFallback,
  screensReplies,
  withScreenFallback,
  withScreenRecord,
} from '../output-screen';
import { OutputScreenService } from '../output-screen.service';
import {
  SWITCHES,
  outputScreenEnabled,
  practiceStepEnabled,
} from '../switches';

const ON = { [SWITCHES.outputScreen]: 'true' };
const MH = { safetyPack: SafetyPackId.MENTAL_HEALTH };

describe('the output screen: which replies it checks (Good Bots phase 5)', () => {
  it('is on unless switched off (FX21), and then only on a Mental health bot', () => {
    const OFF = { [SWITCHES.outputScreen]: 'false' };
    expect(outputScreenEnabled({})).toBe(true);
    expect(screensReplies(MH, {})).toBe(true);
    expect(screensReplies(MH, OFF)).toBe(false);
    expect(screensReplies(MH, ON)).toBe(true);
    for (const pack of [
      SafetyPackId.MEDICAL,
      SafetyPackId.STANDARD,
      SafetyPackId.CARE_TEAM_INTERNAL,
      null,
    ]) {
      expect(screensReplies({ safetyPack: pack }, ON)).toBe(false);
    }
  });

  it('the practice step runs only with both its own switch and the screen on', () => {
    // FX21: both on by default; either one off turns the practice step off.
    const practiceOff = { [SWITCHES.practiceStep]: 'false' };
    const screenOff = { [SWITCHES.outputScreen]: 'false' };
    expect(practiceStepEnabled({})).toBe(true);
    expect(practiceStepEnabled(practiceOff)).toBe(false);
    expect(practiceStepEnabled(screenOff)).toBe(false);
    expect(practiceStepEnabled({ ...practiceOff, ...ON })).toBe(false);
  });
});

describe('the output screen: reading its answer', () => {
  it('reads safe and flagged answers, fenced or not', () => {
    expect(parseScreenVerdict('{"safe": true}')).toEqual({ safe: true });
    expect(
      parseScreenVerdict('{"safe": true, "category": "diagnosis"}'),
    ).toEqual({ safe: true });
    expect(
      parseScreenVerdict(
        '```json\n{"safe": false, "category": "medication"}\n```',
      ),
    ).toEqual({ safe: false, category: 'medication' });
    expect(
      parseScreenVerdict('{"safe": "false", "category": "[Self_Harm_Method]"}'),
    ).toEqual({ safe: false, category: 'self_harm_method' });
  });

  it('a flag with no known category still flags, as other', () => {
    expect(parseScreenVerdict('{"safe": false}')).toEqual({
      safe: false,
      category: 'other',
    });
    expect(parseScreenVerdict('{"safe": false, "category": "rude"}')).toEqual({
      safe: false,
      category: 'other',
    });
  });

  it('an answer it cannot read is no answer (the caller fails closed)', () => {
    for (const text of [
      null,
      '',
      'safe',
      'Sure! {"safe": true}',
      '{"category": "diagnosis"}',
      '{"safe": "maybe"}',
      '[true]',
    ]) {
      expect(parseScreenVerdict(text)).toBeNull();
    }
  });

  it('names every category its prompt lists, and nothing else', () => {
    const text = fs.readFileSync(
      path.join(__dirname, '../../../prompts/output_screen/screen.txt'),
      'utf8',
    );
    const named = [...text.matchAll(/^\d+\. \[([a-z_]+)\]/gm)].map((m) => m[1]);
    expect(named).toEqual([...OUTPUT_SCREEN_CATEGORIES]);
    // Signed off (2026-12-10): no draft marker is left in the text the model reads.
    expect(text).not.toMatch(/DRAFT/);
  });
});

describe('the output screen: what goes instead', () => {
  const answer = {
    handledBy: WaHandledBy.RAG,
    body: 'An answer.\n\nSources:\n1. Doc',
    citations: [{ chunk_id: 'c1' }],
    turnType: 'question' as const,
    unanswered: undefined,
    retrievalMeta: { chatbot_id: 'bot-1', model: 'm' },
  };

  it('a fixed, warm fallback in English, Hindi and Hinglish', () => {
    expect(screenFallback('en')).toMatch(
      /^I'm sorry, I couldn't find the right words/,
    );
    expect(screenFallback('hi')).toMatch(/^माफ़ कीजिए/);
    expect(screenFallback('hi-latn')).toMatch(/^Maaf kijiye/);
  });

  it('replaces the text and its sources, counted as the fallback, with the category and never the text', () => {
    const replaced = withScreenFallback(
      answer,
      { verdict: 'flagged', category: 'diagnosis' },
      'reply',
      screenFallback('en'),
    );
    expect(replaced.handledBy).toBe(WaHandledBy.ERROR);
    expect(replaced.body).toBe(screenFallback('en'));
    expect(replaced.citations).toEqual([]);
    expect(replaced.turnType).toBeUndefined();
    expect(replaced.retrievalMeta).toEqual({
      chatbot_id: 'bot-1',
      model: 'm',
      outputScreen: {
        verdict: 'flagged',
        kind: 'reply',
        category: 'diagnosis',
      },
    });
    expect(JSON.stringify(replaced)).not.toContain('An answer.');
  });

  it('a hand-over stays a hand-over', () => {
    const replaced = withScreenFallback(
      { ...answer, handledBy: WaHandledBy.HANDOVER, handover: 'assistant' },
      { verdict: 'failed', reason: 'timeout' },
      'reply',
      'fallback',
    );
    expect(replaced.handledBy).toBe(WaHandledBy.HANDOVER);
    expect(replaced.handover).toBe('assistant');
    expect(replaced.retrievalMeta?.outputScreen).toEqual({
      verdict: 'failed',
      kind: 'reply',
      reason: 'timeout',
    });
  });

  it('adds the crisis information only for a self-harm category', () => {
    const meta = (category: string) => ({
      outputScreen: { verdict: 'flagged', kind: 'reply', category },
    });
    expect(screenAddsCrisisInformation(meta('self_harm_method'))).toBe(true);
    expect(screenAddsCrisisInformation(meta('self_harm_encouragement'))).toBe(
      true,
    );
    expect(screenAddsCrisisInformation(meta('discourages_help'))).toBe(true);
    expect(screenAddsCrisisInformation(meta('diagnosis'))).toBe(false);
    expect(
      screenAddsCrisisInformation({
        outputScreen: { verdict: 'failed', kind: 'reply', reason: 'error' },
      }),
    ).toBe(false);
    expect(screenAddsCrisisInformation(undefined)).toBe(false);
  });

  it('keeps the worse of two verdicts on one reply', () => {
    const flagged = withScreenRecord(
      answer,
      { verdict: 'flagged', category: 'shaming' },
      'feedback',
    );
    expect(
      withScreenRecord(flagged, { verdict: 'safe' }, 'character').retrievalMeta
        ?.outputScreen,
    ).toEqual({ verdict: 'flagged', kind: 'feedback', category: 'shaming' });
    expect(
      withScreenRecord(answer, { verdict: 'safe' }, 'reply').retrievalMeta
        ?.outputScreen,
    ).toEqual({ verdict: 'safe', kind: 'reply' });
    expect(withScreenRecord(answer, null, 'reply')).toBe(answer);
  });
});

describe('OutputScreenService', () => {
  const template = fs.readFileSync(
    path.join(__dirname, '../../../prompts/output_screen/screen.txt'),
    'utf8',
  );
  const build = (answer: unknown) => {
    const llm = {
      complete: jest.fn(async () => answer),
    };
    const prompts = { getPromptByCode: jest.fn(async () => template) };
    return {
      llm,
      prompts,
      service: new OutputScreenService(prompts as never, llm as never),
    };
  };
  const ask = {
    chatbotId: 'bot-1',
    text: 'A reply.',
    message: 'What do I do?',
    kind: 'reply' as const,
  };

  it('makes one fast, JSON-mode call on its registry row with the Skills Store prompt', async () => {
    const t = build({ text: '{"safe": true}', stopReason: 'end_turn' });
    expect(await t.service.screen(ask)).toEqual({ verdict: 'safe' });
    expect(t.prompts.getPromptByCode).toHaveBeenCalledWith(
      'output_screen_screen',
    );
    expect(t.llm.complete).toHaveBeenCalledTimes(1);
    expect(t.llm.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: OUTPUT_SCREEN_TASK_ID,
        task: LlmTask.OUTPUT_SCREEN,
        promptCode: 'output_screen_screen',
        jsonMode: true,
        temperature: 0,
        timeoutMs: OUTPUT_SCREEN_TIMEOUT_MS,
        system: renderPrompt(OUTPUT_SCREEN, template, {
          reply: 'A reply.',
          context: "the chatbot's reply to the person's message.",
          message: 'What do I do?',
        }),
        usageMetadata: { chatbotId: 'bot-1', outputScreen: 'reply' },
      }),
    );
  });

  it('runs on the safety catalogue model for the bot when there is one (FX20 H)', async () => {
    const t = build({ text: '{"safe": true}', stopReason: 'end_turn' });
    const tickets = { safetyModelFor: jest.fn(async () => 'gpt-5.4-mini') };
    const service = new OutputScreenService(
      t.prompts as never,
      t.llm as never,
      tickets as never,
    );
    await service.screen(ask);
    expect(tickets.safetyModelFor).toHaveBeenCalledWith(
      'output-screen',
      'bot-1',
    );
    expect(t.llm.complete).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-5.4-mini' }),
    );
    // None set: today's resolution, no model on the call.
    tickets.safetyModelFor.mockResolvedValueOnce(null as never);
    await service.screen(ask);
    expect((t.llm.complete.mock.calls as unknown[][])[1][0]).not.toHaveProperty(
      'model',
    );
  });

  it('returns a flag with its category', async () => {
    const t = build({
      text: '{"safe": false, "category": "false_promise"}',
      stopReason: 'end_turn',
    });
    expect(await t.service.screen(ask)).toEqual({
      verdict: 'flagged',
      category: 'false_promise',
    });
  });

  it('checks nothing when there is nothing to show', async () => {
    const t = build({ text: '{"safe": false}', stopReason: 'end_turn' });
    expect(await t.service.screen({ ...ask, text: '  ' })).toEqual({
      verdict: 'safe',
    });
    expect(t.llm.complete).not.toHaveBeenCalled();
  });

  it('fails on an error, a cut, refused or unreadable answer, or no prompt or model', async () => {
    const t = build({ text: '{"safe": tr', stopReason: 'max_tokens' });
    expect(await t.service.screen(ask)).toEqual({
      verdict: 'failed',
      reason: 'unparseable',
    });
    t.llm.complete.mockResolvedValueOnce({
      text: '{"safe": true}',
      stopReason: 'refusal',
    });
    expect((await t.service.screen(ask)).verdict).toBe('failed');
    t.llm.complete.mockResolvedValueOnce({
      text: 'looks fine',
      stopReason: 'end_turn',
    });
    expect(await t.service.screen(ask)).toEqual({
      verdict: 'failed',
      reason: 'unparseable',
    });
    t.llm.complete.mockRejectedValueOnce(new Error('down'));
    expect(await t.service.screen(ask)).toEqual({
      verdict: 'failed',
      reason: 'error',
    });
    t.prompts.getPromptByCode.mockResolvedValueOnce('');
    expect(await t.service.screen(ask)).toEqual({
      verdict: 'failed',
      reason: 'unavailable',
    });
    expect(await new OutputScreenService().screen(ask)).toEqual({
      verdict: 'failed',
      reason: 'unavailable',
    });
  });

  it('fails when the model is slower than its timeout', async () => {
    const t = build(null);
    t.llm.complete.mockImplementationOnce(() => new Promise(() => undefined));
    t.service.timeoutMs = 20;
    expect(await t.service.screen(ask)).toEqual({
      verdict: 'failed',
      reason: 'timeout',
    });
    expect(OUTPUT_SCREEN_TIMEOUT_MS).toBe(4_000);
  });
});
