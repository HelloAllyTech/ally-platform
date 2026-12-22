import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { AppConfigService } from '../config/config.service';
import { AgentGatewayClaims } from './agent-gateway.types';

/** A run token lives at most 15 minutes; a longer run asks ally-be for a fresh one. */
export const AGENT_GATEWAY_TOKEN_TTL_S = 15 * 60;

/** The label the shared gateway's secret is derived under: no other token verifies with it. */
const SECRET_LABEL = 'shared-agent-gateway-v1';

/**
 * A gateway's signing secret, derived under its own label from AGENT_GATEWAY_SECRET (or the access
 * secret): tokens signed under one label never verify under another. Shared with the Copilot's
 * core gateway (AF1), which signs its own `copilot_run` tokens under its own label.
 */
export function deriveGatewaySecret(
  config: AppConfigService,
  label: string,
): string {
  const base = config.agentGatewaySecret || config.jwt.accessToken.secret;
  if (!base) throw new Error('No secret to sign agent gateway tokens with');
  return createHmac('sha256', base).update(label).digest('hex');
}

/**
 * Signs and verifies the shared agent gateway's run tokens: HS256, claims
 * `{ kind, agent, runId, tools, exp }`, 15 minutes at most.
 *
 * One secret for every agent (decided in chunk 14): the token's `agent` claim decides which
 * agent's tools and runs it reaches, and all agents are checked in this one process, so a secret
 * per agent would add configuration without separating anything. The secret is derived, under its
 * own label, from AGENT_GATEWAY_SECRET when set and from the access secret otherwise, so it is never
 * the secret of the chatbot gateway (`chatbot/agent-tools`), the Debrief gateway or a user's JWT,
 * and none of those tokens verifies here (nor the reverse). It never leaves ally-be.
 */
@Injectable()
export class AgentGatewayTokenService {
  constructor(private readonly config: AppConfigService) {}

  private secret(): string {
    return deriveGatewaySecret(this.config, SECRET_LABEL);
  }

  sign(
    claims: { agent: string; runId: string; tools: readonly string[] },
    ttlSeconds: number = AGENT_GATEWAY_TOKEN_TTL_S,
  ): string {
    return jwt.sign(
      {
        kind: 'agent_gateway_run',
        agent: claims.agent,
        runId: claims.runId,
        tools: [...claims.tools],
      },
      this.secret(),
      {
        algorithm: 'HS256',
        expiresIn: Math.max(
          1,
          Math.min(Math.ceil(ttlSeconds), AGENT_GATEWAY_TOKEN_TTL_S),
        ),
      },
    );
  }

  /** Where ally-ai calls the gateway back: `PUBLIC_API_BASE_URL`, as for Debrief. */
  gatewayUrl(): string {
    return `${this.config.publicApiBaseUrl.replace(/\/+$/, '')}/api/v1/internal/agent-gateway`;
  }

  /** The bearer token's claims; 401 when missing, badly signed, expired or malformed. */
  verify(authorization: string | undefined): AgentGatewayClaims {
    const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Run token missing');
    let claims: jwt.JwtPayload | string;
    try {
      claims = jwt.verify(token, this.secret(), { algorithms: ['HS256'] });
    } catch (e) {
      throw new UnauthorizedException(
        e instanceof jwt.TokenExpiredError
          ? 'Run token expired'
          : 'Invalid run token',
      );
    }
    if (
      typeof claims === 'string' ||
      claims.kind !== 'agent_gateway_run' ||
      typeof claims.agent !== 'string' ||
      typeof claims.runId !== 'string' ||
      !Array.isArray(claims.tools) ||
      !claims.tools.every((t: unknown) => typeof t === 'string')
    ) {
      throw new UnauthorizedException('Invalid run token');
    }
    return claims as AgentGatewayClaims;
  }
}
