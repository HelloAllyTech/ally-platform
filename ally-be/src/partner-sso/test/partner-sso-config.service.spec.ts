import * as crypto from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { AuditLoggerService } from 'src/audit/service/audit-logger.service';
import { PartnerSsoConfigService } from '../service/partner-sso-config.service';
import { sanitizeReturnTo } from '../constants/partner-sso.constants';

const pub = (k: crypto.KeyObject) =>
  k.export({ type: 'spki', format: 'pem' }).toString();
const rsa2048 = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const rsa1024 = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
const ec256 = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const ec384 = crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' });

describe('PartnerSsoConfigService', () => {
  let saved: any;
  let service: PartnerSsoConfigService;
  const tenant = { id: 't-1', code: 'acme', name: 'Acme' };

  beforeAll(() => {
    jest
      .spyOn(AuditLoggerService, 'getInstance')
      .mockReturnValue({ log: jest.fn() } as any);
  });

  beforeEach(() => {
    saved = null;
    const configRepo = {
      findOne: jest.fn(async () => saved),
      create: jest.fn((v) => ({ ...v })),
      save: jest.fn(async (v) => {
        saved = { ...v, updatedAt: new Date() };
        return saved;
      }),
    };
    const tenantRepo = { findOne: jest.fn(async () => tenant) };
    const dataSource = {
      getRepository: (e: { name: string }) =>
        e.name === 'Tenant' ? tenantRepo : configRepo,
    };
    service = new PartnerSsoConfigService(
      dataSource as any,
      {
        app: { baseUrl: 'https://app.example' },
        api: { baseUrl: 'https://api.example/' },
      } as any,
    );
  });

  const bad = (p: Promise<unknown>) =>
    expect(p).rejects.toThrow(BadRequestException);

  it('uses the org code as the issuer and lists the integration URLs', async () => {
    const view = await service.update(
      't-1',
      { publicKeys: [pub(rsa2048.publicKey)] },
      1,
    );
    expect(view.issuer).toBe('acme');
    expect(view.enabled).toBe(false);
    expect(view.integration.loginUrl).toBe(
      'https://api.example/api/v1/auth/partner-sso/acme/login',
    );
    expect(view.integration.courseLinkExample).toBe(
      'https://app.example/course/<course-id>?org=acme',
    );
  });

  it('accepts RSA 2048 and EC P-256 public keys', async () => {
    const view = await service.update(
      't-1',
      { publicKeys: [pub(rsa2048.publicKey), pub(ec256.publicKey)] },
      1,
    );
    expect(view.publicKeys).toHaveLength(2);
  });

  it('refuses a private key, weak RSA, other curves, three keys and duplicates', async () => {
    const privatePem = rsa2048.privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString();
    await bad(service.update('t-1', { publicKeys: [privatePem] }, 1));
    await bad(
      service.update('t-1', { publicKeys: [pub(rsa1024.publicKey)] }, 1),
    );
    await bad(service.update('t-1', { publicKeys: [pub(ec384.publicKey)] }, 1));
    await bad(service.update('t-1', { publicKeys: ['not a key'] }, 1));
    await bad(
      service.update(
        't-1',
        { publicKeys: [pub(rsa2048.publicKey), pub(rsa2048.publicKey)] },
        1,
      ),
    );
    await bad(
      service.update(
        't-1',
        {
          publicKeys: [
            pub(rsa2048.publicKey),
            pub(ec256.publicKey),
            pub(rsa1024.publicKey),
          ],
        },
        1,
      ),
    );
  });

  it('keeps a key id stable across a rotation', async () => {
    const first = await service.update(
      't-1',
      { publicKeys: [pub(rsa2048.publicKey)] },
      1,
    );
    const both = await service.update(
      't-1',
      { publicKeys: [pub(ec256.publicKey), pub(rsa2048.publicKey)] },
      1,
    );
    expect(both.publicKeys[1].id).toBe(first.publicKeys[0].id);
  });

  it('will not switch on without a key', async () => {
    await bad(service.update('t-1', { enabled: true }, 1));
  });

  it('requires https for the login-start URL (http only for localhost)', async () => {
    await bad(
      service.update('t-1', { loginStartUrl: 'http://partner.example/sso' }, 1),
    );
    await bad(
      service.update('t-1', { loginStartUrl: 'javascript:alert(1)' }, 1),
    );
    const local = await service.update(
      't-1',
      { loginStartUrl: 'http://localhost:4455/start' },
      1,
    );
    expect(local.loginStartUrl).toBe('http://localhost:4455/start');
  });

  it('gives the login-start URL only for an org that is switched on', async () => {
    await service.update(
      't-1',
      {
        publicKeys: [pub(rsa2048.publicKey)],
        loginStartUrl: 'https://partner.example/sso',
      },
      1,
    );
    await expect(service.loginStartForOrgCode('acme')).resolves.toBeNull();
    await service.update('t-1', { enabled: true }, 1);
    await expect(service.loginStartForOrgCode('acme')).resolves.toEqual({
      loginStartUrl: 'https://partner.example/sso',
    });
  });
});

describe('sanitizeReturnTo', () => {
  it.each([
    ['/course/abc', '/course/abc'],
    ['/track/1/item/2?x=1', '/track/1/item/2?x=1'],
    ['//evil.example', undefined],
    ['/\\evil.example', undefined],
    ['https://evil.example', undefined],
    ['javascript:alert(1)', undefined],
    ['/ok\nbad', undefined],
    [42, undefined],
  ])('%p -> %p', (input, expected) => {
    expect(sanitizeReturnTo(input)).toBe(expected);
  });
});
