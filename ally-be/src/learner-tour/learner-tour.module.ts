import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LearnerTourView } from './entity/learner-tour-view.entity';
import { LearnerTourService } from './service/learner-tour.service';
import { LearnerTourController } from './controller/learner-tour.controller';

/** Learner tours (OPP-0508): remembers which tours each learner has seen. */
@Module({
  imports: [TypeOrmModule.forFeature([LearnerTourView])],
  controllers: [LearnerTourController],
  providers: [LearnerTourService],
})
export class LearnerTourModule {}
