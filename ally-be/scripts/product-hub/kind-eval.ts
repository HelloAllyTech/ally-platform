/**
 * Home's one box (12-18): how well the decision model reads what a message is.
 *
 * Synthetic messages, each with its right kind known by construction, including look-alikes
 * ("the PDF should show scores" is a note, "the PDF downloads blank" is broken), Hinglish and short
 * fragments. Each is asked `--runs` times. It reports, per kind and overall, with 95% Wilson
 * intervals:
 *   - acted right: the box acted, on the right kind;
 *   - asked: below the bar, so the person picks (costs a click, never harm);
 *   - acted wrong: the box acted on the wrong kind (the harm; the one to watch);
 *   - flips: messages whose outcome changed between runs.
 *
 *   OPENROUTER_API_KEY=… npx ts-node -T scripts/product-hub/kind-eval.ts --runs 3 [--bar 0.6]
 *
 * Calls OpenRouter (~$0.00002 a message). The messages are synthetic: no real Hub text.
 */
import {
  AUTO_KINDS,
  KIND_READER_MODEL,
  kindQuestion,
  parseKindAnswer,
  type AutoKind,
} from '../../src/product-hub/front-door/hub-kind-reader';
import { DEFAULT_DEFINITIONS } from '../../src/product-hub/decision-rules/definitions.rules';

/** Settings' definitions as they start; edit them here to try a new wording. */
const KIND_QUESTION = kindQuestion(DEFAULT_DEFINITIONS.words);

const CASES: [AutoKind, string][] = [
  // Notes: observations, feedback, wishes. Nobody needs to reply.
  [
    'note',
    'Trainers told me they want to replay just the part of the roleplay where the client got upset.',
  ],
  [
    'note',
    'Supervisors type feedback on their phones and it takes them ten minutes a session.',
  ],
  [
    'note',
    'It would be great if the debrief PDF also showed the learner scores.',
  ],
  ['note', 'Two NGOs asked for bulk upload of learners from a spreadsheet.'],
  [
    'note',
    'Saw a counsellor give up on the Hindi roleplay halfway because the voice was too fast.',
  ],
  ['note', 'Learners keep asking for a dark mode on the mobile app.'],
  ['note', 'partner meeting: they want certificates when a course is done'],
  [
    'note',
    'Trainers ko roleplay ka summary WhatsApp pe chahiye, app kholna mushkil hai',
  ],
  ['note', 'Idea: let supervisors leave voice comments instead of typing'],
  [
    'note',
    'Funders keep asking how many sessions each counsellor did per month.',
  ],
  [
    'note',
    'The new onboarding seemed confusing to the two trainers I watched today.',
  ],
  [
    'note',
    'Maybe the Hub should remind people about questions they passed on.',
  ],
  // Questions: they want an answer now.
  ['question', 'How many ideas are in interview right now?'],
  ['question', 'Is anyone already working on bulk upload of learners?'],
  ['question', 'What did we decide about certificates?'],
  ['question', 'Which partners use the Tamil roleplays the most?'],
  ['question', 'Do we have an Opportunity for voice feedback?'],
  ['question', 'what is the status of OPP-0247'],
  ['question', 'Who owns the debrief work?'],
  ['question', 'kitne learners ne last week roleplay complete kiya?'],
  ['question', 'Why was the leaderboard idea rejected?'],
  ['question', 'When is the next release of the mobile app planned?'],
  ['question', 'Has the PDF export been released yet?'],
  ['question', 'what are the top problems trainers reported this month'],
  // Requests: they ask the Hub itself to do something.
  ['request', 'Link my voice feedback idea to OPP-0032.'],
  ['request', 'Close the idea about dark mode, it is a duplicate.'],
  ['request', 'Summarise the open Opportunities about reporting for me.'],
  ['request', 'Find every idea that mentions certificates.'],
  ['request', 'Merge my two notes about bulk upload into one idea.'],
  ['request', 'Show me what is waiting on me.'],
  ['request', 'Reopen the idea about WhatsApp summaries.'],
  ['request', 'List the ideas I wrote this week'],
  // Broken: not working right now.
  ['broken', 'The debrief PDF downloads blank.'],
  ['broken', 'I get an error when I open the Roadmap page.'],
  ['broken', 'The Hindi roleplay voice cuts off after the first sentence.'],
  ['broken', 'Learners on Android cannot log in since this morning.'],
  [
    'broken',
    'The feedback panel overlaps the Next Challenge button so I cannot press it.',
  ],
  ['broken', 'Session scores show 0 for everyone in the Tamil track.'],
  ['broken', 'app crashes when I tap start roleplay'],
  ['broken', 'Settings page is stuck on loading forever'],
  ['broken', 'roleplay ka audio nahi aa raha, sirf blank screen'],
  ['broken', 'The export button does nothing when I click it.'],
  ['broken', 'Uploaded learners are missing from the list after I refresh.'],
  ['broken', 'Notifications for passed questions never arrive.'],
];

/**
 * `--hard`: look-alikes and messages a person could mean two ways. `null` = ambiguous: acting
 * on any kind is allowed, asking is the better answer; the report counts how often it asks.
 */
const HARD: [AutoKind | null, string][] = [
  ['note', 'Can we add bulk upload of learners?'],
  ['note', "Wouldn't it be nice if trainers could replay roleplays?"],
  ['question', 'Is the PDF blank for everyone or just me?'],
  ['note', 'Learners cannot find the replay button, the screen is confusing'],
  ['broken', 'Replay button missing on the session page since the update'],
  ['note', 'The PDF should show learner scores too'],
  ['broken', 'The PDF is not showing learner scores anymore'],
  ['request', 'Can you close my dark mode idea?'],
  ['question', 'Do we have something for bulk upload already?'],
  ['note', 'voice feedback for supervisors'],
  [null, 'PDF export'],
  [null, 'the summaries thing'],
  [null, 'bulk upload'],
  [null, 'Tamil voices'],
  [null, 'certificates?'],
  [null, 'hmm'],
];

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const RUNS = Number(arg('runs', '3'));
const BAR = Number(arg('bar', '0.6'));

const wilson = (k: number, n: number) => {
  if (!n) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
};

async function ask(words: string) {
  const res = await fetch(
    `${process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'}/systemone`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: KIND_READER_MODEL,
        provider: { data_collection: 'deny' },
        state: words,
        questions: { kind: KIND_QUESTION },
      }),
    },
  );
  const body = await res.json();
  return {
    reading: parseKindAnswer(body),
    cost: Number(body?.usage?.cost) || 0,
  };
}

async function main() {
  if (!process.env.OPENROUTER_API_KEY)
    throw new Error('Set OPENROUTER_API_KEY');
  if (process.argv.includes('--hard')) return hard();
  type Out = 'right' | 'asked' | 'wrong';
  const outs: { kind: AutoKind; words: string; runs: Out[]; tops: string[] }[] =
    [];
  let cost = 0;
  let model = '';
  for (const [kind, words] of CASES) {
    const runs: Out[] = [];
    const tops: string[] = [];
    for (let i = 0; i < RUNS; i++) {
      const { reading, cost: c } = await ask(words);
      cost += c;
      model = reading.model ?? model;
      const ranked = AUTO_KINDS.map(
        (k) => [k, reading.probabilities[k] ?? 0] as const,
      ).sort((a, b) => b[1] - a[1]);
      const [top, p] = ranked[0];
      tops.push(`${top}:${p.toFixed(2)}`);
      // The rule in readKind, with bugs on (a bug off asks, which is never harm).
      runs.push(p < BAR ? 'asked' : top === kind ? 'right' : 'wrong');
    }
    outs.push({ kind, words, runs, tops });
  }
  const line = (label: string, rows: typeof outs) => {
    const all = rows.flatMap((r) => r.runs);
    const n = all.length;
    const f = (o: Out) => {
      const k = all.filter((x) => x === o).length;
      const [lo, hi] = wilson(k, n);
      return `${o} ${k}/${n} (${lo.toFixed(2)}–${hi.toFixed(2)})`;
    };
    const flips = rows.filter((r) => new Set(r.runs).size > 1).length;
    console.log(
      `${label.padEnd(9)} ${f('right')}  ${f('asked')}  ${f('wrong')}  flips ${flips}/${rows.length}`,
    );
  };
  console.log(
    `model ${model}, bar ${BAR}, ${RUNS} runs, ${CASES.length} messages, $${cost.toFixed(4)}`,
  );
  for (const k of AUTO_KINDS)
    line(
      k,
      outs.filter((o) => o.kind === k),
    );
  line('all', outs);
  console.log('\nacted wrong or asked:');
  for (const o of outs.filter((x) => x.runs.some((r) => r !== 'right'))) {
    console.log(
      `  [${o.kind}] ${o.runs.join(',')} ${o.tops.join(' ')} | ${o.words.slice(0, 70)}`,
    );
  }
}

async function hard() {
  for (const [kind, words] of HARD) {
    const tops: string[] = [];
    const outs: string[] = [];
    for (let i = 0; i < RUNS; i++) {
      const { reading } = await ask(words);
      const ranked = AUTO_KINDS.map(
        (k) => [k, reading.probabilities[k] ?? 0] as const,
      ).sort((a, b) => b[1] - a[1]);
      const [top, p] = ranked[0];
      tops.push(`${top}:${p.toFixed(2)}`);
      outs.push(
        p < BAR
          ? 'asked'
          : kind === null
            ? 'acted'
            : top === kind
              ? 'right'
              : 'WRONG',
      );
    }
    console.log(
      `[${kind ?? 'ambiguous'}] ${outs.join(',')} ${tops.join(' ')} | ${words}`,
    );
  }
}

void main();
