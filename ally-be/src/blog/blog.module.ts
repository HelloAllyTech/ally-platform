import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AwsModule } from 'src/aws/aws.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { RedisModule } from 'src/redis/redis.module';

import { BlogReviewController } from './controller/blog-review.controller';
import { BlogController } from './controller/blog.controller';
import {
  BlogReviewLink,
  BlogReviewSuggestion,
} from './entity/blog-review.entity';
import { Blog } from './entity/blog.entity';
import { BlogRepository } from './repository/blog.repository';
import { BlogAuthoringToolsService } from './service/blog-authoring-tools.service';
import { BlogReviewService } from './service/blog-review.service';
import { BlogService } from './service/blog.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Blog, BlogReviewLink, BlogReviewSuggestion]),
    AwsModule,
    RedisModule,
    PromptModule,
  ],
  controllers: [BlogController, BlogReviewController],
  providers: [
    BlogRepository,
    BlogService,
    BlogAuthoringToolsService,
    BlogReviewService,
  ],
  exports: [BlogAuthoringToolsService, BlogService],
})
export class BlogModule {}
