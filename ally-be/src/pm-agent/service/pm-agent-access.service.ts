import { ForbiddenException, Injectable } from '@nestjs/common';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import { roleAtLeast } from 'src/product-planning/util/roadmap-role.util';

/**
 * Who may do what in the PM Agent, read from the Roadmap role (US-52), so removing someone's
 * Roadmap access removes it here too. The `pm_agent` toggle still decides who sees the agent
 * at all; on top of it:
 *
 *  - read (state, cards, history, runs, memory): any Roadmap role but None;
 *  - review (accept, reject, feedback, answer, skip, retry, dismiss…): Idea or above. An
 *    accept files an idea, which is what the Idea role may do;
 *  - configure (settings, mandate, budget, the kill switch, Run now, memory edits, lessons
 *    job): Owner only.
 *
 * Reviewing and configuring are separate rights: an Idea or Builder who may review cards
 * cannot raise the budget or switch the agent off.
 */
@Injectable()
export class PmAgentAccessService {
  constructor(private readonly roles: RoadmapRoleService) {}

  async assertRead(userId: number): Promise<void> {
    if ((await this.roles.roleOf(userId)) === 'none') {
      throw new ForbiddenException(
        'The PM Agent needs access to the Roadmap. Ask an Owner for the Idea role.',
      );
    }
  }

  async assertReview(userId: number): Promise<void> {
    if (!roleAtLeast(await this.roles.roleOf(userId), 'idea')) {
      throw new ForbiddenException(
        'Deciding on PM Agent cards needs the Idea role or above on the Roadmap.',
      );
    }
  }

  async assertConfigure(userId: number): Promise<void> {
    if ((await this.roles.roleOf(userId)) !== 'owner') {
      throw new ForbiddenException(
        'Only a Roadmap Owner can change the PM Agent’s settings, budget or runs.',
      );
    }
  }
}
