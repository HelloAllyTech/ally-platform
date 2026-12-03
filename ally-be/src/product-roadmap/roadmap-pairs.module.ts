import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RoadmapPairController } from './controller/roadmap-pair.controller';
import { RoadmapOpportunity } from './entity/roadmap-opportunity.entity';
import { RoadmapPairPick } from './entity/roadmap-pair-pick.entity';
import { RoadmapPreferenceScore } from './entity/roadmap-preference-score.entity';
import { RoadmapPairService } from './service/roadmap-pair.service';

/**
 * The daily pairs, on their own so the product-updates email can use them without importing the
 * whole Roadmap module. Depends on entities and the DataSource only, so it closes no cycle.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoadmapPairPick,
      RoadmapPreferenceScore,
      RoadmapOpportunity,
    ]),
  ],
  controllers: [RoadmapPairController],
  providers: [RoadmapPairService],
  exports: [RoadmapPairService],
})
export class RoadmapPairsModule {}
