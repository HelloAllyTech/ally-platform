import { Module } from '@nestjs/common';
import { DebriefSessionInputService } from './service/debrief-session-input.service';

/**
 * The debrief module's entry point for outside sources (a Roleplay Lab call):
 * `DebriefSessionInputService.submit`. Kept apart from DebriefModule so a
 * source imports only this, never the engine.
 */
@Module({
  providers: [DebriefSessionInputService],
  exports: [DebriefSessionInputService],
})
export class DebriefIntakeModule {}
