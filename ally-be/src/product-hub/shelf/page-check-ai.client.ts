import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { AppConfigService } from 'src/config/config.service';
import type { GenerationRunRequest } from '../generator/generator-ai.client';
import type { PastBet } from '../outcomes/bet-result.rules';
import type { MiniPrd } from '../generator/mini-prd.rules';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import type { IdeaPageCheck } from './idea-page.store';
import type { HubMetric } from './metrics.rules';
import type { OnePage } from './one-page.rules';
import { IDEA_PAGE } from './shelf.constants';

type RoleModel = { model: string; backupModel?: string | null };

/** ally-ai `app/core/product_hub/page_check.py`. */
export interface PageCheckAsk {
  runId: string;
  title: string;
  /** The interview's PRD, as Markdown. */
  prd: string;
  metrics: HubMetric[];
  wontDo: { id: string; statement: string }[];
  released: string[];
  definitions: string;
  /** The page a person changed. Absent: write one from the PRD. */
  onePage?: OnePage;
  miniPrd?: MiniPrd | null;
  askedFor?: string[];
  /** 12-30: what became of earlier released PRDs. */
  pastBets?: PastBet[];
  writer: RoleModel;
  critic: RoleModel;
  prices: NonNullable<GenerationRunRequest['prices']>;
  budgetUsd: number;
}

export interface PageCheckAnswer {
  /** `failed` and `budget`: nobody judged it. */
  status: 'ok' | 'failed' | 'budget';
  onePage: Record<string, unknown> | null;
  miniPrd: MiniPrd | null;
  fault: string | null;
  checks: IdeaPageCheck[];
  against: string | null;
  criticModel: string | null;
  passed: boolean;
  costUsd: number;
}

export interface PageCheckAiPort {
  check(ask: PageCheckAsk): Promise<PageCheckAnswer>;
}

export const PAGE_CHECK_AI = Symbol('PAGE_CHECK_AI');

@Injectable()
export class PageCheckAiClient implements PageCheckAiPort {
  constructor(
    private readonly config: AppConfigService,
    private readonly privacy: HubPrivacyFence,
  ) {}

  async check(ask: PageCheckAsk): Promise<PageCheckAnswer> {
    // No end user's personal data reaches a model (owner, 12-16).
    const safe = await this.privacy.scrubBody(ask);
    const { apiUrl, outboundApiKey } = this.config.ai;
    const { data } = await axios.post<PageCheckAnswer>(
      `${apiUrl}/api/v1/product-hub/page-checks`,
      safe,
      {
        headers: { 'x-api-key': outboundApiKey },
        timeout: IDEA_PAGE.TIMEOUT_MS,
      },
    );
    return data;
  }
}
