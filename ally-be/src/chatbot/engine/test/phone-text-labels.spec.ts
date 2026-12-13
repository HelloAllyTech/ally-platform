import { phoneIn, phonesIn } from '../phone-text';
import { contactFromSources } from '../run-failed-reply';

/**
 * RX1 J5 (TE1 #17): a registration number is not a phone. A number glued to letters ("CSR00048812")
 * or after a registration label ("Reg. No. 00048812", "FCRA: 125690012") is never offered as one.
 */
describe('RX1 J5: numbers that are not phones', () => {
  it.each([
    'CSR-1 reg no. CSR00048812',
    'Reg. No. 00048812',
    'Registration number: 0412 3456 78',
    'FCRA 125690012',
    'PAN AAATA1234F, 80G no. 9876543210',
    'CIN U85300MH2012NPL123456',
  ])('"%s" has no phone', (text) => {
    expect(phonesIn(text)).toEqual([]);
  });

  it.each([
    ['Call us on 98220 12345', '98220 12345'],
    ['Office: 080-4110-7000 (10 am–6 pm)', '080-4110-7000'],
    ['+91 98765 43210', '+91 98765 43210'],
    ['Phone 022 2754 6669; Reg. No. 00048812', '022 2754 6669'],
    ['Mobile:9822012345', '9822012345'],
  ])('"%s" still gives %s', (text, phone) => {
    expect(phoneIn(text)).toBe(phone);
  });

  it('the business contact is never the registration number', () => {
    expect(
      contactFromSources(
        [
          {
            section: 'about',
            text: 'Registered under CSR-1, reg no. CSR00048812.',
          },
        ],
        null,
      ),
    ).toBeNull();
  });
});
