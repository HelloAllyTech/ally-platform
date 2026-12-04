import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server } from 'socket.io';
import { WebSocketAuthMiddleware } from 'src/auth/middlewares/ws-auth.middleware';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { LoggerService } from 'src/logger/logger.service';
import { STRATEGY_SOCKET } from '../constants/strategy-agent.constants';
import { StrategyAccessService } from '../service/strategy-access.service';
import { StrategyEventsService } from '../service/strategy-events.service';

/**
 * Live push for the Strategy tab (namespace `/strategy-agent`). Payloads carry ids only; the
 * client refetches over REST. Anyone who may read the strategy may connect (the owner's feed
 * events reveal nothing but "refetch"). The UI also polls every 30 s.
 */
@WebSocketGateway({
  cors: { origin: '*' },
  namespace: STRATEGY_SOCKET.NAMESPACE,
})
@Injectable()
export class StrategyAgentGateway
  implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy
{
  private readonly logger = LoggerService.getInstance(
    StrategyAgentGateway.name,
  );

  constructor(
    private readonly webSocketAuthMiddleware: WebSocketAuthMiddleware,
    private readonly access: StrategyAccessService,
    private readonly events: StrategyEventsService,
  ) {}

  @WebSocketServer()
  server!: Server;

  afterInit(server: Server) {
    server.use(
      this.webSocketAuthMiddleware.webSocketMiddleware([
        PERMISSIONS.SYSTEM_ACCESS,
      ]),
    );
    this.events.setListener((event) => {
      if (event.type === 'feed.updated') {
        this.server?.emit(STRATEGY_SOCKET.FEED_UPDATED, { at: Date.now() });
      } else if (event.type === 'document.updated') {
        this.server?.emit(STRATEGY_SOCKET.DOCUMENT_UPDATED, {
          version: event.version,
        });
      } else {
        this.server?.emit(STRATEGY_SOCKET.STATE_UPDATED, { at: Date.now() });
      }
    });
  }

  onModuleDestroy() {
    this.events.setListener(null);
  }

  async handleConnection(client: any) {
    const user = client.data?.user;
    if (!user) {
      client.disconnect();
      return;
    }
    const allowed = await this.access.canRead(user.id).catch(() => false);
    if (!allowed) {
      this.logger.info(`Strategy socket refused for user ${user.id}`);
      client.disconnect();
      return;
    }
    client.emit('connected', { userId: user.id });
  }
}
