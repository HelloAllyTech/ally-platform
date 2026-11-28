import { Injectable } from '@nestjs/common';
import { PmAgentRoadmapPort } from './pm-agent-roadmap-port.service';

/**
 * Tells the Roadmap Owners when the PM Agent has something waiting for a decision (US-54):
 * new cards after a run, a card whose filing stopped, a lesson proposed. Delivered as Roadmap
 * notices, which the Needs-you feed reads. Replaces the "Notify in Slack" setting, which saved
 * a flag nothing read; the column stays but is no longer read or written.
 */
@Injectable()
export class PmAgentNoticeService {
  constructor(private readonly roadmap: PmAgentRoadmapPort) {}

  cardsWaiting(count: number): Promise<void> {
    if (count <= 0) return Promise.resolve();
    return this.roadmap.notifyOwnersOfAgentEvent(
      'cards_waiting',
      `The PM Agent added ${count} card${count === 1 ? '' : 's'} for you to review.`,
    );
  }

  cardStuck(title: string): Promise<void> {
    return this.roadmap.notifyOwnersOfAgentEvent(
      'card_stuck',
      `A PM Agent card could not be filed and needs a decision: ${title.slice(0, 120)}`,
    );
  }

  lessonsProposed(count: number): Promise<void> {
    if (count <= 0) return Promise.resolve();
    return this.roadmap.notifyOwnersOfAgentEvent(
      'lesson_proposed',
      `The PM Agent proposed ${count} lesson${count === 1 ? '' : 's'} for you to confirm.`,
    );
  }
}
