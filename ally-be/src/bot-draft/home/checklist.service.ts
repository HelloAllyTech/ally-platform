import { helplineNeedsConfirming } from '../../chatbot/engine/crisis-helplines';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GoLiveGateService } from '../../chatbot/safety/go-live-gate.service';
import { TEMPLATE_KNOWLEDGE_TAG } from '../../knowledge-base/constants/template-knowledge';
import { WAITING_PASSAGES_TAG } from '../../knowledge-base/book/waiting-passages';
import { isDefaultName } from '../name-placeholders';
import { TemplateRegistryService } from '../templates/template-registry.service';
import { TemplateService } from '../templates/template.service';
import type { ChecklistMark } from '../dto/assistant-home.dto';
import { answersView, AnswerView } from './answers';
import { buildChecklist, Checklist, whoCanChat } from './checklist';
import { listReadiness } from '../../chatbot/lists/list-purpose';
import { abilityFor, listToolName } from '../../chatbot/agent-tools/list-tools';

/**
 * UX2 (§2): gathers what the checklist reads, from what's already stored: the working copy (name,
 * greeting, what was read and learned), the example's answers, documents, sample rows, the go-live
 * gate, Try it, the common-questions test, the access list and real conversations.
 */
/**
 * FX1 S4 (TF2): a helpline number waiting for the owner's confirmation counts as one more safety
 * setting, first in line, so the home and NEXT say "Confirm your helpline number so crisis replies
 * include it". With no number waiting, nothing changes.
 */
export function withHelpline(
  settings: { done: number; total: number; missing: string[] },
  waiting: boolean,
): { done: number; total: number; missing: string[] } {
  if (!waiting) return settings;
  return {
    done: settings.done,
    total: settings.total + 1,
    missing: ['helpline', ...settings.missing],
  };
}

@Injectable()
export class ChecklistService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gate: GoLiveGateService,
    private readonly templates: TemplateService,
    private readonly registry: TemplateRegistryService,
  ) {}

  async get(chatbotId: string): Promise<Checklist> {
    const q = <T>(sql: string): Promise<T[]> =>
      this.dataSource.query(sql, [chatbotId]) as Promise<T[]>;
    const [
      [bot],
      [draft],
      [install],
      [docs],
      [people],
      [chats],
      gate,
      samples,
      lists,
    ] = await Promise.all([
      q<{
        status: string;
        last_tested_at: Date | null;
        shared_at: Date | null;
        learned_checked_at: Date | null;
        settings: Record<string, unknown> | null;
      }>(
        `SELECT status, last_tested_at, shared_at, learned_checked_at, settings
           FROM chatbots WHERE id = $1`,
      ),
      q<{
        name: string | null;
        intro: string | null;
        pages: number | null;
        crawl: string | null;
        facts: number | null;
        likely: boolean | null;
      }>(
        `SELECT draft_config->>'name' AS name, draft_config->>'introduction' AS intro,
                (crawl->>'pagesRead')::int AS pages, crawl->>'status' AS crawl,
                jsonb_array_length(COALESCE(learned->'facts', '[]'::jsonb)) AS facts,
                likely_last IS NOT NULL AS likely
           FROM bot_drafts WHERE chatbot_id = $1 AND status <> 'abandoned'
          ORDER BY "updatedAt" DESC LIMIT 1`,
      ),
      q<{ template_id: string; setup_answers: Record<string, unknown> }>(
        `SELECT template_id, setup_answers FROM chatbot_template_installs
          WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1`,
      ),
      // What it reads from: crawled pages (stored with their address) and uploaded files. The
      // owner's typed notes and "What we learned" are documents too, but not something it reads.
      q<{
        pages: number;
        ready: number;
        reading: number;
        failed: number;
        held: number;
      }>(
        `SELECT count(*) FILTER (WHERE source_url IS NOT NULL AND status = 'indexed')::int AS pages,
                count(*) FILTER (WHERE source_url IS NULL AND status = 'indexed')::int AS ready,
                count(*) FILTER (WHERE status NOT IN ('indexed', 'failed', 'needs_review'))::int AS reading,
                count(*) FILTER (WHERE status = 'failed')::int AS failed,
                count(*) FILTER (WHERE status = 'needs_review')::int AS held
           FROM kb_documents
          WHERE owner_chatbot_id = $1 AND archived_at IS NULL
            AND (source_url IS NOT NULL OR source_type <> 'paste')
            AND NOT (COALESCE(tags, '{}') && ARRAY['${TEMPLATE_KNOWLEDGE_TAG}', 'owner-notes', 'learned-facts', '${WAITING_PASSAGES_TAG}']::text[])`,
      ),
      q<{ n: number; page_access: string | null }>(
        // SV3-15 (E-28): a page open to anyone with the link (or an organisation) is someone too.
        `SELECT (SELECT count(*)::int FROM chatbot_audience WHERE chatbot_id = $1) AS n,
                (SELECT access FROM chatbot_pages WHERE chatbot_id = $1 LIMIT 1) AS page_access`,
      ),
      q<{ n: number }>(
        `SELECT count(*)::int AS n FROM chatbot_conversations WHERE chatbot_id = $1`,
      ),
      this.gate.checklist(chatbotId),
      this.templates.examplesLeft(chatbotId),
      // FX20 D4: each list with its live fields' write switches, for `listReadiness`.
      q<{
        key: string;
        name: string;
        agent_read: boolean;
        agent_write: boolean;
        fields: { agent_write: boolean }[];
      }>(
        `SELECT l.key, l.name, l.agent_read, l.agent_write,
                coalesce((SELECT jsonb_agg(jsonb_build_object('agent_write', f.agent_write))
                            FROM collection_fields f
                           WHERE f.collection_id = l.id AND f.archived_at IS NULL),
                         '[]'::jsonb) AS fields
           FROM collections l
          WHERE l.chatbot_id = $1 AND l.deleted_at IS NULL AND l.kind = 'list'
          ORDER BY l.name`,
      ),
    ]);
    let answers: { answered: number; total: number } | null = null;
    if (install) {
      const found = await this.registry.byId(install.template_id);
      const total = found?.template.setup.length ?? 0;
      const given = install.setup_answers ?? {};
      const answered = (found?.template.setup ?? []).filter((s) => {
        const v = given[s.key];
        return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== '';
      }).length;
      if (total) answers = { answered, total };
    }
    const name = (draft?.name ?? '').trim();
    // The gate's settings items (audience, a person to reach, purpose, the terms); the crisis
    // check is the safety test's own item.
    const settings = gate.items.filter((i) => i.item !== 'crisis_check');
    return buildChecklist({
      live: bot?.status === 'live',
      paused: bot?.status === 'paused',
      nameIsReal: Boolean(name) && !isDefaultName(name),
      hasGreeting: Boolean((draft?.intro ?? '').trim()),
      answers,
      pagesRead: Number(docs?.pages ?? 0),
      crawlRunning: draft?.crawl === 'running',
      crawlFailed: draft?.crawl === 'failed',
      documents: {
        ready: Number(docs?.ready ?? 0),
        reading: Number(docs?.reading ?? 0),
        failed: Number(docs?.failed ?? 0),
        held: Number(docs?.held ?? 0),
      },
      facts: Number(draft?.facts ?? 0),
      samplesLeft: samples.total,
      samplesIn: samples.lists.map((l) => l.name),
      unusableLists: lists
        .filter(
          (l) =>
            listReadiness(l, {
              find: abilityFor(
                bot?.settings as never,
                listToolName('find', l.key),
              ),
              create: abilityFor(
                bot?.settings as never,
                listToolName('create', l.key),
              ),
              update: abilityFor(
                bot?.settings as never,
                listToolName('update', l.key),
              ),
            }) !== 'ready',
        )
        .map((l) => l.name),
      safetySettings: withHelpline(
        {
          done: settings.filter((i) => i.done).length,
          total: settings.length,
          missing: settings.filter((i) => !i.done).map((i) => i.item),
        },
        // FX1 S4: a helpline number waiting for the owner's confirmation is a safety setting
        // still to do: crisis replies leave it out until then.
        helplineNeedsConfirming(
          (bot?.settings ?? {}) as Parameters<
            typeof helplineNeedsConfirming
          >[0],
        ),
      ),
      languages: gate.languages.map((l) => ({
        language: l.language,
        status: l.status,
      })),
      tested: Boolean(bot?.last_tested_at),
      // UX3 (U4): the ten common questions keep their last run on the working copy; the
      // checkup runs table also holds the safety test's, so it can't say this.
      commonQuestionsRun: Boolean(draft?.likely),
      learnedChecked: Boolean(bot?.learned_checked_at),
      shared: Boolean(bot?.shared_at),
      people: Number(people?.n ?? 0),
      pageOpen: whoCanChat.pageOpen(people?.page_access ?? null),
      conversations: Number(chats?.n ?? 0),
    });
  }

  /**
   * UX3: the owner did the thing an item asks for: copied or shared the link, or said what it
   * learned looks right. Kept from the first time; doing it again changes nothing.
   */
  /** AF2: the owner's two ticks alone (the Copilot's card reads them back). */
  async marks(
    chatbotId: string,
  ): Promise<{ shared: boolean; learnedChecked: boolean }> {
    const [bot] = (await this.dataSource.query(
      `SELECT shared_at, learned_checked_at FROM chatbots WHERE id = $1`,
      [chatbotId],
    )) as { shared_at: Date | null; learned_checked_at: Date | null }[];
    return {
      shared: Boolean(bot?.shared_at),
      learnedChecked: Boolean(bot?.learned_checked_at),
    };
  }

  async mark(chatbotId: string, mark: ChecklistMark): Promise<Checklist> {
    const column = mark === 'shared' ? 'shared_at' : 'learned_checked_at';
    await this.dataSource.query(
      `UPDATE chatbots SET ${column} = COALESCE(${column}, now()) WHERE id = $1`,
      [chatbotId],
    );
    return this.get(chatbotId);
  }

  /**
   * UX2 (§3): the example's questions with the owner's answers, as typed, and what each became.
   * Empty when no example was used.
   */
  async answers(chatbotId: string): Promise<{
    template: string | null;
    /** UX2 (§9): organisations or businesses, for suggestions that fit it. */
    templateGroup: 'organisations' | 'businesses' | null;
    answers: AnswerView[];
  }> {
    const [install] = (await this.dataSource.query(
      `SELECT template_id, setup_answers FROM chatbot_template_installs
        WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1`,
      [chatbotId],
    )) as { template_id: string; setup_answers: Record<string, unknown> }[];
    if (!install) return { template: null, templateGroup: null, answers: [] };
    const found = await this.registry.byId(install.template_id);
    if (!found) return { template: null, templateGroup: null, answers: [] };
    return {
      template: found.template.name,
      // MD1: the care-team group gets the organisations' suggestions; SS1: so do sessions.
      templateGroup:
        found.template.group === 'care_teams' ||
        found.template.group === 'sessions'
          ? 'organisations'
          : found.template.group,
      answers: answersView(
        found.template,
        (install.setup_answers ?? {}) as Parameters<typeof answersView>[1],
      ),
    };
  }
}
