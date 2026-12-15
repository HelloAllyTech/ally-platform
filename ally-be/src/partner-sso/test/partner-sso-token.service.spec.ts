import * as crypto from 'crypto';
import { SignJWT } from 'jose';
import { LoggerService } from 'src/logger/logger.service';
import { PartnerSsoTokenService } from '../service/partner-sso-token.service';
import { PartnerSsoConfig } from '../entity/partner-sso-config.entity';
import {
  PartnerSsoError,
  PartnerSsoRefusal,
} from '../constants/partner-sso.constants';

const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherRsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

const pem = (k: crypto.KeyObject) =>
  k.export({ type: 'spki', format: 'pem' }).toString();

const config = (over: Partial<PartnerSsoConfig> = {}): PartnerSsoConfig =>
  ({
    id: 'cfg-1',
    tenantId: 'tenant-1',
    enabled: true,
    issuer: 'acme',
    publicKeys: [
      {
        id: 'key-rsa',
        pem: pem(rsa.publicKey),
        fingerprint: 'f1',
        addedAt: '',
      },
    ],
    loginStartUrl: 'https://partner.example/sso/ally',
    autoCreateUsers: true,
    ...over,
  }) as PartnerSsoConfig;

const now = () => Math.floor(Date.now() / 1000);

const sign = async (
  claims: Record<string, unknown>,
  opts: {
    key?: crypto.KeyObject;
    alg?: string;
    iat?: number;
    exp?: number;
    iss?: string;
    aud?: string;
    jti?: string | null;
    kid?: string;
  } = {},
) => {
  const iat = opts.iat ?? now();
  const jwt = new SignJWT(claims)
    .setProtectedHeader({
      alg: opts.alg ?? 'RS256',
      ...(opts.kid ? { kid: opts.kid } : {}),
    })
    .setIssuer(opts.iss ?? 'acme')
    .setAudience(opts.aud ?? 'ally')
    .setIssuedAt(iat)
    .setExpirationTime(opts.exp ?? iat + 60);
  if (opts.jti !== null) jwt.setJti(opts.jti ?? crypto.randomUUID());
  return jwt.sign(opts.key ?? rsa.privateKey);
};

const loginClaims = { sub: 'u-42', email: 'Learner@Example.com', name: 'Lee' };

describe('PartnerSsoTokenService', () => {
  let service: PartnerSsoTokenService;
  let store: Map<string, string>;

  beforeAll(() => {
    jest.spyOn(LoggerService, 'getInstance').mockReturnValue({
      warn: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
    } as any);
  });

  beforeEach(() => {
    store = new Map();
    const cache = {
      setIfAbsent: jest.fn(async (key: string, value: string) => {
        if (store.has(key)) return false;
        store.set(key, value);
        return true;
      }),
    };
    service = new PartnerSsoTokenService(cache as any);
  });

  const refusal = async (p: Promise<unknown>): Promise<PartnerSsoError> => {
    try {
      await p;
    } catch (error) {
      expect(error).toBeInstanceOf(PartnerSsoRefusal);
      return (error as PartnerSsoRefusal).code;
    }
    throw new Error('expected a refusal');
  };

  it('accepts a valid RS256 login token and returns its claims', async () => {
    const token = await sign({ ...loginClaims, return_to: '/course/abc' });
    await expect(service.verifyLoginToken(config(), token)).resolves.toEqual({
      sub: 'u-42',
      email: 'Learner@Example.com',
      name: 'Lee',
      returnTo: '/course/abc',
    });
  });

  it('accepts ES256 with an EC P-256 key', async () => {
    const cfg = config({
      publicKeys: [
        {
          id: 'key-ec',
          pem: pem(ec.publicKey),
          fingerprint: 'f2',
          addedAt: '',
        },
      ],
    });
    const token = await sign(loginClaims, { key: ec.privateKey, alg: 'ES256' });
    await expect(service.verifyLoginToken(cfg, token)).resolves.toMatchObject({
      sub: 'u-42',
    });
  });

  it('accepts either of two keys during rotation', async () => {
    const cfg = config({
      publicKeys: [
        {
          id: 'key-old',
          pem: pem(otherRsa.publicKey),
          fingerprint: 'f0',
          addedAt: '',
        },
        {
          id: 'key-rsa',
          pem: pem(rsa.publicKey),
          fingerprint: 'f1',
          addedAt: '',
        },
      ],
    });
    const token = await sign(loginClaims);
    await expect(service.verifyLoginToken(cfg, token)).resolves.toMatchObject({
      sub: 'u-42',
    });
  });

  it('refuses a token signed by a key the org has not registered', async () => {
    const token = await sign(loginClaims, { key: otherRsa.privateKey });
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });

  it('refuses a shared-secret (HS256) token', async () => {
    const token = await new SignJWT(loginClaims)
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('acme')
      .setAudience('ally')
      .setIssuedAt()
      .setExpirationTime('60s')
      .setJti('j')
      .sign(new TextEncoder().encode('a-shared-secret-of-enough-length!!'));
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });

  it('refuses another issuer, even with a valid signature', async () => {
    const token = await sign(loginClaims, { iss: 'someone-else' });
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });

  it('refuses an API token presented as a login token (audience)', async () => {
    const token = await sign(loginClaims, { aud: 'ally-api' });
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });

  it('refuses an expired token', async () => {
    const iat = now() - 600;
    const token = await sign(loginClaims, { iat, exp: iat + 60 });
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.EXPIRED_TOKEN,
    );
  });

  it('refuses a login token that lives longer than 60 seconds', async () => {
    const iat = now();
    const token = await sign(loginClaims, { iat, exp: iat + 3600 });
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });

  it('refuses a token without a jti', async () => {
    const token = await sign(loginClaims, { jti: null });
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });

  it('accepts a token once and refuses the replay', async () => {
    const token = await sign(loginClaims, { jti: 'once' });
    await service.verifyLoginToken(config(), token);
    expect(await refusal(service.verifyLoginToken(config(), token))).toBe(
      PartnerSsoError.REPLAYED_TOKEN,
    );
  });

  it('refuses everything while the org is switched off', async () => {
    const token = await sign(loginClaims);
    expect(
      await refusal(
        service.verifyLoginToken(config({ enabled: false }), token),
      ),
    ).toBe(PartnerSsoError.NOT_ENABLED);
  });

  it('refuses a token with no email or no sub', async () => {
    expect(
      await refusal(
        service.verifyLoginToken(config(), await sign({ sub: 'x' })),
      ),
    ).toBe(PartnerSsoError.INVALID_TOKEN);
    expect(
      await refusal(
        service.verifyLoginToken(config(), await sign({ email: 'a@b.co' })),
      ),
    ).toBe(PartnerSsoError.INVALID_TOKEN);
  });

  it('drops a return_to that points at another site', async () => {
    const token = await sign({
      ...loginClaims,
      return_to: 'https://evil.example/x',
    });
    const claims = await service.verifyLoginToken(config(), token);
    expect(claims.returnTo).toBeUndefined();
  });

  it('verifies API tokens against the ally-api audience, up to 5 minutes', async () => {
    const iat = now();
    const ok = await sign(
      { sub: 'u-42' },
      { aud: 'ally-api', iat, exp: iat + 300 },
    );
    await expect(service.verifyApiToken(config(), ok)).resolves.toMatchObject({
      sub: 'u-42',
    });

    const loginToken = await sign({ sub: 'u-42' });
    expect(await refusal(service.verifyApiToken(config(), loginToken))).toBe(
      PartnerSsoError.INVALID_TOKEN,
    );
  });
});
