import { Injectable } from '@nestjs/common';
import { PmAgentRoadmapPort } from './pm-agent-roadmap-port.service';

/**
 * Tells the Roadmap Owners when the PM Agent has something waiting for a decision (US-54):
 * new questions after a run, a card whose filing stopped, a lesson proposed. Delivered as Roadmap
 * notices, which the Needs-you feed reads. Replaces the "Notify in Slack" setting, which saved
 * a flag nothing read; the column stays but is no longer read or written.
 *
 * New recommendations get no notice here: each is filed to the Roadmap on creation, and the
 * Roadmap's own SUBMITTED notice tells the Owners about every filed idea.
 */
@Injectable()
export class PmAgentNoticeService {
  constructor(private readonly roadmap: PmAgentRoadmapPort) {}

  /** Question cards a run added. `cards_waiting` is kept as the stored source kind. */
  questionsAsked(count: number): Promise<void> {
    if (count <= 0) return Promise.resolve();
    return this.roadmap.notifyOwnersOfAgentEvent(
      'cards_waiting',
      count === 1
        ? 'The PM Agent asked a question for you to answer.'
        : `The PM Agent asked ${count} questions for you to answer.`,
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
