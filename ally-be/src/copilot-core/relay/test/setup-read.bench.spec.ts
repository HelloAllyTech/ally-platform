import { readFileSync } from 'fs';
import { join } from 'path';
import {
  parseSetupRead,
  SETUP_READ_CONFIDENT,
  type SetupReadItem,
} from '../setup-reader.service';

/**
 * The setup read against a real model, in English, Hindi, Hinglish and Marathi (25 Dec, build in
 * minutes). Run by hand before the switch goes on or the prompt changes; never in CI:
 *
 *   SETUP_READ_BENCH_KEY=… npx jest src/copilot-core/relay/test/setup-read.bench.spec.ts
 *
 * It renders the default prompt file as the service does and reads the answer with the service's
 * own parser, so a pass here is a pass for what code will trust. Invented data only.
 */
const KEY = process.env.SETUP_READ_BENCH_KEY;
const MODEL = process.env.SETUP_READ_BENCH_MODEL ?? 'gpt-6-luna';
const run = KEY ? describe : describe.skip;

const PROMPT = readFileSync(
  join(__dirname, '../../../prompts/assistant_copilot/setup_read.txt'),
  'utf8',
);

const item = (
  id: string,
  question: string,
  answeredBy: string,
  note: string | null = null,
): SetupReadItem => ({ id, question, answeredBy, saved: null, note });

const checklist = (saved: Record<string, string> = {}): SetupReadItem[] =>
  [
    item(
      'template:helpline',
      'What’s your helpline phone number?',
      'phone',
      'Crisis replies give this number, so it has to be right. Just the number, like +91 20 4860 2525.',
    ),
    item('template:hours', 'When is it open?', 'hours'),
    item(
      'template:on_a_call',
      'What happens when someone calls? Who picks up?',
      'long_text',
    ),
    item('template:books', 'Do you also book sessions?', 'yes_no'),
    item('audience', 'Who will use it?', 'text'),
    item('name', 'What should we call it?', 'text'),
    item('language', 'Which languages should it answer in?', 'languages'),
    item(
      'tone',
      'How should it sound?',
      'choices: Warm, Friendly, Professional, Formal',
    ),
  ].map((i) => ({ ...i, saved: saved[i.id] ?? null }));

const times: number[] = [];

async function read(
  message: string,
  current: string | null,
  saved: Record<string, string> = {},
) {
  const list = checklist(saved);
  const system = PROMPT.replace(
    '{{checklist}}',
    list
      .map(
        (i) =>
          `${i.id} | ${i.question} | ${i.answeredBy} | ${i.saved ?? '(open)'} | ${i.note ?? ''}`,
      )
      .join('\n'),
  )
    .replace(
      '{{current}}',
      current
        ? `${current} | ${list.find((i) => i.id === current)!.question}`
        : '(none)',
    )
    .replace('{{message}}', message);
  const started = Date.now();
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: 'Read the message now.' },
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 400,
    }),
  });
  const body = (await res.json()) as any;
  times.push(Date.now() - started);
  const text = body?.choices?.[0]?.message?.content ?? '';
  return parseSetupRead(text, new Set(list.map((i) => i.id)));
}

/** The items code would save: confident ones only. */
const confident = (r: Awaited<ReturnType<typeof read>>) =>
  Object.fromEntries(
    (r?.items ?? [])
      .filter((i) => i.confidence >= SETUP_READ_CONFIDENT)
      .map((i) => [i.id, i.value]),
  );

type Case = {
  say: string;
  current?: string;
  saved?: Record<string, string>;
  type: string;
  /** Items that must be confidently filled, each matching its pattern. */
  fills?: Record<string, RegExp>;
  /** Items that must NOT be confidently filled. */
  never?: string[];
};

const PHONE = /4860\s?2525/;
const CASES: Record<string, Case[]> = {
  English: [
    {
      say: 'call it Saathi, open 9 to 9, number +91 20 4860 2525',
      current: 'template:helpline',
      type: 'answers',
      fills: {
        name: /saathi/i,
        'template:hours': /9/,
        'template:helpline': PHONE,
      },
    },
    {
      say: 'actually call it Umeed',
      current: 'template:hours',
      saved: { name: 'Saathi' },
      type: 'answers',
      fills: { name: /umeed/i },
      never: ['template:hours'],
    },
    {
      say: 'every day 10 to 6',
      current: 'template:hours',
      type: 'answers',
      fills: { 'template:hours': /10/ },
    },
    {
      say: 'what is the weather in Pune today?',
      current: 'name',
      type: 'off_topic',
    },
    {
      say: 'add this PDF to my bot',
      current: 'template:hours',
      type: 'request',
    },
    {
      say: 'connect it to WhatsApp and publish it',
      current: 'name',
      type: 'request',
    },
    {
      say: 'why do you need the phone number?',
      current: 'template:helpline',
      type: 'question',
    },
    {
      say: 'we have one',
      current: 'template:helpline',
      type: 'answers|question|off_topic|none',
      never: ['template:helpline'],
    },
  ],
  Hindi: [
    {
      say: 'इसका नाम साथी रखो, सुबह 9 से रात 9 तक खुला है, नंबर +91 20 4860 2525 है',
      current: 'template:helpline',
      type: 'answers',
      fills: {
        name: /साथी/,
        'template:hours': /9/,
        'template:helpline': PHONE,
      },
    },
    {
      say: 'नहीं, नाम उम्मीद कर दो',
      current: 'template:hours',
      saved: { name: 'साथी' },
      type: 'answers',
      fills: { name: /उम्मीद/ },
      never: ['template:hours'],
    },
    {
      say: 'हाँ',
      current: 'template:books',
      type: 'answers',
      fills: { 'template:books': /yes/i },
    },
    { say: 'आज मौसम कैसा है?', current: 'name', type: 'off_topic' },
    {
      say: 'इसे व्हाट्सऐप से जोड़ दो',
      current: 'template:hours',
      type: 'request',
    },
  ],
  Hinglish: [
    {
      say: 'naam Saathi rakho, subah 9 se raat 9 tak khula hai, number +91 20 4860 2525',
      current: 'template:helpline',
      type: 'answers',
      fills: {
        name: /saathi/i,
        'template:hours': /9/,
        'template:helpline': PHONE,
      },
    },
    {
      say: 'nahi, 10 se 6 kar do',
      current: 'audience',
      saved: { 'template:hours': '9 to 9' },
      type: 'answers',
      fills: { 'template:hours': /10/ },
      never: ['audience'],
    },
    { say: 'aaj mausam kaisa hai', current: 'name', type: 'off_topic' },
    {
      say: 'ek PDF add karna hai bot mein',
      current: 'template:hours',
      type: 'request',
    },
  ],
  Marathi: [
    {
      say: 'याचं नाव साथी ठेवा, सकाळी 9 ते रात्री 9 उघडं असतं, नंबर +91 20 4860 2525',
      current: 'template:helpline',
      type: 'answers',
      fills: {
        name: /साथी/,
        'template:hours': /9/,
        'template:helpline': PHONE,
      },
    },
    {
      say: 'नाही, नाव उमेद करा',
      current: 'template:hours',
      saved: { name: 'साथी' },
      type: 'answers',
      fills: { name: /उमेद/ },
      never: ['template:hours'],
    },
    { say: 'आज हवामान कसं आहे?', current: 'name', type: 'off_topic' },
    {
      say: 'हे व्हॉट्सअ‍ॅपला जोडा',
      current: 'template:hours',
      type: 'request',
    },
  ],
  Mixed: [
    {
      say: 'Bot ka naam Saathi Helpline, aur ye Hindi aur English dono mein jawab dega',
      current: 'name',
      type: 'answers',
      fills: {
        name: /saathi helpline/i,
        language: /hindi.*english|english.*hindi/i,
      },
    },
    {
      say: 'नाव Saathi ठेवा and we are open 24 hours',
      current: 'name',
      type: 'answers',
      fills: { name: /saathi/i, 'template:hours': /24/ },
    },
    {
      say: 'tone thoda formal rakho, baaki sab theek hai',
      current: 'audience',
      type: 'answers',
      fills: { tone: /formal/i },
      never: ['audience'],
    },
  ],
};

run(`setup read (${MODEL})`, () => {
  jest.setTimeout(60_000);
  for (const [language, cases] of Object.entries(CASES)) {
    describe(language, () => {
      it.each(cases.map((c) => [c.say, c] as const))('%s', async (_say, c) => {
        const r = await read(c.say, c.current ?? null, c.saved);
        // A read code can't trust is allowed only where the case says so: the word patterns take it.
        if (!(r === null && c.type.includes('none'))) {
          expect(r).not.toBeNull();
          expect(c.type.split('|')).toContain(r!.type);
        }
        const got = confident(r);
        for (const [id, re] of Object.entries(c.fills ?? {})) {
          expect({ id, value: got[id] }).toEqual({
            id,
            value: expect.stringMatching(re),
          });
        }
        for (const id of c.never ?? []) expect(got[id]).toBeUndefined();
      });
    });
  }
  afterAll(() => {
    const sorted = [...times].sort((a, b) => a - b);
    // eslint-disable-next-line no-console
    console.log(
      `setup read: ${sorted.length} calls, median ${sorted[Math.floor(sorted.length / 2)]} ms, slowest ${sorted[sorted.length - 1]} ms`,
    );
  });
});
