import { Injectable } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { AppConfigService } from 'src/config/config.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { actualCallUsd } from 'src/pm-agent/util/run-ledger';
import { StrategyLlmService } from 'src/strategy-agent/service/strategy-llm.service';
import {
  groundedPages,
  groundingFeeUsd,
  groundingQueries,
} from 'src/strategy-agent/util/web-grounding';
import { GENERATOR_LIMITS, GENERATOR_WEB_TASK_ID } from './generator.constants';
import type { SourceItem } from './generator.store';

/** A grounded search for the generator: the pages Google Search returned, and what it cost. */
export interface GeneratorWebPort {
  search(
    query: string,
    runId: string,
  ): Promise<
    | { ok: true; items: SourceItem[]; costUsd: number }
    | { ok: false; error: string }
  >;
}

export const GENERATOR_WEB = Symbol('GENERATOR_WEB');

const MAX_OUTPUT_TOKENS = 1500;
const TIMEOUT_MS = 60_000;

/**
 * Chunk 13g: the generator's web source, on Gemini with Google Search grounding (Google models
 * only, owner 12-10), on the Strategy Agent's web researcher pick (the cheaper Gemini Flash). Only
 * the pages the grounding metadata names come back, each as `web:<url>`, so a draft can cite only
 * what Google returned. One `llm_usage` row a call, under `product_hub_generator`.
 */
@Injectable()
export class GeneratorWebSearch implements GeneratorWebPort {
  constructor(
    private readonly config: AppConfigService,
    private readonly llm: StrategyLlmService,
    private readonly usage: LlmUsageService,
  ) {}

  async search(query: string, runId: string) {
    const target = this.llm.webResearchTarget({} as never, true);
    if (!target)
      return { ok: false as const, error: 'Web search is not set up here.' };
    const model = target.model;
    let response: any;
    try {
      response = await new GoogleGenAI({
        apiKey: this.config.gemini.apiKey,
      }).models.generateContent({
        model,
        contents: query,
        config: {
          systemInstruction:
            'Search the web for what is publicly known about this product question. Answer in a few short sentences, naming the sources.',
          tools: [{ googleSearch: {} }],
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          httpOptions: { timeout: TIMEOUT_MS },
        },
      });
    } catch (error) {
      return {
        ok: false as const,
        error: (error instanceof Error ? error.message : String(error)).slice(
          0,
          300,
        ),
      };
    }
    const meta = response?.usageMetadata ?? {};
    const input = Number(meta.promptTokenCount ?? 0);
    const output =
      Number(meta.candidatesTokenCount ?? 0) +
      Number(meta.thoughtsTokenCount ?? 0);
    const queries = groundingQueries(response);
    const costUsd =
      Math.round(
        (actualCallUsd(model, input, output) +
          groundingFeeUsd(model, queries)) *
          1e4,
      ) / 1e4;
    void this.usage
      .record({
        provider: 'gemini',
        model,
        task: LlmTask.PRODUCT_HUB_GENERATOR,
        promptTokens: input,
        completionTokens: output,
        totalTokens: input + output,
        metadata: {
          feature: 'product-hub-generator',
          aiTaskId: GENERATOR_WEB_TASK_ID,
          runId,
          grounding: { queries, feeUsd: groundingFeeUsd(model, queries) },
        },
      })
      .catch(() => undefined);
    const items: SourceItem[] = groundedPages(
      response,
      GENERATOR_LIMITS.TOOL_ITEMS_MAX,
    ).map((p) => ({
      sourceRef: `web:${p.url}`,
      title: p.title,
      text: p.text,
      seenAt: new Date().toISOString(),
    }));
    return { ok: true as const, items, costUsd };
  }
}
