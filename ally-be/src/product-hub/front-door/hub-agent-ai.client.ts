import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import type { InterviewRoleSpec } from '../interview/interview-ai.client';
import { FRONT_DOOR_LIMITS, type AgentMode } from './front-door.constants';

/**
 * The Hub agent run contract with ally-ai (`POST /api/v1/product-hub/agent-runs`). ally-be packs
 * the role (prompt text, models), the cap, the asker's words and a gateway token whose tools are
 * the run's allowlist; ally-ai runs the Hub agent's graph and acts only through the gateway.
 */
export interface HubAgentRunRequest {
  run_id: string;
  mode: AgentMode;
  words: string;
  gateway_url: string;
  token: string;
  cap_usd: number;
  prices: Record<string, { input_per_m: number; output_per_m: number }>;
  role: InterviewRoleSpec;
  tools: {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  }[];
  settings: Record<string, unknown>;
}

export interface HubAgentRunResult {
  status: 'finished' | 'budget_spent' | 'failed';
  answer?: { text?: string; refs?: unknown[] } | null;
  steps: Record<string, unknown>[];
  estimated_cost_usd: number;
  error?: string | null;
}

export interface HubAgentAiPort {
  run(body: HubAgentRunRequest): Promise<HubAgentRunResult>;
}

export const HUB_AGENT_AI = Symbol('HUB_AGENT_AI');

@Injectable()
export class HubAgentAiClient implements HubAgentAiPort {
  constructor(
    private readonly config: AppConfigService,
    private readonly privacy: HubPrivacyFence,
  ) {}

  async run(body: HubAgentRunRequest): Promise<HubAgentRunResult> {
    // No end user's personal data reaches a model (owner, 12-16).
    const safe = await this.privacy.scrubBody(body);
    const { apiUrl, outboundApiKey } = this.config.ai;
    try {
      const res = await axios.post<HubAgentRunResult>(
        `${apiUrl}/api/v1/product-hub/agent-runs`,
        safe,
        {
          headers: { 'x-api-key': outboundApiKey },
          timeout: FRONT_DOOR_LIMITS.RUN_TIMEOUT_MS,
        },
      );
      return res.data;
    } catch (thrown) {
      const status = (thrown as AxiosError)?.response?.status;
      throw new Error(
        `ally-ai did not run the Hub agent (${status ?? (thrown as Error)?.message})`,
      );
    }
  }
}
