import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RoadmapPairController } from './controller/roadmap-pair.controller';
import { RoadmapOpportunity } from 'src/product-opportunities/entity/roadmap-opportunity.entity';
import { RoadmapPairPick } from './entity/roadmap-pair-pick.entity';
import { RoadmapPreferenceScore } from './entity/roadmap-preference-score.entity';
import { RoadmapPairService } from './service/roadmap-pair.service';

/**
 * The daily pairs, on their own. Depends on entities and the DataSource only.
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
})
export class RoadmapPairsModule {}
