import { Injectable } from '@nestjs/common';

export type StrategyAgentEvent =
  | { type: 'feed.updated' }
  | { type: 'document.updated'; version: number }
  | { type: 'state.updated' };

/**
 * In-process bus from the services to the Socket.IO gateway (ids only; the client refetches over
 * REST, where authorisation and shaping live). Same pattern as the PM agent's events service.
 */
@Injectable()
export class StrategyEventsService {
  private listener: ((event: StrategyAgentEvent) => void) | null = null;

  setListener(listener: ((event: StrategyAgentEvent) => void) | null): void {
    this.listener = listener;
  }

  emit(event: StrategyAgentEvent): void {
    try {
      this.listener?.(event);
    } catch {
      // A broken socket never breaks the write that triggered it.
    }
  }
}
