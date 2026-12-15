import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { AppConfigService } from 'src/config/config.service';
import { AuditLoggerService } from 'src/audit/service/audit-logger.service';
import { AUDIT_EVENTS } from 'src/audit/constants/audit-event.constants';
import {
  PartnerSsoConfig,
  PartnerSsoPublicKey,
} from '../entity/partner-sso-config.entity';
import {
  PARTNER_SSO_ALGORITHMS,
  PARTNER_SSO_API_AUDIENCE,
  PARTNER_SSO_COMPLETE_PATH,
  PARTNER_SSO_LOGIN_AUDIENCE,
  PARTNER_SSO_LOGIN_TOKEN_MAX_AGE_SECONDS,
  PARTNER_SSO_MAX_PUBLIC_KEYS,
} from '../constants/partner-sso.constants';
import {
  PartnerSsoConfigView,
  UpdatePartnerSsoConfigDto,
} from '../dto/partner-sso-config.dto';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Partner SSO settings, per organisation. Only platform admins reach this
 * (the controller is `@PlatformAdminOnly`). The issuer is the org code,
 * assigned once when the settings are first saved.
 */
@Injectable()
export class PartnerSsoConfigService {
  private readonly auditLogger = AuditLoggerService.getInstance();
  private readonly repo: Repository<PartnerSsoConfig>;
  private readonly tenants: Repository<Tenant>;

  constructor(
    dataSource: DataSource,
    private readonly configService: AppConfigService,
  ) {
    this.repo = dataSource.getRepository(PartnerSsoConfig);
    this.tenants = dataSource.getRepository(Tenant);
  }

  findByIssuer(issuer: string): Promise<PartnerSsoConfig | null> {
    if (typeof issuer !== 'string' || !issuer || issuer.length > 120) {
      return Promise.resolve(null);
    }
    return this.repo.findOne({ where: { issuer } });
  }

  /** The org's login-start URL, for a signed-out visitor of that org. */
  async loginStartForOrgCode(
    orgCode: string,
  ): Promise<{ loginStartUrl: string } | null> {
    if (typeof orgCode !== 'string' || !orgCode.trim()) return null;
    const tenant = await this.tenants.findOne({
      where: { code: orgCode.trim() },
      select: ['id'],
    });
    if (!tenant) return null;
    const config = await this.repo.findOne({ where: { tenantId: tenant.id } });
    if (!config?.enabled || !config.loginStartUrl) return null;
    if (!config.publicKeys?.length) return null;
    return { loginStartUrl: config.loginStartUrl };
  }

  async get(tenantId: string): Promise<PartnerSsoConfigView> {
    const tenant = await this.findTenant(tenantId);
    const config = await this.repo.findOne({ where: { tenantId } });
    return this.toView(tenant, config);
  }

  async update(
    tenantId: string,
    dto: UpdatePartnerSsoConfigDto,
    actorId: number | undefined,
  ): Promise<PartnerSsoConfigView> {
    const tenant = await this.findTenant(tenantId);
    let config = await this.repo.findOne({ where: { tenantId } });
    if (!config) {
      const issuer = tenant.code;
      const clash = await this.repo.findOne({ where: { issuer } });
      if (clash) {
        throw new BadRequestException(
          `Issuer ${issuer} is already used by another organisation`,
        );
      }
      config = this.repo.create({
        tenantId,
        issuer,
        enabled: false,
        publicKeys: [],
        autoCreateUsers: true,
        createdBy: actorId ?? null,
      });
    }

    if (dto.publicKeys !== undefined) {
      config.publicKeys = this.buildKeys(dto.publicKeys, config.publicKeys);
    }
    if (dto.loginStartUrl !== undefined) {
      config.loginStartUrl = this.checkLoginStartUrl(dto.loginStartUrl);
    }
    if (dto.autoCreateUsers !== undefined) {
      config.autoCreateUsers = dto.autoCreateUsers;
    }
    if (dto.enabled !== undefined) config.enabled = dto.enabled;
    if (config.enabled && !config.publicKeys.length) {
      throw new BadRequestException(
        'Add at least one public key before turning partner sign-on on',
      );
    }
    config.updatedBy = actorId ?? null;

    const saved = await this.repo.save(config);
    this.auditLogger.log({
      eventType: AUDIT_EVENTS.PARTNER_SSO_CONFIG_UPDATED,
      tenantId,
      userId: actorId,
      details: {
        enabled: saved.enabled,
        keyFingerprints: saved.publicKeys.map((k) => k.fingerprint),
        loginStartUrl: saved.loginStartUrl ?? null,
        autoCreateUsers: saved.autoCreateUsers,
      },
    });
    return this.toView(tenant, saved);
  }

  private async findTenant(tenantId: string): Promise<Tenant> {
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Organisation not found');
    return tenant;
  }

  /**
   * The keys as sent, in order. A key already on file keeps its id and date,
   * so rotating (add new, later remove old) never renames the one kept.
   */
  private buildKeys(
    pems: string[],
    existing: PartnerSsoPublicKey[],
  ): PartnerSsoPublicKey[] {
    if (!Array.isArray(pems)) {
      throw new BadRequestException('publicKeys must be a list');
    }
    if (pems.length > PARTNER_SSO_MAX_PUBLIC_KEYS) {
      throw new BadRequestException(
        `At most ${PARTNER_SSO_MAX_PUBLIC_KEYS} public keys can be active`,
      );
    }
    const seen = new Set<string>();
    return pems.map((raw) => {
      const { pem, fingerprint } = this.parsePublicKey(raw);
      if (seen.has(fingerprint)) {
        throw new BadRequestException('The same key was added twice');
      }
      seen.add(fingerprint);
      const kept = existing.find((k) => k.fingerprint === fingerprint);
      return (
        kept ?? {
          id: `key-${fingerprint.slice(0, 8)}`,
          pem,
          fingerprint,
          addedAt: new Date().toISOString(),
        }
      );
    });
  }

  /** Accept only an RSA (≥ 2048 bit) or P-256 EC public key in SPKI PEM. */
  private parsePublicKey(raw: string): { pem: string; fingerprint: string } {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (/PRIVATE KEY/.test(text)) {
      throw new BadRequestException(
        'That is a private key. Send only the public key; the private key must never leave the partner',
      );
    }
    if (!text.startsWith('-----BEGIN PUBLIC KEY-----')) {
      throw new BadRequestException(
        'Public key must be PEM text starting with -----BEGIN PUBLIC KEY-----',
      );
    }
    let key: crypto.KeyObject;
    try {
      key = crypto.createPublicKey(text);
    } catch {
      throw new BadRequestException('Public key could not be read');
    }
    const details = key.asymmetricKeyDetails ?? {};
    if (key.asymmetricKeyType === 'rsa') {
      if ((details.modulusLength ?? 0) < 2048) {
        throw new BadRequestException('RSA keys must be at least 2048 bits');
      }
    } else if (key.asymmetricKeyType === 'ec') {
      if (details.namedCurve !== 'prime256v1') {
        throw new BadRequestException(
          'EC keys must use the P-256 curve (ES256)',
        );
      }
    } else {
      throw new BadRequestException(
        'Only RSA (RS256) or EC P-256 (ES256) keys',
      );
    }
    const der = key.export({ type: 'spki', format: 'der' });
    const fingerprint = crypto
      .createHash('sha256')
      .update(der)
      .digest('hex')
      .slice(0, 16);
    const pem = key.export({ type: 'spki', format: 'pem' }).toString().trim();
    return { pem, fingerprint };
  }

  private checkLoginStartUrl(value: string | null): string | null {
    if (value === null || value === '') return null;
    let url: URL;
    try {
      url = new URL(value.trim());
    } catch {
      throw new BadRequestException('Login-start URL is not a valid URL');
    }
    const localHttp = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
    if (url.protocol !== 'https:' && !localHttp) {
      throw new BadRequestException('Login-start URL must use https');
    }
    if (url.username || url.password) {
      throw new BadRequestException(
        'Login-start URL must not hold credentials',
      );
    }
    return url.toString();
  }

  private toView(
    tenant: Tenant,
    config: PartnerSsoConfig | null,
  ): PartnerSsoConfigView {
    const issuer = config?.issuer ?? tenant.code;
    const apiBase = this.apiBase();
    const appBase = (this.configService.app.baseUrl ?? '').replace(/\/+$/, '');
    return {
      tenantId: tenant.id,
      tenantCode: tenant.code,
      tenantName: tenant.name,
      configured: Boolean(config),
      enabled: config?.enabled ?? false,
      issuer,
      publicKeys: (config?.publicKeys ?? []).map((k) => ({
        id: k.id,
        fingerprint: k.fingerprint,
        addedAt: k.addedAt,
        pem: k.pem,
      })),
      loginStartUrl: config?.loginStartUrl ?? null,
      autoCreateUsers: config?.autoCreateUsers ?? true,
      updatedAt: config?.updatedAt?.toISOString() ?? null,
      integration: {
        loginUrl: `${apiBase}/v1/auth/partner-sso/${encodeURIComponent(issuer)}/login`,
        endSessionsUrl: `${apiBase}/v1/partner-sso/${encodeURIComponent(issuer)}/users/end-sessions`,
        deactivateUrl: `${apiBase}/v1/partner-sso/${encodeURIComponent(issuer)}/users/deactivate`,
        reactivateUrl: `${apiBase}/v1/partner-sso/${encodeURIComponent(issuer)}/users/reactivate`,
        loginAudience: PARTNER_SSO_LOGIN_AUDIENCE,
        apiAudience: PARTNER_SSO_API_AUDIENCE,
        algorithms: PARTNER_SSO_ALGORITHMS,
        loginTokenMaxAgeSeconds: PARTNER_SSO_LOGIN_TOKEN_MAX_AGE_SECONDS,
        courseLinkExample: `${appBase}/course/<course-id>?org=${encodeURIComponent(tenant.code)}`,
        mobileReturnPath: PARTNER_SSO_COMPLETE_PATH,
      },
    };
  }

  private apiBase(): string {
    const base = (this.configService.api.baseUrl ?? '').replace(/\/+$/, '');
    return base.endsWith('/api') ? base : `${base}/api`;
  }
}
