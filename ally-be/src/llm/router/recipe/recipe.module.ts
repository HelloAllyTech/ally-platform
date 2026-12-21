import { Module } from '@nestjs/common';
import { AssistantCopilotModule } from 'src/assistant-copilot/assistant-copilot.module';
import { BotDraftModule } from 'src/bot-draft/bot-draft.module';
import { ChatbotModule } from 'src/chatbot/chatbot.module';
import { RecipeAdminController } from './recipe-admin.controller';
import { PlatformSwitchesController } from './platform-switches.controller';
import { RecipeBuilderController } from './recipe-builder.controller';
import { RecipeKnowledgeModule } from './recipe-knowledge.module';
import { RecipeRehearsalService } from './recipe-rehearsal.service';
import { SafetyModelService } from './safety-model.service';

/**
 * MESH3-FX A: the recipe's routes and the services that drive other modules (the working copy, the
 * crisis suite, the chatbot engine, the copilot's compare judge).
 *
 * They used to sit in the global `ModelRouterModule`, which every one of those modules uses, so they
 * could not import them back and reached them with `moduleRef.get(…, { strict: false })` and
 * dynamic `import('src/…')`. `nest build` rewrites only static `src/` imports, so the dynamic ones
 * threw "Cannot find module" under `node dist/main` (every Save answered 500). Here they are a plain
 * leaf module that imports what it uses: nothing imports this module except `AppModule`, so there is
 * no cycle and no `forwardRef`.
 */
@Module({
  imports: [
    BotDraftModule,
    ChatbotModule,
    AssistantCopilotModule,
    RecipeKnowledgeModule,
  ],
  controllers: [
    RecipeBuilderController,
    RecipeAdminController,
    PlatformSwitchesController,
  ],
  providers: [RecipeRehearsalService, SafetyModelService],
})
export class RecipeModule {}
