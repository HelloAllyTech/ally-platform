import { LoggerService } from 'src/logger/logger.service';
import { SessionRevocationService } from '../session-revocation.service';

describe('SessionRevocationService', () => {
  let store: Map<string, string>;
  let get: jest.Mock;
  let deleteTokens: jest.Mock;
  let service: SessionRevocationService;

  beforeAll(() => {
    jest.spyOn(LoggerService, 'getInstance').mockReturnValue({
      error: jest.fn(),
      warn: jest.fn(),
      info: jest.fn(),
    } as any);
  });

  beforeEach(() => {
    store = new Map();
    get = jest.fn(async (k: string) => store.get(k) ?? null);
    deleteTokens = jest.fn();
    service = new SessionRevocationService(
      {
        set: jest.fn(async (k: string, v: string) => void store.set(k, v)),
        get,
      } as any,
      { jwt: { refreshToken: { ttlDays: 7 } } } as any,
      { getRepository: () => ({ delete: deleteTokens }) } as any,
    );
  });

  it('treats tokens as live when nothing was revoked', async () => {
    await expect(service.isRevoked(5, 1_000)).resolves.toBe(false);
  });

  it('revokes tokens issued before the revocation and deletes refresh tokens', async () => {
    const before = Math.floor(Date.now() / 1000) - 10;
    await service.revokeAll(5);
    expect(deleteTokens).toHaveBeenCalledWith({ userId: 5 });
    await expect(service.isRevoked(5, before)).resolves.toBe(true);
    await expect(service.isRevoked(6, before)).resolves.toBe(false);
  });

  it('lets tokens issued after the revocation through', async () => {
    await service.revokeAll(5);
    const later = Math.floor(Date.now() / 1000) + 2;
    await expect(service.isRevoked(5, later)).resolves.toBe(false);
  });

  it('returns only after the revocation second, so a sign-in right after it is live', async () => {
    await service.revokeAll(5);
    const issuedNow = Math.floor(Date.now() / 1000);
    await expect(service.isRevoked(5, issuedNow)).resolves.toBe(false);
  });

  it('fails open when Redis cannot be read', async () => {
    get.mockRejectedValueOnce(new Error('down'));
    await expect(service.isRevoked(5, 1)).resolves.toBe(false);
  });
});
