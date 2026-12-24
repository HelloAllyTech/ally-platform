import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ListRecordsService } from 'src/chatbot/lists/list-records.service';
import type { ScopedBot } from '../across/cross-bot-scope';
import { CopilotScheduleService } from './copilot-schedule.service';
import { NeedsYouService } from './needs-you';
import type { CopilotReportsDeps, StoredSchedule } from './report-tools';

/** AF3-R: the gateway's reports deps over the scheduler, "Needs you" and the lists' own reads. */
/** Words that name any event ("camp", "the"), in the languages the Copilot speaks. */
const GENERIC_EVENT_WORDS = new Set([
  'the',
  'a',
  'an',
  'camp',
  'event',
  'session',
  'workshop',
  'कैंप',
  'कॅम्प',
  'शिबिर',
  'शिविर',
  'वाला',
  'वाली',
  'चा',
  'ची',
  'का',
  'की',
  // "and" as people write it; the title says "&".
  'and',
  'आणि',
  'और',
  'aur',
  'ani',
  'व',
]);

/** An event name's own words, for a match when the whole name isn't in the title. */
export const wordsOf = (name: string): string[] =>
  name
    .toLowerCase()
    .split(/[\s,.;:!?'"()&/-]+/u)
    .filter((w) => w.length > 1 && !GENERIC_EVENT_WORDS.has(w));

@Injectable()
export class CopilotReports implements CopilotReportsDeps {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly schedules: CopilotScheduleService,
    private readonly needs: NeedsYouService,
    private readonly lists: ListRecordsService,
  ) {}

  needsYou(userId: number, bots: ScopedBot[]) {
    return this.needs.items(bots, userId);
  }

  list(chatbotId: string, userId: number): Promise<StoredSchedule[]> {
    return this.schedules.list(chatbotId, userId) as Promise<StoredSchedule[]>;
  }

  create(input: Parameters<CopilotReportsDeps['create']>[0]) {
    return this.schedules.create(input) as Promise<StoredSchedule>;
  }

  stop(id: string, userId: number) {
    return this.schedules.stop(id, userId);
  }

  /** The event by its title as the list shows it: exact first, else the one that contains it. */
  async findEvent(botId: string, name: string, userId: number) {
    if (!name) return null;
    const got = await this.lists
      .query(botId, 'events', { kind: 'user', userId }, { limit: 100 })
      .catch(() => null);
    const records = got?.records ?? [];
    const want = name.toLowerCase();
    const exact = records.find((r) => r.title.toLowerCase() === want);
    const partial = records.filter((r) => r.title.toLowerCase().includes(want));
    // AF3 (browser run): "the Warje camp" never matched "Warje BP & Sugar Camp" as a whole: its
    // own words then, without the generic ones, each in the title, and only one such event.
    const words = wordsOf(want);
    const byWords = words.length
      ? records.filter((r) => {
          const title = r.title.toLowerCase();
          return words.every((w) => title.includes(w));
        })
      : [];
    const hit =
      exact ??
      (partial.length === 1 ? partial[0] : null) ??
      (byWords.length === 1 ? byWords[0] : null);
    return hit ? { id: hit.id, title: hit.title } : null;
  }

  /** A list by its key or its name (people's own lists, `_` tables, are never watched). */
  async findList(botId: string, name: string) {
    if (!name) return null;
    const rows: { key: string; name: string }[] = await this.db.query(
      `SELECT key, name FROM collections
        WHERE chatbot_id = $1 AND deleted_at IS NULL AND key NOT LIKE '\\_%'
          AND (lower(key) = lower($2) OR lower(name) = lower($2))
        LIMIT 2`,
      [botId, name],
    );
    return rows.length === 1 ? { key: rows[0].key, label: rows[0].name } : null;
  }
}
