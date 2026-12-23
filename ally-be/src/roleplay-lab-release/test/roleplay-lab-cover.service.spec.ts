import { RoleplayLabCoverService } from '../service/roleplay-lab-cover.service';

const build = (bucket: string | null = 'media-public') => {
  const lab = {
    portrait: jest.fn().mockResolvedValue({
      bytes: Buffer.from('img'),
      contentType: 'image/webp',
    }),
  };
  const s3 = {
    uploadStream: jest.fn().mockResolvedValue({}),
    sanitizeFileName: jest.fn((name: string) => name),
    publicObjectUrl: jest.fn(
      (b: string, key: string) => `https://${b}.example/${key}`,
    ),
  };
  const config = {
    s3: { learnMediaPublicBucket: bucket },
    aws: { region: 'region-1' },
  };
  const scenarios = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
  const service = new RoleplayLabCoverService(
    lab as never,
    s3 as never,
    config as never,
    scenarios as never,
  );
  return { service, lab, s3, scenarios };
};

describe('RoleplayLabCoverService', () => {
  it("uploads the Lab's portrait and makes it the scenario's cover", async () => {
    const { service, lab, s3, scenarios } = build();
    const url = await service.sync(42, 'siddharth-gaming', '0.1.0');
    expect(lab.portrait).toHaveBeenCalledWith('siddharth-gaming');
    const upload = s3.uploadStream.mock.calls[0][0];
    expect(upload).toMatchObject({
      Bucket: 'media-public',
      ContentType: 'image/webp',
    });
    expect(upload.Key).toMatch(
      /^roleplay-lab\/covers\/\d+-siddharth-gaming-0\.1\.0\.webp$/,
    );
    expect(url).toBe(`https://media-public.example/${upload.Key}`);
    expect(scenarios.update).toHaveBeenCalledWith(42, { coverImageUrl: url });
  });

  it('keeps the cover as it was when the roleplay has no portrait', async () => {
    const { service, lab, s3, scenarios } = build();
    lab.portrait.mockRejectedValue(new Error('This roleplay has no portrait.'));
    await expect(service.sync(42, 'x', '0.1.0')).resolves.toBeNull();
    expect(s3.uploadStream).not.toHaveBeenCalled();
    expect(scenarios.update).not.toHaveBeenCalled();
  });

  it('keeps the cover as it was when the upload fails', async () => {
    const { service, s3, scenarios } = build();
    s3.uploadStream.mockRejectedValue(new Error('bucket unreachable'));
    await expect(service.sync(42, 'x', '0.1.0')).resolves.toBeNull();
    expect(scenarios.update).not.toHaveBeenCalled();
  });

  it('does nothing without a public media bucket', async () => {
    const { service, lab } = build(null);
    await expect(service.sync(42, 'x', null)).resolves.toBeNull();
    expect(lab.portrait).not.toHaveBeenCalled();
  });
});
