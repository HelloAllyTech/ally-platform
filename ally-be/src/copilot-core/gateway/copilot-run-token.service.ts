import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { deriveGatewaySecret } from 'src/agent-gateway/agent-gateway-token.service';
import { AppConfigService } from 'src/config/config.service';
import { COPILOT_CORE } from '../copilot-core.constants';

/** What a Copilot run may do, signed by ally-be for one run of the graph. */
export interface CopilotRunClaims {
  kind: typeof COPILOT_CORE.TOKEN_KIND;
  /** The person the Copilot acts for: every write runs as them. */
  userId: number;
  chatbotId: string;
  /** The Copilot session (= the graph's thread). */
  threadId: string;
  runId: string;
  /** The tools this run may call (AF1: the catalogue, narrowed by allowed actions). */
  tools: string[];
  /** An eval run's id: the tools read and write that run's sandbox, never a real bot. */
  sandbox?: string;
  /** The assistant message the run's cards are shown on. */
  messageId?: string;
  exp?: number;
}

/**
 * Signs and verifies the core's run tokens (AF1-LOOP-DESIGN.md §5a): HS256 under the core's own
 * derived secret, 15 minutes at most, a fresh one per resume. They never verify at the shared
 * agent gateway, and its tokens never verify here: the Copilot acts as a person, which no
 * registered agent may.
 */
@Injectable()
export class CopilotRunTokenService {
  constructor(private readonly config: AppConfigService) {}

  private secret(): string {
    return deriveGatewaySecret(this.config, COPILOT_CORE.SECRET_LABEL);
  }

  sign(claims: Omit<CopilotRunClaims, 'kind' | 'exp'>): string {
    return jwt.sign(
      {
        kind: COPILOT_CORE.TOKEN_KIND,
        userId: claims.userId,
        chatbotId: claims.chatbotId,
        threadId: claims.threadId,
        runId: claims.runId,
        tools: [...claims.tools],
        ...(claims.sandbox ? { sandbox: claims.sandbox } : {}),
        ...(claims.messageId ? { messageId: claims.messageId } : {}),
      },
      this.secret(),
      { algorithm: 'HS256', expiresIn: COPILOT_CORE.TOKEN_TTL_S },
    );
  }

  /** Where ally-ai calls the core's gateway back. */
  gatewayUrl(): string {
    return `${this.config.publicApiBaseUrl.replace(/\/+$/, '')}/api/v1/internal/copilot`;
  }

  /** The bearer token's claims; 401 when missing, badly signed, expired or malformed. */
  verify(authorization: string | undefined): CopilotRunClaims {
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
      claims.kind !== COPILOT_CORE.TOKEN_KIND ||
      typeof claims.userId !== 'number' ||
      typeof claims.chatbotId !== 'string' ||
      typeof claims.threadId !== 'string' ||
      typeof claims.runId !== 'string' ||
      !Array.isArray(claims.tools) ||
      !claims.tools.every((t: unknown) => typeof t === 'string') ||
      (claims.sandbox !== undefined && typeof claims.sandbox !== 'string')
    ) {
      throw new UnauthorizedException('Invalid run token');
    }
    return claims as CopilotRunClaims;
  }
}
