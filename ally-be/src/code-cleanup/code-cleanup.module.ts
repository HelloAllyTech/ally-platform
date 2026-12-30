import { MiddlewareConsumer, Module, RequestMethod } from '@nestjs/common';
import { AuthorizationModule } from 'src/authorization/authorization.module';
import { AppConfigModule } from 'src/config/config.module';
import { ProductHubModule } from 'src/product-hub/product-hub.module';
import { PosthogQueryService } from 'src/ux-signals/service/posthog-query.service';
import { CodeCleanupController } from './controller/code-cleanup.controller';
import { EndpointUsageMiddleware } from './middleware/endpoint-usage.middleware';
import { CleanupEvidenceService } from './service/cleanup-evidence.service';
import { CleanupProposalsService } from './service/cleanup-proposals.service';
import { EndpointUsageService } from './service/endpoint-usage.service';

/** Usage evidence and yes/no questions for the code cleanup routine (docs/code-cleanup/README.md). */
@Module({
  imports: [AppConfigModule, AuthorizationModule, ProductHubModule],
  controllers: [CodeCleanupController],
  providers: [
    EndpointUsageService,
    CleanupEvidenceService,
    CleanupProposalsService,
    PosthogQueryService,
  ],
})
export class CodeCleanupModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(EndpointUsageMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
