import { scanForPii } from 'src/knowledge-base/privacy/pii-scan';

/**
 * AF1 §9: the new Copilot's memory, as small markdown files. NOTES.md per bot (written by the
 * Copilot, automatically, as done lines), BUILDER.md per builder and ORG.md per organisation
 * (both saved only on a person's confirmation; AF1 reads them, it does not write them).
 *
 * The pure rules live here: the masking hook every line passes, the head the Copilot reads at
 * `load`, and how a line joins a file. The service (`CopilotMemoryService`) only stores.
 */

export type MemoryScope = 'bot' | 'builder' | 'org';
export type MemoryWriter = 'copilot' | 'builder' | 'system';

/** Whose file: the bot (NOTES.md), the builder (BUILDER.md) or the organisation (ORG.md). */
export type MemoryOwner =
  | { scope: 'bot'; chatbotId: string }
  | { scope: 'builder'; userId: number }
  | { scope: 'org'; tenantId: string };

export const MEMORY_FILE_NAME: Readonly<Record<MemoryScope, string>> = {
  bot: 'NOTES.md',
  builder: 'BUILDER.md',
  org: 'ORG.md',
};

/** What the Copilot reads of a file at `load` (§9 "Size"): about 2 KB, newest lines kept. */
export const MEMORY_HEAD_CHARS = 2000;
/** The table's own limit (`ck_copilot_memory_files_size`); the oldest lines go first. */
export const MEMORY_BODY_CHARS = 16000;
/** One line, at most. A longer line is not a note. */
export const MEMORY_LINE_CHARS = 300;

export interface MemoryFile {
  scope: MemoryScope;
  name: string;
  body: string;
  version: number;
}

export type MemoryLineCheck =
  | { ok: true; line: string }
  | { ok: false; reason: 'empty' | 'too_long' | 'personal_data' };

/**
 * The masking hook (§9 "Rules"): a line that carries a phone number, an email address or an
 * identity number is refused, not masked. A note never needs one, and a masked copy is still a
 * second copy. The org's own published contacts belong in ORG.md with a source, which AF1 does
 * not write.
 */
export function checkMemoryLine(text: string): MemoryLineCheck {
  const line = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!line) return { ok: false, reason: 'empty' };
  if (line.length > MEMORY_LINE_CHARS) return { ok: false, reason: 'too_long' };
  const scan = scanForPii(line);
  if (scan.findings.length) return { ok: false, reason: 'personal_data' };
  return { ok: true, line };
}

/** A file's body with one more line; the oldest lines go when it would pass the limit. */
export function withLine(body: string, line: string): string {
  const lines = [...splitLines(body), `- ${line}`];
  while (lines.length > 1 && lines.join('\n').length > MEMORY_BODY_CHARS) {
    lines.shift();
  }
  return lines.join('\n');
}

/** The newest lines that fit the head, in their order, with a mark when older ones are left out. */
export function headOf(body: string, chars = MEMORY_HEAD_CHARS): string {
  const lines = splitLines(body);
  const kept: string[] = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const next = size + lines[i].length + 1;
    if (next > chars) break;
    kept.unshift(lines[i]);
    size = next;
  }
  const cut = lines.length - kept.length;
  return cut > 0
    ? [`(${cut} older lines; read_memory has them)`, ...kept].join('\n')
    : kept.join('\n');
}

/** A done line for NOTES.md, from a receipt: the part's name and the receipt id, never a value. */
export function doneLine(input: {
  at: Date;
  label: string;
  receiptId: string;
  undoes?: string | null;
  staged?: boolean;
}): string {
  const day = input.at.toISOString().slice(0, 10);
  const what = input.undoes
    ? `undid a change to ${input.label}`
    : `changed ${input.label}`;
  const state = input.staged ? ', waiting to go live' : '';
  return `${day}: ${what}${state} (History ${input.receiptId})`;
}

function splitLines(body: string): string[] {
  return String(body ?? '')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
}

/**
 * One eval run's memory, in memory, by the same rules (the eval writes nothing to the tables).
 * A made-up bot starts with empty files; its builder has no organisation.
 */
export class InMemoryCopilotMemory {
  private readonly files = new Map<string, MemoryFile>();

  private keyOf(owner: MemoryOwner): string {
    return owner.scope === 'bot'
      ? `bot:${owner.chatbotId}`
      : owner.scope === 'builder'
        ? `builder:${owner.userId}`
        : `org:${owner.tenantId}`;
  }

  async read(owner: MemoryOwner): Promise<MemoryFile> {
    return (
      this.files.get(this.keyOf(owner)) ?? {
        scope: owner.scope,
        name: MEMORY_FILE_NAME[owner.scope],
        body: '',
        version: 0,
      }
    );
  }

  async heads(input: {
    chatbotId: string;
    userId: number;
  }): Promise<Record<string, { version: number; head: string }>> {
    const out: Record<string, { version: number; head: string }> = {};
    for (const owner of [
      { scope: 'bot', chatbotId: input.chatbotId },
      { scope: 'builder', userId: input.userId },
    ] as MemoryOwner[]) {
      const file = await this.read(owner);
      out[file.name] = { version: file.version, head: headOf(file.body) };
    }
    return out;
  }

  async append(
    owner: MemoryOwner,
    text: string,
    by: { kind: MemoryWriter; userId?: number | null; reason: string },
  ): Promise<MemoryLineCheck & { version?: number }> {
    if (!by.kind) throw new Error('A memory write needs its writer.');
    const check = checkMemoryLine(text);
    if (!check.ok) return check;
    const file = await this.read(owner);
    const next = {
      ...file,
      body: withLine(file.body, check.line),
      version: file.version + 1,
    };
    this.files.set(this.keyOf(owner), next);
    return { ...check, version: next.version };
  }
}
