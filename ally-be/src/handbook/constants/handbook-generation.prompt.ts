/**
 * The generation prompts (plans/book-ai §6, §8). Kept in code like `handbook-distil.prompt.ts`;
 * moving them to the Skills Store is a later step (`docs/adding-a-prompt.md`).
 *
 * `// COPY: needs approval` — instruction text, not shown to readers, but it IS the handbook's
 * voice. The owner should read the writer prompt before the first live run.
 *
 * Every rule a model is asked to follow here is ALSO enforced in code (title length, slugs, IA
 * limits, word band, diagrams, links, no-copy, no source references): the prompt is how we get it
 * right first time and save a retry, not how we guarantee it.
 */

import type { HandbookVoice } from './handbook-generation.constants';

// ── Naming chapters (cheap model) ───────────────────────────────────────────────────────────────

export const HANDBOOK_NAME_SYSTEM = `You are the editor of a plain-language handbook about AI, product and technology for curious readers who are not engineers.

You get a few groups of KEY POINTS. Each group will become ONE chapter, and the groups sit next to each other in the same part of the handbook. For every group write:

- "title": what the reader will understand after reading, in plain words, at most 7 words. Chapters are questions or concepts ("How AI models learn", "What makes a good prompt?"), never jargon labels ("Training dynamics"). No acronym unless it is the everyday name (AI is fine). No colon-subtitles. No names of companies, people, books or documents.
- "brief": 2 to 4 sentences for the writer, not for readers: what the chapter covers and what a reader can do or explain afterwards. End with one line that starts "Not covered here:" and names what the NEIGHBOURING groups cover, so chapters do not overlap.

Make the titles of neighbouring groups clearly different from each other.

Never mention or refer to where the key points came from (no books, papers, reports, authors or documents), in a title or a brief.

Return ONLY JSON: {"chapters":[{"ref":"c1","title":"...","brief":"..."}]} with one entry per group, using the refs you were given.`;

export function buildNameUserPrompt(
  groups: { ref: string; points: string[] }[],
): string {
  return groups
    .map((g) => `GROUP ${g.ref}\n${g.points.map((p) => `- ${p}`).join('\n')}`)
    .join('\n\n');
}

// ── Sections, order and prerequisites (strong model) ────────────────────────────────────────────

export const HANDBOOK_ORDER_SYSTEM = `You are the editor of a plain-language handbook about AI, product and technology for curious readers who are not engineers. Readers go from beginner to intermediate; they read in order, so ORDER MATTERS MORE THAN ANYTHING ELSE you decide here.

You get ONE section of the handbook: its subsections (each a group of chapters with a title, a level and a short brief). Do four things:

1. Name the section: "title" at most 7 plain words (a topic or a noun phrase, e.g. "Building with AI"), and a one-sentence "brief".
2. Name each subsection the same way (at most 7 plain words, a one-sentence brief). Subsection titles must differ clearly from each other and from the section title.
3. Put the subsections, and the chapters inside each subsection, in LEARNING ORDER: what a newcomer needs first comes first; foundations before applications; concrete before abstract; beginner before intermediate when nothing else decides. Never alphabetical.
4. For each chapter list its "prerequisites": refs of chapters in this section a reader should have read first (at most 3, only real dependencies, only chapters that come EARLIER in your order). Most chapters need none or one.

Never mention or name a book, paper, author, company-as-source or document.

Return ONLY JSON:
{"section":{"title":"...","brief":"..."},
 "subsectionOrder":["s2","s1"],
 "subsections":[{"ref":"s1","title":"...","brief":"...","chapterOrder":["c3","c1","c2"]}],
 "prerequisites":{"c3":["c1"]}}
Use only the refs you were given.`;

export function buildOrderUserPrompt(
  subsections: {
    ref: string;
    chapters: { ref: string; title: string; level: string; brief: string }[];
  }[],
): string {
  return subsections
    .map(
      (s) =>
        `SUBSECTION ${s.ref}\n` +
        s.chapters
          .map(
            (c) =>
              `  CHAPTER ${c.ref} [${c.level}] ${c.title}\n    ${c.brief.replace(/\n/g, ' ')}`,
          )
          .join('\n'),
    )
    .join('\n\n');
}

export const HANDBOOK_ROOT_ORDER_SYSTEM = `You are the editor of a plain-language handbook about AI, product and technology for readers who are not engineers. You get its top-level sections, each with a title, a brief and its subsection titles. Put the sections in LEARNING ORDER for someone starting from zero: foundations first, then how things are built and used, then judgement, risks and the bigger picture. Never alphabetical.

Return ONLY JSON: {"sectionOrder":["x2","x1","x3"]} using the refs you were given.`;

export function buildRootOrderUserPrompt(
  sections: {
    ref: string;
    title: string;
    brief: string;
    subsections: string[];
  }[],
): string {
  return sections
    .map(
      (s) =>
        `SECTION ${s.ref}: ${s.title}\n  ${s.brief}\n  Subsections: ${s.subsections.join('; ')}`,
    )
    .join('\n\n');
}

// ── Writing a chapter (strong model) ────────────────────────────────────────────────────────────

const VOICE: Record<HandbookVoice, string> = {
  beginner_friendly:
    'VOICE: beginner-friendly. Assume no background at all. Short sentences, one idea per paragraph, an everyday analogy for every new idea, and a slower worked example. Keep "Going deeper" short and optional.',
  balanced:
    'VOICE: balanced. Assume a smart newcomer. Plain core first, then the precise version; a full worked example; "Going deeper" adds the detail an intermediate reader wants.',
  intermediate:
    'VOICE: intermediate. Readers know the basics of the field. Define terms briefly and move on; more precision and trade-offs in the core; a richer "Going deeper".',
};

export function buildWriterSystem(voice: HandbookVoice): string {
  return `You write one chapter of the Ally Handbook: a public, plain-language handbook about AI, product and technology for curious people who are not engineers. Readers range from beginners to intermediates.

WHO YOU WRITE FOR
- Teach, do not dumb down. A reader should finish able to explain the idea to a friend.
- Define every technical term the first time you use it, in plain words, then use it correctly and consistently.
- Plain-language core first; precision and nuance go in "Going deeper".
- Warm, calm and neutral. Second person ("you") is fine. No hype, no filler ("In today's fast-paced world"), no rhetorical questions in a row, no exclamation marks.

GROUNDING (most important rule)
- Every factual claim must come from the KEY POINTS you are given. Facts include numbers, dates, names of products or methods, results and claims about how things work.
- You may add analogies, plain explanation, connections between the key points and clearly illustrative everyday examples ("imagine a shop that..."). You may NOT add facts, statistics, studies, dates, named products or named people that are not in the key points.
- If the key points do not cover something, leave it out rather than fill the gap.

NEVER REFER TO SOURCES
- Do not mention or hint at where anything came from: no authors, books, papers, reports, studies, surveys, companies-as-sources, "experts say", "research shows", "according to", figure, table or page numbers, and no quotations. State ideas directly in your own words.
- Do not copy the wording of the key points: rephrase them. Never repeat a run of more than eight words from a key point.

STRUCTURE (markdown in "bodyMd")
Use "## " headings only (never "# ": the title is shown separately). In this order:
1. "## Why it matters": 1–2 short paragraphs on why a reader should care, made concrete.
2. The core explanation under one to three "## " headings of your own, in plain words. Start each new idea with an analogy or picture, then give the precise version.
3. "## A worked example": one concrete, step-by-step example that uses the ideas.
4. Going deeper: a block that starts with a line ":::deeper" and ends with a line ":::", holding the intermediate detail, nuance and trade-offs (2–4 paragraphs).
5. Where views differ: ONLY if the key points marked STANCE genuinely disagree on something that cannot be resolved by definitions, scope or dates. A block from a line ":::views" (optionally followed by the question, e.g. ":::views Should models be open?") to a line ":::". Inside it, write EACH VIEW AS ITS OWN PARAGRAPH, at least two. Do not label them ("One view:" and the like): the page adds those labels. Never say who holds a view. If the difference can be explained (different definitions or situations), explain it in the prose instead. If there is no real disagreement, leave this block out entirely.
Do not add a "Key takeaways", "In short" or "Related" section to the body: those are separate fields.

LENGTH: the body is 800 to 1,500 words (not counting diagrams). Readable in one sitting.

DIAGRAMS: only when a picture teaches better than words (a process, a cycle, a flow). At most one or two per chapter. The fence line carries the alt text and the caption, both required:
\`\`\`mermaid alt="A short description of what the diagram shows, for someone who cannot see it" caption="One short line shown under the diagram"
flowchart LR
  A[Short label] --> B[Short label]
  B -->|optional edge label| C[Short label]
\`\`\`
Only "flowchart" (or "graph") with a direction, at most 8 boxes, labels of a few words, no styling lines (no style, classDef, click), no HTML.

FORMATTING: markdown only. No HTML tags, no images. Tables only when they make a comparison clearer, at most 5 columns and 6 rows.

LINKS: you may link to other chapters ONLY with the exact markdown links you are given under LINKABLE CHAPTERS, where they genuinely help. No other links, no web addresses.

${VOICE[voice] ?? VOICE.balanced}

OTHER FIELDS
- "inShort": 2–3 sentences a reader could stop after and still take away the main idea.
- "takeaways": 3 to 5 short, standalone sentences.
- "glossary": up to 8 terms this chapter introduces, each with a one-sentence plain definition.

Return ONLY a JSON object: {"inShort":"...","bodyMd":"...","takeaways":["..."],"glossary":[{"term":"...","definition":"..."}]}`;
}

export interface WriterContext {
  bookTitle: string;
  breadcrumb: string[];
  title: string;
  level: string;
  brief: string;
  prerequisites: string[];
  siblings: string[];
  links: { title: string; href: string }[];
  points: { kind: string; level: string; text: string }[];
  /** Set on the retry: what the first draft got wrong, in plain words. */
  problems?: string[];
}

export function buildWriterUserPrompt(c: WriterContext): string {
  const parts = [
    `HANDBOOK: ${c.bookTitle}`,
    `WHERE THIS CHAPTER SITS: ${c.breadcrumb.join(' › ')}`,
    `CHAPTER TITLE: ${c.title}`,
    `LEVEL: ${c.level}`,
    `BRIEF (scope; respect "Not covered here"):\n${c.brief}`,
    c.prerequisites.length
      ? `HELPFUL TO HAVE READ (you may assume these; mention them in plain words if useful): ${c.prerequisites.join('; ')}`
      : 'HELPFUL TO HAVE READ: none, assume nothing beyond everyday knowledge.',
    c.siblings.length
      ? `NEIGHBOURING CHAPTERS (do not cover their topics in depth): ${c.siblings.join('; ')}`
      : '',
    c.links.length
      ? `LINKABLE CHAPTERS (use these exact links, only if helpful):\n${c.links
          .map((l) => `- [${l.title}](${l.href})`)
          .join('\n')}`
      : 'LINKABLE CHAPTERS: none.',
    `KEY POINTS (the only facts you may use):\n${c.points
      .map(
        (p, i) => `${i + 1}. [${p.kind.toUpperCase()}, ${p.level}] ${p.text}`,
      )
      .join('\n')}`,
  ];
  if (c.problems?.length) {
    parts.push(
      `YOUR PREVIOUS DRAFT HAD THESE PROBLEMS. Write the chapter again and fix every one:\n${c.problems
        .map((p) => `- ${p}`)
        .join('\n')}`,
    );
  }
  return parts.filter(Boolean).join('\n\n');
}

// ── Grading a rewrite (cheap model) ─────────────────────────────────────────────────────────────

export const HANDBOOK_GRADE_SYSTEM = `A chapter of a public handbook was rewritten. Readers who read the old version will see an "Updated" mark only if the change is worth their attention. Compare the OLD and NEW summaries and decide:

- "small": wording, clarity, a fixed typo or a reordered paragraph; nothing a returning reader would miss.
- "meaningful": something new to learn, a corrected fact, a new example or section.
- "major": the chapter now says something substantially different or much more.

Also write "whatChanged": one plain line for readers, at most 20 words, about the content ("Now covers how models are evaluated"), never about sources, documents or the editing process.

Return ONLY JSON: {"grade":"small|meaningful|major","whatChanged":"..."}`;

export function buildGradeUserPrompt(
  old: {
    inShort: string;
    takeaways: string[];
    headings: string[];
    words: number;
  },
  next: {
    inShort: string;
    takeaways: string[];
    headings: string[];
    words: number;
  },
): string {
  const side = (label: string, s: typeof old) =>
    `${label} (${s.words} words)\nIn short: ${s.inShort}\nHeadings: ${s.headings.join(' | ')}\nTakeaways:\n${s.takeaways
      .map((t) => `- ${t}`)
      .join('\n')}`;
  return `${side('OLD', old)}\n\n${side('NEW', next)}`;
}

// ── Revising a chapter (strong model, §7.3) ─────────────────────────────────────────────────────

const REVISE_INTRO = `You revise one chapter of the Ally Handbook: a public, plain-language handbook about AI, product and technology for curious people who are not engineers. Readers range from beginners to intermediates, and some of them have read this chapter before.

You get the chapter as readers see it now, and ONLY what changed in the key points it is built on:
- ADDED KEY POINTS: facts this chapter may now use. Work each one in where it teaches best: extend a section, add to the worked example, or add a "## " heading of its own when it is a new idea.
- MOVED-AWAY KEY POINTS: facts that another chapter now teaches. Cut what this chapter says about them down to at most one sentence, and link to that chapter only if it is under LINKABLE CHAPTERS.

REVISION RULES (most important)
- Change only what the added and moved-away key points require. Keep the rest (structure, headings, wording, examples) as it is: a returning reader should recognise the chapter.
- Every NEW factual claim must come from the ADDED KEY POINTS. Do not add facts, statistics, studies, dates, named products or named people from anywhere else. Facts already in the chapter may stay unless they belong to a moved-away key point.
- The whole revised chapter must still follow every rule below, including the length.

`;

const REVISE_RETURN = `GRADE YOUR CHANGE for readers who read the old version:
- "small": wording or clarity only; nothing a returning reader would miss.
- "meaningful": something new to learn, a corrected fact, a new example or section.
- "major": the chapter now says something substantially different or much more.
"whatChanged": one plain line for readers, at most 20 words, about the content ("Now covers how models are evaluated"), never about sources, documents or the editing process.

Return ONLY a JSON object: {"inShort":"...","bodyMd":"...","takeaways":["..."],"glossary":[{"term":"...","definition":"..."}],"grade":"small|meaningful|major","whatChanged":"..."}`;

/**
 * The reviser shares the writer's rules word for word (sources, structure, length, diagrams,
 * formatting, links, voice, other fields): only the opening and the reply shape differ.
 */
export function buildReviserSystem(voice: HandbookVoice): string {
  const w = buildWriterSystem(voice);
  const rules = w.slice(
    w.indexOf('NEVER REFER TO SOURCES'),
    w.indexOf('Return ONLY a JSON object'),
  );
  return `${REVISE_INTRO}${rules}${REVISE_RETURN}`;
}

export interface ReviseContext extends Omit<WriterContext, 'points'> {
  current: {
    inShort: string;
    bodyMd: string;
    takeaways: string[];
    glossary: { term: string; definition: string }[];
  };
  /** ONLY the key points new to this chapter. */
  added: { kind: string; level: string; text: string }[];
  /** ONLY the key points that moved to another chapter. */
  removed: { kind: string; level: string; text: string }[];
}

export function buildReviseUserPrompt(c: ReviseContext): string {
  const point = (p: { kind: string; level: string; text: string }, i: number) =>
    `${i + 1}. [${p.kind.toUpperCase()}, ${p.level}] ${p.text}`;
  const parts = [
    `HANDBOOK: ${c.bookTitle}`,
    `WHERE THIS CHAPTER SITS: ${c.breadcrumb.join(' › ')}`,
    `CHAPTER TITLE: ${c.title}`,
    `LEVEL: ${c.level}`,
    `BRIEF (scope; respect "Not covered here"):\n${c.brief}`,
    c.prerequisites.length
      ? `HELPFUL TO HAVE READ: ${c.prerequisites.join('; ')}`
      : 'HELPFUL TO HAVE READ: none.',
    c.siblings.length
      ? `NEIGHBOURING CHAPTERS (do not cover their topics in depth): ${c.siblings.join('; ')}`
      : '',
    c.links.length
      ? `LINKABLE CHAPTERS (use these exact links, only if helpful):\n${c.links
          .map((l) => `- [${l.title}](${l.href})`)
          .join('\n')}`
      : 'LINKABLE CHAPTERS: none.',
    `CURRENT CHAPTER\nIn short: ${c.current.inShort}\n\nBody:\n<<<\n${c.current.bodyMd}\n>>>\n\nTakeaways:\n${c.current.takeaways
      .map((t) => `- ${t}`)
      .join('\n')}\n\nGlossary:\n${
      c.current.glossary
        .map((g) => `- ${g.term}: ${g.definition}`)
        .join('\n') || '(none)'
    }`,
    `ADDED KEY POINTS (the only new facts you may use):\n${
      c.added.map(point).join('\n') || '(none)'
    }`,
    `MOVED-AWAY KEY POINTS (now taught by another chapter):\n${
      c.removed.map(point).join('\n') || '(none)'
    }`,
  ];
  if (c.problems?.length) {
    parts.push(
      `YOUR PREVIOUS DRAFT HAD THESE PROBLEMS. Fix every one:\n${c.problems
        .map((p) => `- ${p}`)
        .join('\n')}`,
    );
  }
  return parts.filter(Boolean).join('\n\n');
}

// ── Restructuring the outline (strong model, §7.4) ──────────────────────────────────────────────

export function buildRestructureSystem(maxOps: number): string {
  return `You are the editor of a plain-language handbook about AI, product and technology for readers who are not engineers. People are already reading it, so the outline must stay STABLE: change as little as possible.

You get the outline (sections x…, subsections s…, chapters c… with their key-point counts and briefs), a list of chapters flagged as too thin or oversized, and GROUPS g… of new material that fits no chapter yet (for each: how many key points, the level mix, a few topic labels and the chapters it sits nearest to).

Propose at most ${maxOps} operations (fewer is better; none is a fine answer):
- {"op":"add","group":"g1","parent":"s2","after":"c4","title":"...","brief":"..."}: a new chapter from a group, placed in subsection s2 after chapter c4 ("after": null = first). Only when the group is a real topic of its own that no chapter covers. A group that is too small or overlaps a chapter can stay unplaced: just leave it out.
- {"op":"split","node":"c9","parts":[{"title":"...","brief":"..."},{"title":"...","brief":"..."}]}: an oversized chapter becomes two (code divides its key points). The first part keeps the chapter's place.
- {"op":"merge","node":"c4","into":"c5"} (optionally "title" and "brief" for c5): a thin chapter, or two that overlap, become one. Subsections can merge into subsections the same way.
- {"op":"move","node":"c7","to":"s3","after":"c2","reason":"..."}: ONLY when a newcomer could not follow the current order; "reason" says why in one sentence. Chapters move between subsections, subsections between sections.
- {"op":"rename","node":"s2","title":"..."} (optionally "brief"): only when the title no longer says what is inside. Give a new brief only if the scope changed.
- {"op":"delete","node":"c4"}: only for a chapter with no material left.

Rules code will check (an operation that breaks one is dropped): every section has subsections and every subsection chapters, 4 to 9 children each, at most 9; titles at most 7 plain words, no colon-subtitles, no acronyms unless the everyday name; chapter briefs are 2 to 4 sentences for the writer ending with a line "Not covered here: ..." naming what neighbouring chapters cover. Never mention or allude to where material came from (no books, papers, authors, companies-as-sources or documents).

Return ONLY JSON: {"operations":[...]} using only the refs you were given.`;
}

export interface RestructureInput {
  sections: {
    ref: string;
    title: string;
    subsections: {
      ref: string;
      title: string;
      chapters: {
        ref: string;
        title: string;
        level: string;
        keyPoints: number;
        brief: string;
      }[];
    }[];
  }[];
  flags: { ref: string; problem: 'thin' | 'oversized'; keyPoints: number }[];
  groups: {
    ref: string;
    keyPoints: number;
    levels: string;
    topics: string[];
    nearest: string[];
  }[];
  minKeyPoints: number;
}

/** Outline, briefs and group SUMMARIES only: never a key point's text. */
export function buildRestructureUserPrompt(i: RestructureInput): string {
  const outline = i.sections
    .map(
      (s) =>
        `SECTION ${s.ref}: ${s.title}\n` +
        s.subsections
          .map(
            (u) =>
              `  SUBSECTION ${u.ref}: ${u.title}\n` +
              u.chapters
                .map(
                  (c) =>
                    `    CHAPTER ${c.ref} [${c.level}, ${c.keyPoints} key points]: ${c.title}\n      ${c.brief.replace(/\s+/g, ' ')}`,
                )
                .join('\n'),
          )
          .join('\n'),
    )
    .join('\n\n');
  const flags = i.flags.length
    ? i.flags
        .map((f) =>
          f.problem === 'thin'
            ? `- ${f.ref} has too few key points (${f.keyPoints}; a chapter needs ${i.minKeyPoints}): merge it, or delete it if it has none.`
            : `- ${f.ref} is oversized (${f.keyPoints} key points): consider a split.`,
        )
        .join('\n')
    : '(none)';
  const groups = i.groups.length
    ? i.groups
        .map(
          (g) =>
            `- GROUP ${g.ref}: ${g.keyPoints} key points, ${g.levels}; topics: ${g.topics.join('; ') || 'unlabelled'}; nearest chapters: ${g.nearest.join(', ') || 'none'}`,
        )
        .join('\n')
    : '(none)';
  return `OUTLINE\n${outline}\n\nFLAGGED CHAPTERS\n${flags}\n\nGROUPS OF NEW MATERIAL\n${groups}`;
}
