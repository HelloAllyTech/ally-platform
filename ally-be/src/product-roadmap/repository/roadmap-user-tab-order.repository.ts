import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { RoadmapUserTabOrder } from '../entity/roadmap-user-tab-order.entity';

@Injectable()
export class RoadmapUserTabOrderRepository extends Repository<RoadmapUserTabOrder> {
  constructor(private readonly dataSource: DataSource) {
    super(RoadmapUserTabOrder, dataSource.createEntityManager());
  }
}
