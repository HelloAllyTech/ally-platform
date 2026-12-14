import { Global, Module } from '@nestjs/common';
import { AuthService } from './service/auth.service';
import { AuthController } from './controller/auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { JwtStrategy } from './strategies/jwt.strategy';
import { JwtRefreshStrategy } from './strategies/jwt-refresh.strategy';
import { PermissionsGuard } from './guards/permissions.guard';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { RefreshToken } from './entity/refresh-token.entity';
import { User } from '../user/entity/user.entity';
import { WebSocketAuthMiddleware } from './middlewares/ws-auth.middleware';
import { LastActiveService } from './service/last-active.service';
import { SessionRevocationService } from './service/session-revocation.service';
import { AccountRequestController } from './controller/account-request.controller';
import { AccountRequestService } from './service/account-request.service';
import { AwsModule } from '../aws/aws.module';

@Global()
@Module({
  imports: [
    JwtModule.register({}), // Empty config since we're using different configs for access and refresh tokens
    TypeOrmModule.forFeature([User, RefreshToken]),
    ConfigModule,
    AwsModule,
  ],
  providers: [
    AuthService,
    JwtStrategy,
    JwtRefreshStrategy,
    PermissionsGuard,
    WebSocketAuthMiddleware,
    LastActiveService,
    AccountRequestService,
    SessionRevocationService,
  ],
  controllers: [AuthController, AccountRequestController],
  exports: [
    AuthService,
    PermissionsGuard,
    WebSocketAuthMiddleware,
    SessionRevocationService,
  ],
})
export class AuthModule {}
