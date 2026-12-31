import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ENDPOINTS } from 'src/ai/constants/endpoints.constants';
import { AiService } from 'src/ai/service/ai.service';
import { LoggerService } from 'src/logger/logger.service';
import type { ScenePlan } from '../storyboard/scene-plan';
import type { SceneChange } from '../storyboard/chat-change';
import { sampleChat } from '../storyboard/sample-chat';
import { samplePlan } from '../storyboard/sample-planner';
import type { Storyboard } from '../storyboard/types';
import {
  sampleWrite,
  type WriteKind,
  type WriterFact,
} from '../storyboard/sample-writer';
import { MAX_SCENES, oneSpaced } from '../storyboard/script';
import { storypotConfig } from '../storypot.config';
import {
  STORYPOT_AI_CENTS_PER_1000_CHARS,
  STORYPOT_ERROR,
  StorypotAiMode,
} from '../storypot.constants';
import { StorypotCreditsService } from './storypot-credits.service';
import { StorypotSettingsService } from './storypot-settings.service';

const PLAN_SCENES_PROMPT = 'ally_ai_storypot_plan_scenes';

interface AgentMeta {
  failed: boolean;
  reason: string;
  model: string;
  attempts: number;
  prompt_chars: number;
  answer_chars: number;
}

export interface PlanScenesInput {
  tenantId: string;
  sentences: string[];
  language: 'en' | 'hi';
  style: 'paper' | 'blocks';
  tone: string;
  rules: string[];
  images: { id: string; title: string }[];
}

export interface PlanScenesAnswer {
  mode: StorypotAiMode;
  plans: ScenePlan[];
  suggestions: { sentence: number; after: string; reason: string }[];
}

type RawPlan = Omit<ScenePlan, 'imageId'> & { image_id?: string | null };

/** Nulls from the model's optional fields become "not given". */
const cleanPlans = (scenes: RawPlan[] | undefined): ScenePlan[] =>
  (scenes ?? []).map((scene) => {
    const plan: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(scene)) {
      if (value !== null && value !== undefined)
        plan[key === 'image_id' ? 'imageId' : key] = value;
    }
    return plan as unknown as ScenePlan;
  });

export interface WriteScriptInput {
  tenantId: string;
  kind: WriteKind;
  brief: string;
  answers: { question: string; answer: string }[];
  language: 'en' | 'hi';
  style: 'paper' | 'blocks';
  tone: string;
  facts: WriterFact[];
  rules: string[];
  images: { id: string; title: string }[];
}

export interface WriteScriptAnswer {
  mode: StorypotAiMode;
  questions: string[];
  title: string;
  /** `fact`: the position in the facts given that the sentence relies on, if any. */
  sentences: { text: string; fact?: number }[];
  plans: ScenePlan[];
}

/** Plain words for why Claude did not answer. The person's work is always kept. */
const FAILURE_WORDS: Record<string, string> = {
  no_key:
    'Storypot is set to use Claude, but Claude is not set up yet. Please tell Ally.',
  not_claude:
    "Storypot's AI model setting is not a Claude model. Please tell Ally.",
};
const FAILURE_DEFAULT =
  "Claude couldn't answer just now, even after a second try. Nothing you wrote was lost. Please try again in a minute.";

/**
 * The one door from Storypot to the AI. In `live` mode it asks Claude through ally-ai (Ally's
 * shared AI layer) and charges the organisation's credits; in `sample` mode it answers from
 * plain rules in code. It never switches from one to the other because a call failed.
 */
@Injectable()
export class StorypotWriterService {
  private readonly logger = LoggerService.getInstance(
    StorypotWriterService.name,
  );

  constructor(
    private readonly ai: AiService,
    private readonly settings: StorypotSettingsService,
    private readonly credits: StorypotCreditsService,
  ) {}

  mode(): StorypotAiMode {
    return storypotConfig.aiMode();
  }

  private failed(reason: string): ServiceUnavailableException {
    return new ServiceUnavailableException({
      message: FAILURE_WORDS[reason] ?? FAILURE_DEFAULT,
      errorCode: STORYPOT_ERROR.aiFailed,
    });
  }

  /** Runs one agent job, turns a failure into plain words, and charges for an answer. */
  private async ask<R extends { meta: AgentMeta }>(
    tenantId: string,
    endpoint: string,
    promptCode: string,
    tier: keyof typeof STORYPOT_AI_CENTS_PER_1000_CHARS,
    body: Record<string, unknown>,
    what: string,
  ): Promise<R> {
    const models = await this.settings.get('models');
    let answer: R;
    try {
      const prompts = await this.ai.getPromptOverrides([promptCode]);
      answer = await this.ai.storypotAgent<R, Record<string, unknown>>(
        endpoint,
        {
          ...body,
          model: models[tier],
          prompts,
        },
      );
    } catch (error) {
      // The class only: the error can carry the organisation's script.
      this.logger.warn(
        `Storypot agent did not answer (${what}): ${(error as Error)?.name}`,
      );
      throw this.failed('unreachable');
    }
    if (!answer?.meta || answer.meta.failed) {
      this.logger.warn(
        `Storypot agent failed (${what}): ${answer?.meta?.reason ?? 'no answer'}`,
      );
      throw this.failed(answer?.meta?.reason ?? '');
    }

    const price = STORYPOT_AI_CENTS_PER_1000_CHARS[tier];
    const cents =
      (answer.meta.prompt_chars / 1000) * price.prompt +
      (answer.meta.answer_chars / 1000) * price.answer;
    const { creditsPerAiCent } = await this.settings.get('prices');
    await this.credits.aiCost(
      tenantId,
      Math.ceil(cents * creditsPerAiCent),
      what,
    );
    return answer;
  }

  /** How each scene of an organisation's own script looks, and optional rewordings. */
  async planScenes(input: PlanScenesInput): Promise<PlanScenesAnswer> {
    if (this.mode() === 'sample') {
      const sample = samplePlan(
        input.sentences,
        input.images.map((image) => image.id),
      );
      return { mode: 'sample', ...sample };
    }
    const answer = await this.ask<{
      meta: AgentMeta;
      scenes: (Omit<ScenePlan, 'imageId'> & { image_id?: string | null })[];
      suggestions: { sentence: number; after: string; reason: string }[];
    }>(
      input.tenantId,
      ENDPOINTS.STORYPOT_PLAN_SCENES,
      PLAN_SCENES_PROMPT,
      'writer',
      {
        sentences: input.sentences,
        language: input.language,
        style: input.style,
        tone: input.tone,
        rules: input.rules,
        images: input.images,
        max_scenes: MAX_SCENES,
      },
      'Scenes from your script',
    );
    const plans = cleanPlans(answer.scenes);
    return { mode: 'live', plans, suggestions: answer.suggestions ?? [] };
  }

  /**
   * Live mode's fact and safety check of everything a video says and shows. Reports only:
   * the approval service decides what blocks. Sample mode never calls this.
   */
  async check(input: {
    tenantId: string;
    lines: string[];
    facts: string[];
    rules: string[];
    strictTopics: string[];
  }) {
    const answer = await this.ask<{
      meta: AgentMeta;
      claims: { line: number; text: string; supported_by: number | null }[];
      safety: { line: number; problem: string; blocks: boolean }[];
      topics: string[];
    }>(
      input.tenantId,
      ENDPOINTS.STORYPOT_CHECK,
      'ally_ai_storypot_check',
      'writer',
      {
        lines: input.lines,
        facts: input.facts,
        rules: input.rules,
        strict_topics: input.strictTopics,
      },
      'Checking a video',
    );
    return {
      claims: answer.claims ?? [],
      safety: answer.safety ?? [],
      topics: answer.topics ?? [],
    };
  }

  /** Live mode's caption suggestions, one per platform. The helper model: a small job. */
  async shareCaptions(input: {
    tenantId: string;
    title: string;
    lines: string[];
    language: 'en' | 'hi';
    tone: string;
    rules: string[];
    platforms: string[];
  }) {
    const answer = await this.ask<{
      meta: AgentMeta;
      captions: {
        platform: 'instagram' | 'facebook' | 'linkedin';
        text: string;
      }[];
    }>(
      input.tenantId,
      ENDPOINTS.STORYPOT_SHARE_CAPTIONS,
      'ally_ai_storypot_share_captions',
      'helper',
      {
        title: input.title,
        lines: input.lines,
        language: input.language,
        tone: input.tone,
        rules: input.rules,
        platforms: input.platforms,
      },
      'Caption suggestions',
    );
    return answer.captions ?? [];
  }

  /**
   * A script from an idea or a template, with its scenes: or, first, the few questions only
   * the organisation can answer. Sample mode uses plain rules and the organisation's own
   * words; live mode asks Claude, which must tie every fact to a numbered ingredient.
   */
  async writeScript(input: WriteScriptInput): Promise<WriteScriptAnswer> {
    if (this.mode() === 'sample') {
      const written = sampleWrite(input);
      if (written.questions.length) {
        return { mode: 'sample', ...written, plans: [] };
      }
      const plan = samplePlan(
        written.sentences.map((s) => s.text),
        input.images.map((image) => image.id),
      );
      return { mode: 'sample', ...written, plans: plan.plans };
    }
    const answer = await this.ask<{
      meta: AgentMeta;
      questions: string[];
      title: string;
      sentences: { text: string; facts: number[] }[];
      scenes: RawPlan[];
    }>(
      input.tenantId,
      ENDPOINTS.STORYPOT_WRITE_SCRIPT,
      'ally_ai_storypot_write_script',
      'writer',
      {
        kind: input.kind,
        brief: input.brief,
        answers: input.answers,
        language: input.language,
        style: input.style,
        tone: input.tone,
        // The source goes with the fact so the writer can see where each came from.
        facts: input.facts.map((f) =>
          f.source ? `${f.text} (source: ${f.source})` : f.text,
        ),
        rules: input.rules,
        images: input.images,
        max_scenes: MAX_SCENES,
      },
      'Writing a script',
    );
    return {
      mode: 'live',
      questions: (answer.questions ?? [])
        .map((q) => oneSpaced(String(q)).slice(0, 200))
        .filter(Boolean)
        .slice(0, 3),
      title: oneSpaced(String(answer.title ?? '')),
      sentences: (answer.sentences ?? []).map((s) => {
        // Facts are numbered from 1 in the prompt. A number that is not in the list is dropped.
        const fact = (s.facts ?? [])
          .map((n) => Number(n) - 1)
          .find((n) => Number.isInteger(n) && n >= 0 && n < input.facts.length);
        return {
          text: oneSpaced(String(s.text ?? '')),
          ...(fact === undefined ? {} : { fact }),
        };
      }),
      plans: cleanPlans(answer.scenes),
    };
  }

  /**
   * What the person asked for in the chat, as a short list of named changes. The agent
   * only proposes: code applies the changes to a copy, the person sees before and after,
   * and nothing is saved unless they accept. It is told what the scenes say and show, and
   * nothing else about the organisation.
   */
  async chatChange(input: {
    tenantId: string;
    storyboard: Storyboard;
    sceneLines: string[];
    request: string;
    ownScript: boolean;
    images: { id: string; title: string }[];
  }): Promise<{ mode: StorypotAiMode; reply: string; changes: SceneChange[] }> {
    if (this.mode() === 'sample') {
      return { mode: 'sample', ...sampleChat(input.storyboard, input.request) };
    }
    const answer = await this.ask<{
      meta: AgentMeta;
      reply: string;
      changes: SceneChange[];
    }>(
      input.tenantId,
      ENDPOINTS.STORYPOT_CHAT_CHANGE,
      'ally_ai_storypot_chat_change',
      'writer',
      {
        scenes: input.sceneLines,
        request: input.request,
        language: input.storyboard.language,
        own_script: input.ownScript,
        images: input.images,
        max_scenes: MAX_SCENES,
      },
      'A change asked for in the chat',
    );
    return {
      mode: 'live',
      reply: oneSpaced(String(answer.reply ?? '')).slice(0, 600),
      changes: Array.isArray(answer.changes) ? answer.changes : [],
    };
  }
}
