import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from 'src/auth/auth.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';
import { BlogModule } from 'src/blog/blog.module';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { ProductManualModule } from 'src/product-manual/product-manual.module';
import { RedisModule } from 'src/redis/redis.module';
import { RoleplayLabModule } from 'src/roleplay-lab/roleplay-lab.module';
import { User } from 'src/user/entity/user.entity';
import { AllyMcpController } from './controller/ally-mcp.controller';
import { AllyMcpKey } from './entity/ally-mcp-key.entity';
import { AllyMcpAccessService } from './service/ally-mcp-access.service';
import { AllyMcpAdminToolsService } from './service/ally-mcp-admin-tools.service';
import { AllyMcpApiCatalogService } from './service/ally-mcp-api-catalog.service';
import { AllyMcpKeyService } from './service/ally-mcp-key.service';
import { AllyMcpLoopbackClient } from './service/ally-mcp-loopback.client';
import { AllyMcpServerService } from './service/ally-mcp-server.service';

/**
 * The one Ally MCP: one server and one key for every tool set ally-be serves to coding agents.
 * The tool sets come from their own modules, exactly as each module's own server serves them; the
 * admin tool set is its own: the whole Ally API, as the key's owner, through `ally-mcp-admin-tools`.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([AllyMcpKey, User]),
    AuthModule,
    AuthorizationModule,
    RedisModule,
    ContextLibraryModule,
    ProductManualModule,
    RoleplayLabModule,
    BlogModule,
  ],
  controllers: [AllyMcpController],
  providers: [
    AllyMcpAccessService,
    AllyMcpKeyService,
    AllyMcpServerService,
    AllyMcpApiCatalogService,
    AllyMcpLoopbackClient,
    AllyMcpAdminToolsService,
  ],
})
export class AllyMcpModule {}
