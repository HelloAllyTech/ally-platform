/**
 * DEV ONLY — a SYNTHETIC handbook for building and testing the reader without the
 * backend. Every word here was invented for this fixture. It is not drawn from,
 * and does not paraphrase, any real document, and it must never be served to
 * readers: it is reachable only through the dev-only fixture switch and from tests.
 */
import type { Level } from "../types";

export type SampleChapter = {
  id: string;
  slug: string;
  title: string;
  level: Level;
  readingMinutes: number;
  revision: number;
  meaningfulRevision: number;
  firstPublishedAt: string;
  lastUpdatedAt: string;
  whatChanged: string | null;
  inShort: string;
  bodyMd: string;
  takeaways: string[];
  glossary: { term: string; definition: string }[];
  related: string[]; // chapter ids
};

export type SampleSub = { id: string; slug: string; title: string; chapters: SampleChapter[] };
export type SampleSection = { id: string; slug: string; title: string; subs: SampleSub[] };

const SEPT = "2026-09-15T09:00:00.000Z";
const RECENT = "2026-11-24T09:00:00.000Z";

const ch = (
  c: Partial<SampleChapter> & Pick<SampleChapter, "id" | "slug" | "title" | "inShort" | "bodyMd">,
): SampleChapter => ({
  level: "beginner",
  readingMinutes: 5,
  revision: 1,
  meaningfulRevision: 1,
  firstPublishedAt: SEPT,
  lastUpdatedAt: SEPT,
  whatChanged: null,
  takeaways: [],
  glossary: [],
  related: [],
  ...c,
});

const filler = (topic: string) => `
## A closer look

Most of the confusion around ${topic} comes from treating it as a single switch. In practice it is a set of small decisions, each of which you can reason about on its own. Start with the decision that is cheapest to change, try it with real examples, and only then move on to the next one.

A useful habit is to write down, before you start, what "good enough" would look like. Teams that skip this step tend to keep adjusting forever, because there is no point at which they can say they are done.

## In practice

Take a team that wants to try ${topic} for the first time. They pick one narrow task, gather twenty real examples, and agree in advance how they will judge the results. After a week they know far more than any amount of reading could have told them — including which of their assumptions were wrong.
`;

export const SAMPLE_BOOK = {
  slug: "ai",
  title: "The Handbook on AI, Product and Technology",
  tagline: "Plain-language chapters you can read in one sitting.",
  aboutText:
    "A practical guide for people who build, buy or work alongside AI products. It starts from zero and goes as deep as you want.",
  version: 7,
  publishedAt: "2026-11-28T09:00:00.000Z",
  newWindowDays: 30,
};

export const SAMPLE_SECTIONS: SampleSection[] = [
  {
    id: "s-foundations",
    slug: "foundations",
    title: "Foundations",
    subs: [
      {
        id: "u-how-ai-works",
        slug: "how-ai-works",
        title: "How AI works",
        chapters: [
          ch({
            id: "c-what-is-ai",
            slug: "what-is-ai",
            title: "What is AI, really?",
            readingMinutes: 6,
            inShort:
              "Today's AI systems are programs that learn patterns from examples instead of following rules someone wrote by hand. That makes them flexible, and it also makes them hard to predict.",
            glossary: [
              {
                term: "model",
                definition:
                  "The learned part of an AI system: a large set of numbers that turns an input into an output.",
              },
              {
                term: "training",
                definition:
                  "The process of adjusting a model's numbers using many examples, so its outputs get closer to what we want.",
              },
            ],
            takeaways: [
              "Modern AI learns patterns from examples; nobody writes its rules by hand.",
              "A model is good at what its examples covered and unreliable outside them.",
              '"AI" names a family of techniques, not a single thing that thinks.',
            ],
            related: ["c-how-models-learn", "c-where-ai-helps"],
            bodyMd: `## Why it matters

You will hear "AI" used for everything from a spam filter to a system that writes essays. If you can tell what is actually going on underneath, you can ask better questions, spot overblown claims and decide where it is worth using.

## Rules versus examples

Traditional software follows rules a person wrote: *if the order total is over 100, apply free delivery*. Every behaviour can be traced to a line of code.

An AI **model** works differently. Instead of rules, it is shown many examples — emails marked as spam or not, photos labelled with what is in them — and it adjusts itself until its answers match the examples. That adjustment is called **training**. Nobody writes down what makes an email spam; the model works it out.

Think of the difference between memorising a phrasebook and learning a language by living somewhere. The phrasebook is precise but brittle. Immersion is flexible, but you can't always explain why you said what you said.

## A worked example

Imagine sorting customer messages into *billing*, *delivery* and *other*. A rule-based version needs someone to list keywords for each. A trained model is given a few thousand messages that people have already sorted. It then handles phrasings nobody listed — and occasionally makes a confident mistake nobody would have predicted.

:::deeper The three families you'll hear about
Most current systems fall into three broad families. **Classifiers** pick a label from a fixed list. **Predictors** estimate a number, such as next week's demand. **Generative models** produce new text, images or audio. Generative models are the newest and the most talked about, but the first two quietly run a great deal of everyday software.

The families share one idea — learn from examples — and differ mostly in what they produce and how they are checked.
:::

## What AI is not

It is not a mind, and it does not "know" things the way a person does. It produces outputs that are likely given its training. Often that is extremely useful; sometimes it is fluent and wrong.
`,
          }),
          ch({
            id: "c-how-models-learn",
            slug: "how-models-learn",
            title: "How AI models learn",
            readingMinutes: 8,
            revision: 3,
            meaningfulRevision: 3,
            lastUpdatedAt: "2026-11-28T09:00:00.000Z",
            whatChanged: "Now covers how people's ratings are used to refine a model.",
            inShort:
              "A model learns by making a guess, measuring how wrong it was, and nudging itself to be a little less wrong — millions of times. What it ends up good at depends almost entirely on what it was shown.",
            glossary: [
              {
                term: "training data",
                definition:
                  "The collection of examples a model learns from. Its gaps and biases become the model's gaps and biases.",
              },
              {
                term: "loss",
                definition:
                  "A single number that says how wrong the model's guesses were on a batch of examples. Training tries to make it smaller.",
              },
              {
                term: "fine-tuning",
                definition:
                  "Extra training on a smaller, focused set of examples, to adapt a general model to a particular job.",
              },
            ],
            takeaways: [
              "Learning is repeated guess → measure → adjust, at enormous scale.",
              "The training data decides what the model is good at and what it gets wrong.",
              "General models are often adapted to a job with fine-tuning and human ratings.",
              "More data helps only if it covers the situations you care about.",
            ],
            related: ["c-what-is-ai", "c-data-and-bias", "c-tokens"],
            bodyMd: `## Why it matters

When a model surprises you — brilliantly or badly — the explanation is almost always in how it learned. Knowing the basic loop helps you predict where a system will be strong and where it will stumble.

## The learning loop

Every model starts out making random guesses. Training repeats four steps:

1. Show the model an example from the **training data**.
2. Let it make a guess.
3. Measure how wrong the guess was. That measure is called the **loss**.
4. Adjust the model's numbers slightly, in the direction that would have made the guess less wrong.

Do this millions of times and the guesses become good — on examples like the ones it saw.

\`\`\`mermaid alt="A loop of four steps: show an example, the model guesses, measure the error, adjust the model, then back to showing an example." caption="The training loop: each pass makes the model slightly less wrong."
flowchart LR
  A[Example] --> B[Guess]
  B --> C[Measure error]
  C --> D[Adjust]
  D --> A
\`\`\`

A good everyday comparison is learning to throw darts. Nobody hands you an equation. You throw, see where it lands, adjust, and throw again.

## A worked example

Suppose a model is learning to estimate delivery times. It guesses 3 days for an order that took 5. The loss records a two-day miss, and the model shifts its numbers so that, for similar orders, it would guess a bit longer next time. After thousands of orders it has picked up patterns — weekends, distance, product size — that nobody listed for it.

## Adapting a general model

Large general models are expensive to train from scratch, so most products start from one and adapt it. **Fine-tuning** continues training on a smaller set of examples for a specific job, such as answering in a company's tone.

A newer step uses people's judgements directly. Reviewers compare two answers and pick the better one; the model is then adjusted towards answers people prefer. This is how many assistants learn to be more helpful and to decline harmful requests.

:::deeper Why "more data" isn't always better
More examples help only when they cover the situations the model will face. A million examples of one kind of customer won't teach a model about a second kind. Duplicated or low-quality examples can even make things worse, because the model learns their quirks as if they were patterns.

There is also a limit to what scale buys. Past a point, each extra batch of similar data improves the model less than the one before, while the cost keeps rising.
:::

:::views Do bigger models always do better?
**One view:** Scale is the main driver of progress. Larger models trained on more data have repeatedly gained abilities that smaller ones lacked, so the safest bet is to keep scaling.

**Another view:** Gains from size are slowing and getting more expensive. Better data, better training methods and narrower, well-tested models often beat a bigger general one for a real product.
:::

## Where it goes wrong

A model learns whatever pattern most reliably reduces its loss — even an accidental one. If every photo of a husky in the training data had snow in the background, the model may learn "snow" rather than "husky". This is why the next chapter is about data.
`,
          }),
          ch({
            id: "c-tokens",
            slug: "tokens-and-context",
            title: "Tokens and context windows",
            readingMinutes: 5,
            inShort:
              "Language models read and write in small pieces called tokens, and can only pay attention to a limited number of them at once. That limit explains a lot of their odd behaviour.",
            glossary: [
              {
                term: "token",
                definition:
                  "A small piece of text — often part of a word — that a language model reads or writes in one step.",
              },
              {
                term: "context window",
                definition:
                  "The most tokens a model can consider at once: your instructions, any documents, the conversation so far and its answer.",
              },
            ],
            takeaways: [
              "Models process text as tokens, roughly three-quarters of a word each in English.",
              "Everything the model considers must fit in its context window.",
              "Cost and speed usually scale with the number of tokens in and out.",
            ],
            related: ["c-how-models-learn", "c-cost"],
            bodyMd: `## Why it matters

Tokens are the unit that language models are priced, limited and measured in. Once you think in tokens, many puzzling behaviours — a model "forgetting" the start of a long chat, or a bill that grew overnight — make sense.

## What a token is

A **token** is a chunk of text: sometimes a whole short word, often part of a longer one, sometimes a punctuation mark. In English, a token averages about three-quarters of a word, so 1,000 words is roughly 1,300 tokens.

| Text | Roughly how many tokens |
|---|---|
| "Hello" | 1 |
| "Unbelievably" | 3 |
| A typical email (150 words) | 200 |
| This chapter | 1,000 |

## The context window

A model's **context window** is how many tokens it can take into account at once. Your instructions, any pasted material, the conversation so far and the answer it is writing all share that space. When a conversation outgrows it, the oldest parts fall out — which is why a model can lose track of something you said an hour ago.

:::deeper Why some languages cost more
Tokenisers are built from the text they were trained on, which has historically been mostly English. Words in other languages are often split into more pieces, so the same sentence can cost more tokens — and therefore more money and more of the context window — in Hindi or Tamil than in English.
:::

## A worked example

A support assistant is given a 40-page policy document on every question. If the document alone is 30,000 tokens, every single answer pays for those tokens again. Sending only the relevant pages — the idea behind retrieval, covered later — cuts cost and often improves answers.
`,
          }),
        ],
      },
      {
        id: "u-data",
        slug: "data",
        title: "Data",
        chapters: [
          ch({
            id: "c-data-and-bias",
            slug: "data-and-bias",
            title: "Data and bias",
            readingMinutes: 7,
            level: "mixed",
            inShort:
              "A model can only be as fair and as accurate as the examples it learned from. Bias usually enters quietly, through what was collected, who labelled it and what was left out.",
            glossary: [
              {
                term: "bias",
                definition:
                  "A systematic tilt in a model's outputs that favours or disadvantages some group or situation.",
              },
            ],
            takeaways: [
              "Bias usually comes from the data, not from anyone's intent.",
              "Check results separately for the groups you care about, not just on average.",
              "Fixing the data is usually more effective than patching the model.",
            ],
            related: ["c-how-models-learn", "c-explaining"],
            bodyMd: `## Why it matters

When an AI system treats people unfairly, the cause is rarely a malicious rule. It is usually **bias** inherited from the examples. Knowing where it comes from tells you where to look.

## Three common sources

- **What was collected.** If most examples come from one city, one age group or one accent, the model will be best for them.
- **Who labelled it.** Labels reflect the judgement of the people who wrote them, including their blind spots.
- **What was left out.** Rare situations may be missing entirely, so the model has no idea how to handle them.
${filler("checking a dataset")}
:::deeper Measuring fairness
There is no single fairness number. You can compare error rates between groups, compare how often each group gets a positive outcome, or check whether a group is consistently over- or under-estimated. These measures can conflict, so a team has to decide which one matters for its product — and write that decision down.
:::
`,
          }),
        ],
      },
    ],
  },
  {
    id: "s-building",
    slug: "building",
    title: "Building with AI",
    subs: [
      {
        id: "u-prompting",
        slug: "prompting",
        title: "Prompting",
        chapters: [
          ch({
            id: "c-writing-prompts",
            slug: "writing-prompts",
            title: "Writing a good prompt",
            readingMinutes: 6,
            inShort:
              "A prompt is a brief for a capable newcomer. Say what you want, who it's for, what good looks like and what to avoid — the same things you'd tell a person.",
            glossary: [
              {
                term: "prompt",
                definition:
                  "The instructions and material you give a language model to produce an answer.",
              },
            ],
            takeaways: [
              "Write prompts like a brief for a smart newcomer.",
              "Show the format you want.",
              "Test with real, messy inputs.",
            ],
            related: ["c-examples", "c-tokens"],
            bodyMd: `## Why it matters

The same model can give a vague answer or an excellent one depending on how it is asked. A **prompt** is the cheapest thing to improve.
${filler("prompt writing")}`,
          }),
          ch({
            id: "c-examples",
            slug: "giving-examples",
            title: "Giving a model examples",
            readingMinutes: 4,
            inShort:
              "Showing two or three worked examples inside the prompt often teaches a model the format and tone you want faster than describing them.",
            takeaways: [
              "Examples beat descriptions for format and tone.",
              "Vary your examples so the model doesn't copy one too closely.",
            ],
            related: ["c-writing-prompts"],
            bodyMd: `## Why it matters

Describing a format in words is surprisingly hard. Showing it is easy.
${filler("examples in prompts")}`,
          }),
        ],
      },
      {
        id: "u-tools",
        slug: "connecting-tools",
        title: "Connecting to your data and tools",
        chapters: [
          ch({
            id: "c-retrieval",
            slug: "retrieval",
            title: "Answering from your own information",
            readingMinutes: 7,
            level: "intermediate",
            inShort:
              "Instead of hoping a model remembers your facts, look them up first and hand the relevant passages to the model with the question.",
            glossary: [
              {
                term: "retrieval",
                definition:
                  "Finding the passages most relevant to a question and giving them to the model along with it.",
              },
            ],
            takeaways: [
              "Look facts up, then ask the model to answer from them.",
              "Retrieval quality limits answer quality.",
            ],
            related: ["c-tokens", "c-hallucination"],
            bodyMd: `## Why it matters

Models don't know your policies, prices or products. **Retrieval** lets them answer from those anyway, and makes it possible to check where an answer came from.
${filler("retrieval")}`,
          }),
          ch({
            id: "c-tool-use",
            slug: "tool-use",
            title: "Letting a model use tools",
            readingMinutes: 6,
            level: "intermediate",
            firstPublishedAt: RECENT,
            lastUpdatedAt: RECENT,
            inShort:
              "A model can be allowed to call tools — a calculator, a search, your booking system — and use the results. Each tool is a new power and a new risk.",
            takeaways: [
              "Tools let models act, not just talk.",
              "Give each tool the least access it needs.",
              "Confirm with a person before anything irreversible.",
            ],
            related: ["c-retrieval", "c-privacy"],
            bodyMd: `## Why it matters

A model that can only write text can't check today's stock level. Give it a tool and it can — which also means it can make mistakes that have consequences.
${filler("tool use")}`,
          }),
        ],
      },
    ],
  },
  {
    id: "s-product",
    slug: "product",
    title: "Product decisions",
    subs: [
      {
        id: "u-use-cases",
        slug: "use-cases",
        title: "Choosing a use case",
        chapters: [
          ch({
            id: "c-where-ai-helps",
            slug: "where-ai-helps",
            title: "Where AI helps, and where it doesn't",
            readingMinutes: 6,
            inShort:
              "AI earns its place where mistakes are cheap to catch and the work is repetitive but varied. It struggles where every error is costly and nobody checks.",
            takeaways: [
              "Start where errors are cheap and easy to spot.",
              "Keep a person in the loop where errors are costly.",
            ],
            related: ["c-evaluating", "c-what-is-ai"],
            bodyMd: `## Why it matters

The most common AI project failure isn't technical. It's picking a problem where AI's strengths don't matter and its weaknesses do.
${filler("choosing a use case")}`,
          }),
          ch({
            id: "c-evaluating",
            slug: "evaluating",
            title: "Evaluating AI products",
            readingMinutes: 9,
            level: "intermediate",
            firstPublishedAt: RECENT,
            lastUpdatedAt: RECENT,
            inShort:
              "You can't improve what you don't measure, and with AI a demo proves very little. Build a small, honest test set from real cases and check every change against it.",
            glossary: [
              {
                term: "test set",
                definition:
                  "A fixed collection of real examples, with agreed good answers, used to check a system after every change.",
              },
            ],
            takeaways: [
              "A great demo is one example; a test set is evidence.",
              "Build the test set from real, messy cases — including the hard ones.",
              "Re-run it after every change, and track it over time.",
            ],
            related: ["c-where-ai-helps", "c-hallucination"],
            bodyMd: `## Why it matters

AI systems fail unevenly: superb on one input, poor on the next. Without a consistent way to check them, every change is a guess.

## Start with a test set

A **test set** is a fixed list of real inputs with agreed good answers. Fifty well-chosen cases beat five hundred easy ones. Include the awkward requests, the ambiguous ones and the ones that went wrong last month.
${filler("evaluation")}
:::views Should people or models grade the answers?
Having a model grade answers is fast and cheap, so you can check every change. Its judgements are consistent but can share the blind spots of the system being tested.

People catch subtler problems and know what actually matters to users. They are slower, costlier and disagree with each other more than you might expect.
:::
`,
          }),
        ],
      },
      {
        id: "u-cost",
        slug: "cost-and-speed",
        title: "Cost and speed",
        chapters: [
          ch({
            id: "c-cost",
            slug: "what-ai-costs",
            title: "What AI costs to run",
            readingMinutes: 5,
            inShort:
              "Most of the running cost of a language-model feature is tokens: what you send in and what comes back, on every request.",
            takeaways: [
              "Cost scales with tokens in and out.",
              "Send less, cache what repeats, and pick the smallest model that does the job.",
            ],
            related: ["c-tokens"],
            bodyMd: `## Why it matters

A feature that costs a fraction of a cent per use can still cost a fortune at scale.
${filler("running costs")}`,
          }),
        ],
      },
    ],
  },
  {
    id: "s-risks",
    slug: "risks",
    title: "Risks and responsibility",
    subs: [
      {
        id: "u-safety",
        slug: "safety",
        title: "Safety",
        chapters: [
          ch({
            id: "c-hallucination",
            slug: "when-models-make-things-up",
            title: "When models make things up",
            readingMinutes: 7,
            inShort:
              "Language models sometimes produce confident, fluent statements that are simply false. It's a side effect of how they work, so products need to be designed around it.",
            glossary: [
              {
                term: "hallucination",
                definition:
                  "A confident, fluent output from a model that is not true or not supported by its sources.",
              },
            ],
            takeaways: [
              "Fluent isn't the same as true.",
              "Ground answers in sources you can show.",
              "Make it easy for people to report mistakes.",
            ],
            related: ["c-retrieval", "c-evaluating"],
            bodyMd: `## Why it matters

A model that invents a policy, a citation or a number can cause real harm, precisely because it sounds sure of itself. People call this a **hallucination**.
${filler("reducing made-up answers")}
:::views Can hallucinations be fixed?
Some argue they can be reduced to rare edge cases with better training, retrieval and checking, much as early spelling errors in software were.

Others argue they're built into how these models generate text, so products should always assume some answers will be wrong and design checks accordingly.
:::
`,
          }),
          ch({
            id: "c-privacy",
            slug: "privacy",
            title: "Privacy and your users",
            readingMinutes: 6,
            inShort:
              "Anything you send to a model may be stored, logged or seen by others unless you've checked. Send the least personal information that does the job.",
            takeaways: [
              "Send the minimum personal data.",
              "Know what your provider keeps, and for how long.",
            ],
            related: ["c-tool-use"],
            bodyMd: `## Why it matters

People share sensitive things with AI features, often more than they would with a form.
${filler("privacy")}`,
          }),
        ],
      },
      {
        id: "u-fairness",
        slug: "fairness",
        title: "Fairness and trust",
        chapters: [
          ch({
            id: "c-explaining",
            slug: "explaining-decisions",
            title: "Explaining AI decisions",
            readingMinutes: 5,
            level: "mixed",
            inShort:
              "When an AI system affects someone, they deserve to know that it did, roughly why, and how to challenge it.",
            takeaways: [
              "Tell people when AI was involved.",
              "Offer a plain reason and a way to appeal.",
            ],
            related: ["c-data-and-bias"],
            bodyMd: `## Why it matters

Trust grows when people can see and question how a decision was made.
${filler("explaining decisions")}`,
          }),
          ch({
            id: "c-hidden-example",
            slug: "audit-checklist",
            title: "An audit checklist",
            readingMinutes: 4,
            inShort: "Hidden in the fixture to demonstrate the 'temporarily unavailable' state.",
            bodyMd: "Hidden.",
          }),
        ],
      },
    ],
  },
];

/** Hidden by an editor (CONTRACT `Unavailable`): filtered out of the tree and search. */
export const HIDDEN_CHAPTER_IDS = new Set(["c-hidden-example"]);

/** Old paths that now answer with a redirect notice (PLAN §9.13). */
export const SAMPLE_REDIRECTS: Record<
  string,
  { to: string; reason: "moved" | "merged" | "removed" }
> = {
  "foundations/how-ai-works/training-basics": { to: "c-how-models-learn", reason: "moved" },
  "building/prompting/prompt-templates": { to: "c-writing-prompts", reason: "merged" },
  "product/use-cases/ai-or-not": { to: "c-where-ai-helps", reason: "removed" },
};

/** The Start here path, prerequisite order. */
export const SAMPLE_START_PATH = [
  "c-what-is-ai",
  "c-how-models-learn",
  "c-tokens",
  "c-data-and-bias",
  "c-writing-prompts",
  "c-where-ai-helps",
  "c-hallucination",
  "c-privacy",
];
