import { maskPersonalText } from '../../knowledge-base/privacy/pii-scan';

describe('maskPersonalText (D5, C4)', () => {
  it('masks contact details and identity numbers and keeps the rest', () => {
    const out = maskPersonalText(
      'Call Meena on +91 98450 12345 or mail meena.r@example.org. Aadhaar 2345 6789 0123. Open 9 to 5.',
    );
    expect(out).not.toContain('98450 12345');
    expect(out).not.toContain('meena.r@example.org');
    expect(out).not.toContain('6789');
    expect(out).toContain('Open 9 to 5.');
    expect(out).toContain('Call Meena');
  });

  it('leaves short numbers alone', () => {
    expect(maskPersonalText('Room 204, 3 pm')).toBe('Room 204, 3 pm');
  });
});
