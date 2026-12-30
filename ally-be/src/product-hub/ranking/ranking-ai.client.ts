import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';

export interface RankAsk {
  items: { id: string; title: string; summary: string }[];
  lanes: { id: string; statement: string }[];
  /** Newest first. */
  decisions: {
    title: string;
    summary: string;
    accepted: boolean;
    reason: string;
    /** 12-30: what came of it once released. */
    result?: string;
  }[];
}

export interface RankAnswer {
  id: string;
  /** False: the model could not answer, so the proposal keeps the place it had. */
  checked: boolean;
  laneId: string | null;
  fit: number;
  impact: number;
  owner: number | null;
  like: number | null;
}

export interface RankingAiPort {
  rank(ask: RankAsk): Promise<RankAnswer[]>;
}

export const RANKING_AI = Symbol('RANKING_AI');
const TIMEOUT_MS = 120_000;

@Injectable()
export class RankingAiClient implements RankingAiPort {
  constructor(
    private readonly config: AppConfigService,
    private readonly privacy: HubPrivacyFence,
  ) {}

  async rank(ask: RankAsk): Promise<RankAnswer[]> {
    // No end user's personal data reaches a model (owner, 12-16).
    const safe = await this.privacy.scrubBody(ask);
    const { apiUrl, outboundApiKey } = this.config.ai;
    const { data } = await axios.post<{ items: RankAnswer[] }>(
      `${apiUrl}/api/v1/product-hub/ranking`,
      safe,
      { headers: { 'x-api-key': outboundApiKey }, timeout: TIMEOUT_MS },
    );
    return Array.isArray(data?.items) ? data.items : [];
  }
}
