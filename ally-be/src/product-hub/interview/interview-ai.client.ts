import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { INTERVIEW_LIMITS } from './interview.constants';

/**
 * The interview run contract with ally-ai (`POST /api/v1/product-hub/interview-runs`). ally-be
 * packs the roles (prompt text, schema, models), the cap and the gateway token; ally-ai runs the
 * Idea agent's graph and acts only through the agent gateway. A failure still answers 200 with a
 * reason; a transport failure throws here.
 */
export interface InterviewRoleSpec {
  task_id: string;
  prompt_code: string;
  system: string;
  schema_name: string;
  answer_schema: Record<string, unknown>;
  model: string;
  backup_model: string | null;
  max_tokens: number;
}

export interface InterviewRunRequest {
  run_id: string;
  pass: 'fast' | 'deep';
  gateway_url: string;
  token: string;
  cap_usd: number;
  prices: Record<string, { input_per_m: number; output_per_m: number }>;
  roles: {
    questions: InterviewRoleSpec;
    researcher: InterviewRoleSpec;
    critic: InterviewRoleSpec;
    /** Chunk 10o: a deep pass's web search loop, when the Hub setting and a key allow it. */
    web_researcher?: InterviewRoleSpec;
  };
  research_tools: {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  }[];
  settings: Record<string, unknown>;
}

export interface InterviewRunResult {
  status: 'finished' | 'budget_spent' | 'failed';
  steps: Record<string, unknown>[];
  estimated_cost_usd: number;
  outcome?: Record<string, unknown> | null;
  error?: string | null;
}

export interface InterviewAiPort {
  run(body: InterviewRunRequest): Promise<InterviewRunResult>;
}

export const INTERVIEW_AI = Symbol('INTERVIEW_AI');

@Injectable()
export class InterviewAiClient implements InterviewAiPort {
  constructor(
    private readonly config: AppConfigService,
    private readonly privacy: HubPrivacyFence,
  ) {}

  async run(body: InterviewRunRequest): Promise<InterviewRunResult> {
    // No end user's personal data reaches a model (owner, 12-16).
    const safe = await this.privacy.scrubBody(body);
    const { apiUrl, outboundApiKey } = this.config.ai;
    try {
      const res = await axios.post<InterviewRunResult>(
        `${apiUrl}/api/v1/product-hub/interview-runs`,
        safe,
        {
          headers: { 'x-api-key': outboundApiKey },
          timeout: INTERVIEW_LIMITS.RUN_TIMEOUT_MS,
        },
      );
      return res.data;
    } catch (thrown) {
      const status = (thrown as AxiosError)?.response?.status;
      throw new Error(
        `ally-ai did not run the interview (${status ?? (thrown as Error)?.message})`,
      );
    }
  }
}
