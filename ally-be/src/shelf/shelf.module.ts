import { Module } from '@nestjs/common';
import { BotDraftModule } from 'src/bot-draft/bot-draft.module';
import { ChatbotModule } from 'src/chatbot/chatbot.module';
import { ShelfAdminController } from './shelf-admin.controller';
import { ShelfAddService } from './shelf-add.service';
import { ShelfController } from './shelf.controller';
import { ShelfInstallService } from './shelf-install.service';
import { ShelfService } from './shelf.service';

/**
 * MESH5: the shelf's routes and services. A leaf module, like `RecipeModule`: it imports the working
 * copy and the chatbot's lists and rules, and nothing imports it back (the working copy reaches the
 * installer through `registerPendingPartsWriter`). Every route is 404 while MESH_SHELF_ENABLED is off.
 */
@Module({
  imports: [BotDraftModule, ChatbotModule],
  controllers: [ShelfController, ShelfAdminController],
  providers: [ShelfService, ShelfInstallService, ShelfAddService],
  exports: [ShelfService, ShelfAddService],
})
export class ShelfModule {}
