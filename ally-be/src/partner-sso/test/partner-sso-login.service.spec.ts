import { LoggerService } from 'src/logger/logger.service';
import { AuditLoggerService } from 'src/audit/service/audit-logger.service';
import { UserStatus } from 'src/user/constants/user-status.constants';
import { PartnerSsoLoginService } from '../service/partner-sso-login.service';
import { PartnerSsoConfig } from '../entity/partner-sso-config.entity';
import {
  PartnerSsoError,
  PartnerSsoRefusal,
} from '../constants/partner-sso.constants';

type Row = {
  id: number;
  email: string;
  username: string;
  name: string;
  status: UserStatus;
  tenantId: string;
  externalId?: string | null;
};

const config = (over: Partial<PartnerSsoConfig> = {}) =>
  ({
    tenantId: 'org-partner',
    issuer: 'acme',
    enabled: true,
    autoCreateUsers: true,
    publicKeys: [],
    ...over,
  }) as PartnerSsoConfig;

const claims = { sub: 'p-1', email: 'lee@example.com', name: 'Lee' };

describe('PartnerSsoLoginService', () => {
  let users: Row[];
  let roles: Record<number, string[]>;
  let cache: Map<string, string>;
  let service: PartnerSsoLoginService;
  let revokeAll: jest.Mock;

  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => {
      if (v && typeof v === 'object' && '_type' in (v as object)) {
        // TypeORM Not(x)
        return (row as any)[k] !== (v as any)._value;
      }
      return (row as any)[k] === v;
    });

  beforeAll(() => {
    jest.spyOn(LoggerService, 'getInstance').mockReturnValue({
      warn: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
    } as any);
    jest
      .spyOn(AuditLoggerService, 'getInstance')
      .mockReturnValue({ log: jest.fn() } as any);
  });

  beforeEach(() => {
    users = [];
    roles = {};
    cache = new Map();
    revokeAll = jest.fn();

    const userRepo = {
      findOne: jest.fn(
        async ({ where }) => users.find((u) => matches(u, where)) ?? null,
      ),
      exists: jest.fn(async ({ where }) =>
        users.some((u) => matches(u, where)),
      ),
      update: jest.fn(async (where, patch) => {
        users
          .filter((u) => matches(u, where))
          .forEach((u) => Object.assign(u, patch));
      }),
    };
    const tenantRepo = {
      findOne: jest.fn(async () => ({
        id: 'org-partner',
        code: 'partner-org',
      })),
    };
    const groupRepo = {
      findOne: jest.fn(async () => ({ id: 7, name: 'LEARNER' })),
    };
    const dataSource = {
      getRepository: jest.fn((entity: { name: string }) =>
        entity.name === 'Group'
          ? groupRepo
          : entity.name === 'Tenant'
            ? tenantRepo
            : userRepo,
      ),
      transaction: jest.fn(async (fn) =>
        fn({
          getRepository: (entity: { name: string }) =>
            entity.name === 'User'
              ? {
                  create: (v: Row) => v,
                  save: async (v: Row) => {
                    const row = { ...v, id: 100 + users.length };
                    users.push(row);
                    return row;
                  },
                }
              : {
                  save: async ({ userId }: { userId: number }) => {
                    roles[userId] = ['LEARNER'];
                  },
                },
        }),
      ),
    };
    const groupService = {
      getUserGroupNames: jest.fn(async (id: number) => roles[id] ?? []),
    };
    const authService = {
      generateTokens: jest.fn(async () => ({
        accessToken: 'a',
        refreshToken: 'r',
      })),
    };
    const redis = {
      set: jest.fn(async (k: string, v: string) => void cache.set(k, v)),
      take: jest.fn(async (k: string) => {
        const v = cache.get(k) ?? null;
        cache.delete(k);
        return v;
      }),
    };
    service = new PartnerSsoLoginService(
      dataSource as any,
      groupService as any,
      authService as any,
      { revokeAll } as any,
      redis as any,
    );
  });

  const refusal = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      expect(e).toBeInstanceOf(PartnerSsoRefusal);
      return (e as PartnerSsoRefusal).code;
    }
    throw new Error('expected a refusal');
  };

  const learner = (over: Partial<Row>): Row => {
    const row: Row = {
      id: users.length + 1,
      email: 'x@example.com',
      username: 'x@example.com',
      name: 'X',
      status: UserStatus.ACTIVE,
      tenantId: 'org-partner',
      externalId: null,
      ...over,
    };
    users.push(row);
    roles[row.id] = ['LEARNER'];
    return row;
  };

  it('creates a learner in the partner org on first login, then exchanges the code once', async () => {
    const { code, userId } = await service.login(config(), claims);
    const created = users.find((u) => u.id === userId)!;
    expect(created).toMatchObject({
      email: 'lee@example.com',
      tenantId: 'org-partner',
      externalId: 'p-1',
      name: 'Lee',
    });
    expect(roles[userId]).toEqual(['LEARNER']);

    await expect(service.exchange(code)).resolves.toMatchObject({
      accessToken: 'a',
      refreshToken: 'r',
      orgCode: 'partner-org',
    });
    expect(await refusal(service.exchange(code))).toBe(
      PartnerSsoError.EXPIRED_TOKEN,
    );
  });

  it('matches on sub on later logins, even after the email changed', async () => {
    const row = learner({ email: 'old@example.com', externalId: 'p-1' });
    const { userId } = await service.login(config(), claims);
    expect(userId).toBe(row.id);
    expect(row.email).toBe('lee@example.com');
  });

  it('links an existing same-email account in the partner org', async () => {
    const row = learner({ email: 'lee@example.com' });
    const { userId } = await service.login(config(), claims);
    expect(userId).toBe(row.id);
    expect(row.externalId).toBe('p-1');
  });

  it('gives an email with an account in another organisation its own account here, and leaves the other one alone', async () => {
    const other = learner({ email: 'lee@example.com', tenantId: 'org-other' });
    const { userId } = await service.login(config(), claims);
    expect(userId).not.toBe(other.id);
    expect(users.find((u) => u.id === userId)).toMatchObject({
      email: 'lee@example.com',
      tenantId: 'org-partner',
      externalId: 'p-1',
    });
    expect(other.tenantId).toBe('org-other');
    expect(other.externalId).toBeNull();
  });

  it('keeps an old username in the organisation and tells the new account apart', async () => {
    learner({ email: 'changed@example.com', username: 'lee@example.com' });
    const { userId } = await service.login(config(), claims);
    expect(users.find((u) => u.id === userId)?.username).toBe(
      'lee@example.com#p-1',
    );
  });

  it('refuses a same-email account already linked to a different partner id', async () => {
    learner({ email: 'lee@example.com', externalId: 'p-999' });
    expect(await refusal(service.login(config(), claims))).toBe(
      PartnerSsoError.EXTERNAL_ID_CONFLICT,
    );
  });

  it('never signs in an admin, even in the partner org', async () => {
    const row = learner({ email: 'lee@example.com', externalId: 'p-1' });
    roles[row.id] = ['LEARNER', 'ADMIN'];
    expect(await refusal(service.login(config(), claims))).toBe(
      PartnerSsoError.ROLE_NOT_ALLOWED,
    );
  });

  it('does not link an admin it refuses, so a later try is refused for the same reason', async () => {
    const row = learner({ email: 'lee@example.com' });
    roles[row.id] = ['ADMIN'];
    expect(await refusal(service.login(config(), claims))).toBe(
      PartnerSsoError.ROLE_NOT_ALLOWED,
    );
    expect(row.externalId).toBeNull();
    expect(
      await refusal(service.login(config(), { ...claims, sub: 'p-2' })),
    ).toBe(PartnerSsoError.ROLE_NOT_ALLOWED);
  });

  it('does not link a suspended same-email account', async () => {
    const row = learner({
      email: 'lee@example.com',
      status: UserStatus.SUSPENDED,
    });
    expect(await refusal(service.login(config(), claims))).toBe(
      PartnerSsoError.USER_SUSPENDED,
    );
    expect(row.externalId).toBeNull();
  });

  it('refuses a suspended account', async () => {
    learner({ externalId: 'p-1', status: UserStatus.SUSPENDED });
    expect(await refusal(service.login(config(), claims))).toBe(
      PartnerSsoError.USER_SUSPENDED,
    );
  });

  it('refuses an unknown user when the org does not create accounts', async () => {
    expect(
      await refusal(service.login(config({ autoCreateUsers: false }), claims)),
    ).toBe(PartnerSsoError.NO_ACCOUNT);
    expect(users).toHaveLength(0);
  });

  it('does not take an email another account in the organisation already uses', async () => {
    const row = learner({ email: 'old@example.com', externalId: 'p-1' });
    learner({ email: 'lee@example.com' });
    await service.login(config(), claims);
    expect(row.email).toBe('old@example.com');
  });

  it("takes an email that only another organisation's account uses", async () => {
    const row = learner({ email: 'old@example.com', externalId: 'p-1' });
    learner({ email: 'lee@example.com', tenantId: 'org-other' });
    await service.login(config(), claims);
    expect(row.email).toBe('lee@example.com');
  });

  it('refuses the exchange when the account was suspended after login', async () => {
    const row = learner({ externalId: 'p-1' });
    const { code } = await service.login(config(), claims);
    row.status = UserStatus.SUSPENDED;
    expect(await refusal(service.exchange(code))).toBe(
      PartnerSsoError.USER_SUSPENDED,
    );
  });

  it('deactivate suspends the user and ends their sessions', async () => {
    const row = learner({ externalId: 'p-1' });
    await service.deactivate(config(), row as any);
    expect(row.status).toBe(UserStatus.SUSPENDED);
    expect(revokeAll).toHaveBeenCalledWith(row.id);
  });

  it('finds users by sub only inside the partner org', async () => {
    learner({ externalId: 'p-1', tenantId: 'org-other' });
    await expect(service.findBySub(config(), 'p-1')).resolves.toBeNull();
  });
});
