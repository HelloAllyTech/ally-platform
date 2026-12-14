import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PartnerSsoConfig } from './entity/partner-sso-config.entity';
import { PartnerSsoConfigService } from './service/partner-sso-config.service';
import { PartnerSsoTokenService } from './service/partner-sso-token.service';
import { PartnerSsoLoginService } from './service/partner-sso-login.service';
import { PartnerSsoAdminController } from './controller/partner-sso-admin.controller';
import { PartnerSsoAuthController } from './controller/partner-sso-auth.controller';
import { PartnerSsoPartnerApiController } from './controller/partner-sso-partner-api.controller';

/**
 * Partner single sign-on: any organisation whose partner runs its own login
 * can sign its users into Ally with a signed JWT. Switched on per organisation
 * by a platform admin. See docs/partner-sso.md.
 */
@Module({
  imports: [TypeOrmModule.forFeature([PartnerSsoConfig])],
  providers: [
    PartnerSsoConfigService,
    PartnerSsoTokenService,
    PartnerSsoLoginService,
  ],
  controllers: [
    PartnerSsoAdminController,
    PartnerSsoAuthController,
    PartnerSsoPartnerApiController,
  ],
})
export class PartnerSsoModule {}
