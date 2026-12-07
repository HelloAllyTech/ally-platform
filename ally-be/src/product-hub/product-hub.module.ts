import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductHubSettingsController } from './controller/product-hub-settings.controller';
import { PRODUCT_HUB_ENTITIES } from './entity';
import { ProductHubAccessService } from './service/product-hub-access.service';
import { ProductHubSettingsService } from './service/product-hub-settings.service';

/**
 * The Product Hub (docs/product-hub/plan.md): the Roadmap's successor. Chunk 01 holds its
 * Settings model and API, behind the Dark PRODUCT_HUB toggle. FeatureToggleService comes from the
 * global authorization module. It reads and writes only its own `product_hub_*` tables.
 */
@Module({
  imports: [TypeOrmModule.forFeature(PRODUCT_HUB_ENTITIES)],
  controllers: [ProductHubSettingsController],
  providers: [ProductHubAccessService, ProductHubSettingsService],
  exports: [ProductHubSettingsService, ProductHubAccessService],
})
export class ProductHubModule {}
