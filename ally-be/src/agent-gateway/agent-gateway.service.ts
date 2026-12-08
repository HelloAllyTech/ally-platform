import { ForbiddenException, Injectable } from '@nestjs/common';
import { LoggerService } from '../logger/logger.service';
import { AgentGatewayTokenService } from './agent-gateway-token.service';
import {
  AgentGatewayAgent,
  AgentGatewayCallRecord,
  AgentGatewayRefusal,
  GATEWAY_REFUSALS,
} from './agent-gateway.types';

/**
 * Where agents register (each in its own module, at init). The gateway serves only registered
 * agents and only the tools each one lists.
 */
@Injectable()
export class AgentGatewayRegistry {
  private readonly agents = new Map<string, AgentGatewayAgent>();

  register(agent: AgentGatewayAgent): void {
    if (this.agents.has(agent.agent)) {
      throw new Error(`Agent ${agent.agent} is already registered`);
    }
    const names = agent.tools.map((t) => t.name);
    if (new Set(names).size !== names.length) {
      throw new Error(`Agent ${agent.agent} registers a tool twice`);
    }
    this.agents.set(agent.agent, agent);
  }

  get(agent: string): AgentGatewayAgent | undefined {
    return this.agents.get(agent);
  }

  /** The tool names an agent serves, in registration order (for tests and for signing). */
  toolNames(agent: string): string[] {
    return (this.agents.get(agent)?.tools ?? []).map((t) => t.name);
  }
}

const reasonText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/**
 * The shared agent gateway's checks, in order, on every call:
 *
 * 1. the run token: signature, expiry, kind (401 when not valid: nothing can be logged);
 * 2. the agent it names is registered (403);
 * 3. the tool is one that agent serves, the token lists it, and the run is running;
 * 4. the tool runs. Its result passes the agent's fence.
 *
 * From step 3 on, a refusal is an answer (`{ refused: "<reason>" }`), and a failure is
 * `{ ok: false, error }`, never a thrown error, so a model reads it as "could not", not as an
 * empty source. Every call from step 3 on is written to the run's step records.
 */
@Injectable()
export class AgentGatewayService {
  private readonly logger = LoggerService.getInstance(AgentGatewayService.name);

  constructor(
    private readonly tokens: AgentGatewayTokenService,
    private readonly registry: AgentGatewayRegistry,
  ) {}

  async call(
    name: string,
    authorization: string | undefined,
    body: unknown,
  ): Promise<Record<string, unknown>> {
    const started = Date.now();
    const claims = this.tokens.verify(authorization);
    const agent = this.registry.get(claims.agent);
    if (!agent) throw new ForbiddenException('Unknown agent');
    const tool = agent.tools.find((t) => t.name === name);

    const finish = async (
      answer: Record<string, unknown>,
      call: Omit<AgentGatewayCallRecord, 'ms' | 'tool' | 'kind'>,
    ) => {
      const record: AgentGatewayCallRecord = {
        tool: name.slice(0, 60),
        kind: tool?.kind ?? 'unknown',
        ...call,
        ...(call.reason ? { reason: agent.fence(call.reason) } : {}),
        ms: Date.now() - started,
      };
      try {
        await agent.record(claims.runId, record);
      } catch (error) {
        this.logger.warn(
          `[AGENT_GATEWAY] ${agent.agent} could not record ${record.tool}: ${reasonText(error)}`,
        );
      }
      this.logger.info(
        `[AGENT_GATEWAY] ${agent.agent} ${record.tool} ${record.outcome} ${record.ms}ms`,
      );
      return answer;
    };
    const refuse = (reason: string, extra: Record<string, unknown> = {}) =>
      finish({ ...extra, refused: reason }, { outcome: 'refused', reason });

    if (!tool) return refuse(GATEWAY_REFUSALS.UNKNOWN_TOOL);
    if (!claims.tools.includes(name))
      return refuse(GATEWAY_REFUSALS.NOT_IN_TOKEN);
    if (!(await agent.isRunning(claims.runId)))
      return refuse(GATEWAY_REFUSALS.RUN_NOT_RUNNING);
    if (body !== undefined && (typeof body !== 'object' || Array.isArray(body)))
      return finish(
        { ok: false, error: 'The input must be a JSON object.' },
        { outcome: 'failed', reason: 'bad_input' },
      );

    try {
      const result = agent.fence(
        await tool.run((body ?? {}) as Record<string, unknown>, {
          agent: agent.agent,
          runId: claims.runId,
          tool: name,
        }),
      );
      const failed = result?.ok === false;
      return finish(
        result,
        failed
          ? {
              outcome: 'failed',
              reason: String(result.error ?? 'failed').slice(0, 300),
            }
          : { outcome: 'ok' },
      );
    } catch (error) {
      if (error instanceof AgentGatewayRefusal) {
        return refuse(error.reason, agent.fence(error.extra));
      }
      const message = agent.fence(reasonText(error));
      this.logger.warn(
        `[AGENT_GATEWAY] ${agent.agent} ${name} failed: ${message}`,
      );
      return finish(
        { ok: false, error: message },
        { outcome: 'failed', reason: message },
      );
    }
  }
}
