import { DataSource } from 'typeorm';

import { ProductUpdateStaffService } from '../product-update-staff.service';

const build = (rows: unknown[] = []) => {
  const query = jest.fn<Promise<unknown[]>, unknown[]>(async () => rows);
  return {
    service: new ProductUpdateStaffService({ query } as unknown as DataSource),
    query,
  };
};

describe('ProductUpdateStaffService', () => {
  it('lists staff with an email, lower-cased and trimmed', async () => {
    const { service } = build([
      { userId: 1, email: null, name: 'No email' },
      { userId: 2, email: ' Bea@Example.com ', name: ' Bea ' },
    ]);
    expect(await service.eligibleStaff()).toEqual([
      { userId: 2, email: 'bea@example.com', name: 'Bea' },
    ]);
  });

  it('asks only for active staff who can vote AND have Roadmap access', async () => {
    const { service, query } = build();
    await service.eligibleStaff();
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('admin_feature_toggles');
    expect(sql).toContain('t.enabled = true');
    expect(params).toEqual([
      'vote:admin:product-roadmap',
      'ACTIVE',
      'product_roadmap',
    ]);
  });
});
