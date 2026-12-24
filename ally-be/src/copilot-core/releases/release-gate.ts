import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import { ChatbotEngineService } from 'src/chatbot/engine/chatbot-engine.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { copilotText } from '../texts/copilot-texts';
import { BehaviourDiffService } from './behaviour-diff.service';
import { ReleaseService } from './release.service';

/**
 * AF3-L: wires releases into Publish and into the engine at start-up.
 * - Publish on a live bot (both Apply endpoints and the Waiting screen's "apply all") needs a
 *   finished behaviour diff for exactly the changes waiting: 409 `diff_required` (none, or stale)
 *   or `diff_running`, and 422 `safety_regressed` when a safety check failed. There is no override.
 *   The bot's first release is taken before the first publish writes anything.
 * - After a publish writes, the next release is recorded.
 * - The engine runs a pinned conversation on its release.
 */
@Injectable()
export class ReleaseGate implements OnModuleInit {
  private readonly logger = new Logger(ReleaseGate.name);

  constructor(
    private readonly releases: ReleaseService,
    private readonly diffs: BehaviourDiffService,
    @Optional() private readonly workingCopy?: WorkingCopyService,
    @Optional() private readonly engine?: ChatbotEngineService,
  ) {}

  onModuleInit() {
    this.workingCopy?.registerReleaseGate({
      before: async (ctx) => {
        if (!ctx.live) return;
        const verdict = await this.diffs.verdict(ctx);
        if (!verdict.ok) {
          const bot = ctx.chatbot.name;
          if (verdict.why === 'safety')
            throw new UnprocessableEntityException({
              errorCode: 'safety_regressed',
              message: copilotText('BD-4', 'en', {
                probe: verdict.diff?.result?.safety.probe ?? '',
              }),
            });
          throw new ConflictException({
            errorCode:
              verdict.why === 'running' ? 'diff_running' : 'diff_required',
            message: copilotText(
              verdict.why === 'running' ? 'BD-13' : 'BD-14',
              'en',
              {
                bot,
              },
            ),
          });
        }
        await this.releases.ensureBaseline(ctx.chatbot.id);
      },
      after: async (ctx) => {
        if (!ctx.live) return;
        const verdict = await this.diffs.latest(ctx.chatbot.id);
        const userId = Number(ExecutionManager.getUserId() ?? 0) || null;
        // The publish has written: a failure here is logged, never turned into a failed publish.
        await this.releases
          .record(ctx.chatbot.id, {
            userId,
            diffId: verdict?.status === 'done' ? verdict.id : null,
          })
          .catch((error) =>
            this.logger.error(
              `release not recorded for ${ctx.chatbot.id}: ${String(error)}`,
            ),
          );
      },
    });
    if (this.engine) {
      this.engine.registerReleasePin((turn) => this.releases.pinSafe(turn));
    } else {
      this.logger.warn(
        'no engine: conversations will not stay on their release',
      );
    }
  }
}
