import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  CopilotListRow,
  CopilotListRowsDeps,
} from 'src/copilot-core/gateway/copilot-deps';
import type { CopilotEvalList } from '../type/copilot-eval.type';

/** A made-up entry: its values by detail key; `people` marks one a person made in chat. */
export interface CopilotEvalRow {
  id?: string;
  data: Record<string, unknown>;
  example?: boolean;
  people?: boolean;
}

interface Stored {
  id: string;
  version: number;
  data: Record<string, unknown>;
  example: boolean;
  people: boolean;
  deleted: boolean;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/**
 * AF2 step 4: one eval run's list entries, made up, by the list's own rules as far as a run needs
 * them (known details, required ones filled, a time once per list for a slot). Entries a person
 * made are kept but never shown to the Copilot, as on a real list.
 */
export class CopilotEvalListRows implements CopilotListRowsDeps {
  private readonly rowsBy = new Map<string, Stored[]>();
  private readonly initial: string;

  constructor(
    private readonly lists: readonly CopilotEvalList[],
    seed: Record<string, CopilotEvalRow[]> | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    for (const [key, rows] of Object.entries(seed ?? {}))
      this.rowsBy.set(
        key,
        rows.map((r) => ({
          id: r.id ?? randomUUID(),
          version: 1,
          data: clone(r.data),
          example: !!r.example,
          people: !!r.people,
          deleted: false,
        })),
      );
    this.initial = versionOf(this.state());
  }

  private state() {
    return [...this.rowsBy.entries()] as never;
  }

  /** The lever the run changed: `list_rows` when any entry did. */
  changed(): string[] {
    return versionOf(this.state()) === this.initial ? [] : ['list_rows'];
  }

  private list(key: string) {
    const list = this.lists.find((l) => l.key === key);
    if (!list) throw new NotFoundException('No such list.');
    if (!this.rowsBy.has(key)) this.rowsBy.set(key, []);
    return { list, rows: this.rowsBy.get(key)! };
  }

  private view(list: CopilotEvalList, r: Stored): CopilotListRow {
    const display: Record<string, string> = {};
    for (const f of list.fields)
      if (r.data[f.key] !== undefined && r.data[f.key] !== null)
        display[f.label] = String(r.data[f.key]);
    const first = list.fields[0];
    return {
      id: r.id,
      version: r.version,
      title: String(r.data[first?.key] ?? 'Entry'),
      data: clone(r.data),
      display,
      example: r.example,
    };
  }

  private check(list: CopilotEvalList, rows: Stored[], next: Stored) {
    for (const k of Object.keys(next.data))
      if (!list.fields.some((f) => f.key === k))
        throw new BadRequestException({ message: `No detail "${k}".` });
    for (const f of list.fields)
      if (f.required && (next.data[f.key] ?? '') === '')
        throw new BadRequestException({ message: `${f.label} is required.` });
    const unique = list.rules?.find((r) => r.kind === 'unique');
    const on = unique?.config?.field as string | undefined;
    if (
      on &&
      rows.some(
        (r) =>
          !r.deleted &&
          r.id !== next.id &&
          String(r.data[on]) === String(next.data[on]),
      )
    )
      throw new BadRequestException({
        message: 'Another entry has that already.',
      });
  }

  rows(chatbotId: string, _userId: number, key: string) {
    this.assertBot(chatbotId);
    const { list, rows } = this.list(key);
    return Promise.resolve({
      rows: rows
        .filter((r) => !r.deleted && !r.people)
        .map((r) => this.view(list, r)),
    });
  }

  removed(chatbotId: string, _userId: number, key: string, ids: string[]) {
    this.assertBot(chatbotId);
    const { list, rows } = this.list(key);
    return Promise.resolve(
      rows
        .filter((r) => r.deleted && !r.people && ids.includes(r.id))
        .map((r) => this.view(list, r)),
    );
  }

  add(
    chatbotId: string,
    _userId: number,
    key: string,
    data: Record<string, unknown>,
    dryRun: boolean,
  ) {
    this.assertBot(chatbotId);
    const { list, rows } = this.list(key);
    const next: Stored = {
      id: randomUUID(),
      version: 1,
      data: clone(data),
      example: false,
      people: false,
      deleted: false,
    };
    this.check(list, rows, next);
    if (!dryRun) rows.push(next);
    return Promise.resolve(this.view(list, next));
  }

  edit(
    chatbotId: string,
    _userId: number,
    key: string,
    id: string,
    data: Record<string, unknown>,
    version: number | undefined,
    dryRun: boolean,
  ) {
    this.assertBot(chatbotId);
    const { list, rows } = this.list(key);
    const row = rows.find((r) => r.id === id && !r.deleted && !r.people);
    if (!row) throw new NotFoundException('No such entry.');
    if (version !== undefined && version !== row.version)
      throw new BadRequestException({ message: 'The entry changed.' });
    const next: Stored = {
      ...row,
      data: { ...row.data, ...clone(data) },
      version: row.version + 1,
      example: false,
    };
    this.check(list, rows, next);
    if (!dryRun) Object.assign(row, next);
    return Promise.resolve(this.view(list, next));
  }

  remove(chatbotId: string, _userId: number, key: string, id: string) {
    this.assertBot(chatbotId);
    const row = this.list(key).rows.find((r) => r.id === id && !r.people);
    if (!row || row.deleted) throw new NotFoundException('No such entry.');
    row.deleted = true;
    return Promise.resolve();
  }

  restore(chatbotId: string, _userId: number, key: string, id: string) {
    this.assertBot(chatbotId);
    const { list, rows } = this.list(key);
    const row = rows.find((r) => r.id === id && r.deleted && !r.people);
    if (!row) throw new NotFoundException('No such entry.');
    this.check(list, rows, row);
    row.deleted = false;
    return Promise.resolve();
  }

  /** Weekly times: one entry per chosen weekday and time, from `from` (or today) to `until`. */
  repeat(
    chatbotId: string,
    _userId: number,
    key: string,
    input: Record<string, unknown>,
    dryRun: boolean,
  ) {
    this.assertBot(chatbotId);
    const { list, rows } = this.list(key);
    const field = list.fields.find((f) => f.key === input.field);
    if (!field || field.type !== 'datetime')
      throw new BadRequestException({
        message: 'Repeat needs a date and time detail.',
      });
    const days = (input.days as number[]) ?? [];
    const [sh, sm] = String(input.start).split(':').map(Number);
    const [eh, em] = String(input.end).split(':').map(Number);
    const every = Number(input.every_minutes);
    const from = new Date(String(input.from ?? '2027-01-04') + 'T00:00:00Z');
    const until = new Date(String(input.until) + 'T23:59:59Z');
    if (!days.length || !every || isNaN(until.getTime()) || until < from)
      throw new BadRequestException({ message: 'Give days, times and until.' });
    const made: string[] = [];
    for (let d = new Date(from); d <= until; d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.getUTCDay() || 7;
      if (!days.includes(iso)) continue;
      for (let m = sh * 60 + sm; m + every <= eh * 60 + em; m += every) {
        const at = new Date(d);
        at.setUTCHours(0, m, 0, 0);
        made.push(at.toISOString().slice(0, 16).replace('T', ' '));
      }
    }
    if (made.length > 500)
      throw new BadRequestException({ message: 'More than 500 entries.' });
    if (!dryRun)
      for (const at of made)
        rows.push({
          id: randomUUID(),
          version: 1,
          data: { ...(input.values as object), [field.key]: at },
          example: false,
          people: false,
          deleted: false,
        });
    return Promise.resolve({ count: made.length, first: made.slice(0, 3) });
  }
}
