import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthorizationModule } from 'src/authorization/authorization.module';
import { BlogModule } from 'src/blog/blog.module';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { ProductManualModule } from 'src/product-manual/product-manual.module';
import { RedisModule } from 'src/redis/redis.module';
import { RoleplayLabModule } from 'src/roleplay-lab/roleplay-lab.module';
import { AllyMcpController } from './controller/ally-mcp.controller';
import { AllyMcpKey } from './entity/ally-mcp-key.entity';
import { AllyMcpAccessService } from './service/ally-mcp-access.service';
import { AllyMcpKeyService } from './service/ally-mcp-key.service';
import { AllyMcpServerService } from './service/ally-mcp-server.service';

/**
 * The one Ally MCP: one server and one key for every tool set ally-be serves to coding agents.
 * It owns no tools: each comes from its own module, exactly as that module's own server serves it.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([AllyMcpKey]),
    AuthorizationModule,
    RedisModule,
    ContextLibraryModule,
    ProductManualModule,
    RoleplayLabModule,
    BlogModule,
  ],
  controllers: [AllyMcpController],
  providers: [AllyMcpAccessService, AllyMcpKeyService, AllyMcpServerService],
})
export class AllyMcpModule {}
