import { placeholderOrders } from '../structure-placeholder-orders.util';

describe('placeholderOrders', () => {
  it('numbers existing items across the whole course, skipping new ones', () => {
    const result = placeholderOrders([
      { id: 's1', items: [{ id: 'a' }, {}] },
      { items: [{ id: 'b' }] },
      { id: 's3', items: [{ id: 'c' }, { id: 'd' }] },
    ]);
    expect(result.sections).toEqual([
      { id: 's1', order: -1 },
      { id: 's3', order: -2 },
    ]);
    expect(result.items).toEqual([
      { id: 'a', order: -1 },
      { id: 'b', order: -2 },
      { id: 'c', order: -3 },
      { id: 'd', order: -4 },
    ]);
  });

  it('never gives two items the same placeholder', () => {
    const { items } = placeholderOrders([
      { id: 's1', items: [{ id: 'x' }] },
      { id: 's2', items: [{ id: 'y' }, { id: 'z' }] },
    ]);
    expect(new Set(items.map((item) => item.order)).size).toBe(items.length);
  });
});
