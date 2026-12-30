import { HttpException } from '@nestjs/common';

/**
 * What the Roadmap (product-opportunities) tells Builder about an idea's session before Builder works
 * on it (Roadmap flow fixes US-33). Builder cannot import the roadmap (ProductOpportunitiesModule
 * imports BuilderModule), so the roadmap registers its handlers at module init
 * (RoadmapIdeaBuildGateService) and Builder calls through here, like `planGateRegistry`.
 * With nothing registered (a unit fixture, the eval sandbox) every check passes, so Builder
 * behaves exactly as it did before. A session no idea points at is never gated.
 */
export interface IdeaBuildGateHandlers {
  /**
   * A person pressed Start build (or retry, or Apply now) on this session. Throws an
   * HttpException when the session is an idea's and the Roadmap says no: only the assigned
   * builder or an Owner, once the plan is ready, while the idea is live.
   */
  assertCanStartBuild(sessionId: string, userId: number): Promise<void>;
  /**
   * Automatic work (a next milestone, a review run, a fix request, a branch update): false when
   * the session is an idea's and the idea is no longer live (declined, closed, archived).
   */
  allowsAutomation(sessionId: string): Promise<boolean>;
}

class IdeaBuildGateRegistry {
  private handlers: IdeaBuildGateHandlers | null = null;

  register(handlers: IdeaBuildGateHandlers): void {
    this.handlers = handlers;
  }

  /** For tests. */
  clear(): void {
    this.handlers = null;
  }

  /** Rethrows the Roadmap's refusal; any other failure to read the gate lets the start through. */
  async assertCanStartBuild(sessionId: string, userId: number): Promise<void> {
    if (!this.handlers) return;
    try {
      await this.handlers.assertCanStartBuild(sessionId, userId);
    } catch (error) {
      if (error instanceof HttpException) throw error;
    }
  }

  /** Never throws: a gate that cannot be read leaves automation as it was. */
  async allowsAutomation(sessionId: string): Promise<boolean> {
    if (!this.handlers) return true;
    try {
      return await this.handlers.allowsAutomation(sessionId);
    } catch {
      return true;
    }
  }
}

export const ideaBuildGateRegistry = new IdeaBuildGateRegistry();
