import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { stripMarkdownFences } from 'src/learn/util/autofill-shared.util';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import { ROLEPLAY_LAB_BRIEF_WRITER, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { RoleplayLabService } from './roleplay-lab.service';

/** AI-task-registry row id; the key for per-task model config. */
const AI_TASK_ID = 'roleplay-lab-brief-writer';
const MAX_TOKENS = 2000;
const TIMEOUT_MS = 60_000;
/** The ingredient that lists the micro skills a roleplay can focus on. */
const MICRO_SKILLS = 'ING-001';

export interface RoleplayLabBrief {
  title: string;
  brief: string;
}

/** The micro skills' names ("MS-02 Talking with the person"), from ING-001's doc headings. */
export function microSkillNames(doc: string): string[] {
  return [...doc.matchAll(/^##\s+(MS-\d{2}\s+.+?)\s*$/gm)].map((m) => m[1]);
}

/** The first names existing roleplays use, from their titles ("Priya, the night before…"). */
export function takenNames(titles: string[]): string[] {
  const names = titles
    .map((title) => title.split(',')[0].trim())
    .filter((name) => name && !name.includes(' '));
  return [...new Set(names)];
}

/** The model's answer as a brief, or null when it is not one. */
export function parseBrief(text: string): RoleplayLabBrief | null {
  try {
    const answer = JSON.parse(stripMarkdownFences(text)) as Partial<
      Record<keyof RoleplayLabBrief, unknown>
    >;
    const title = typeof answer.title === 'string' ? answer.title.trim() : '';
    const brief = typeof answer.brief === 'string' ? answer.brief.trim() : '';
    return brief ? { title: title.slice(0, 120), brief } : null;
  } catch {
    return null;
  }
}

/**
 * The Build tab's brief writer: a trainer types a rough idea and gets back a
 * brief that covers what the builder asks about first (ally-ai-learn
 * builds.py, step 1), so the build can start without a round of questions.
 * The trainer reads and edits it; nothing is built until they start a build.
 */
@Injectable()
export class RoleplayLabBriefService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabBriefService.name,
  );

  constructor(
    private readonly lab: RoleplayLabService,
    private readonly prompts: PromptSharedService,
    private readonly llm: LlmCompletionService,
  ) {}

  async write(idea: string): Promise<RoleplayLabBrief> {
    const template = await this.prompts.getPromptByCode(
      ROLEPLAY_LAB_BRIEF_WRITER.code,
    );
    if (!template) {
      // Seeded into the Skills Store from its .txt on the first deploy.
      throw new ServiceUnavailableException(
        "The brief writer isn't set up yet. Try again later.",
      );
    }
    const { skills, existing } = await this.fromCatalog();
    const result = await this.llm.complete({
      taskId: AI_TASK_ID,
      task: LlmTask.ROLEPLAY_LAB_BRIEF,
      promptCode: ROLEPLAY_LAB_BRIEF_WRITER.code,
      system: renderPrompt(ROLEPLAY_LAB_BRIEF_WRITER, template, {
        idea: idea.trim(),
        skills: skills.join('\n'),
        existing: existing.join('\n'),
      }),
      prompt: 'Write the brief now.',
      maxTokens: MAX_TOKENS,
      timeoutMs: TIMEOUT_MS,
      jsonMode: true,
    });
    const brief = parseBrief(result.text);
    if (!brief) {
      this.logger.warn('[ROLEPLAY_LAB_BRIEF] the answer was not a brief');
      throw new BadGatewayException("Couldn't write a brief. Try again.");
    }
    return brief;
  }

  /**
   * From the ingredient catalog: the micro skills' names, and the first names of
   * the roleplays that use them (every roleplay pins ING-001), so a new caller gets
   * a different name. Empty when the worker can't be reached: the brief is still useful.
   */
  private async fromCatalog(): Promise<{
    skills: string[];
    existing: string[];
  }> {
    try {
      const catalog = await this.lab.ingredients();
      const skills = catalog.ingredients.find((i) => i.code === MICRO_SKILLS);
      return {
        skills:
          typeof skills?.doc === 'string' ? microSkillNames(skills.doc) : [],
        existing: takenNames((skills?.usedBy ?? []).map((user) => user.title)),
      };
    } catch {
      return { skills: [], existing: [] };
    }
  }
}
