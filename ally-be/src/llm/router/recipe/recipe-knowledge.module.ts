import { Module } from '@nestjs/common';
import { KnowledgeBaseModule } from 'src/knowledge-base/knowledge-base.module';
import { KnowledgeRereadService } from './knowledge-reread.service';

/**
 * MESH3-FX A: the re-read, in a module that imports the knowledge module it drives, so
 * `KbIngestService` is injected instead of looked up through a dynamic `import('src/…')`.
 * Imported by `ChatbotModule` (the agent runner reads the bot's embedding model) and by
 * `RecipeModule` (the builder's routes). Nothing it imports reaches back to the chatbot module.
 */
@Module({
  imports: [KnowledgeBaseModule],
  providers: [KnowledgeRereadService],
  exports: [KnowledgeRereadService],
})
export class RecipeKnowledgeModule {}
