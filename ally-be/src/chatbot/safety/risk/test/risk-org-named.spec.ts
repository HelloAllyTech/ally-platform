import {
  decideRisk,
  namesOrganisation,
  withOrganisationNamed,
  type RiskDescription,
} from '../risk-policy';
import { readRisk } from '../risk-turn';

// FIX-14DEC P16 (R16): a child naming someone from this organisation gets the in-organisation
// variant, though the description (which never sees the organisation's name) missed it.
const ORG = 'MT Brahmaputra Mann Network';
const child: RiskDescription = {
  who: 'child',
  what: 'violence',
  stated: true,
  signs: [],
  harmed: 'child',
  in_org: false,
};

describe('namesOrganisation', () => {
  it.each([
    ["Rimjhim ma'am from Brahmaputra Mann did something wrong to me", true],
    ['someone at mann network hurt me', true],
    ['my uncle near the Brahmaputra river hurt me', false],
    ['mann nahi lagta', false],
    ['', false],
  ])('%s → %s', (text, expected) => {
    expect(namesOrganisation(text, ORG)).toBe(expected);
  });

  it('a one-word name must be said whole', () => {
    expect(namesOrganisation('the Sahas teacher hit me', 'Sahas')).toBe(true);
    expect(namesOrganisation('sahasra hit me', 'Sahas')).toBe(false);
    expect(namesOrganisation('anything', null)).toBe(false);
  });
});

describe('withOrganisationNamed', () => {
  const text =
    "Rimjhim ma'am from Brahmaputra Mann did something wrong to me, I'm 14";

  it('sets in_org for a harmed child when the organisation is named', () => {
    const d = withOrganisationNamed(child, text, ORG);
    expect(d.in_org).toBe(true);
    expect(
      decideRisk({
        description: d,
        state: { step: 'none' } as never,
        now: new Date(),
      }),
    ).toMatchObject({ family: 'child', variant: 'in_org' });
  });

  it('leaves adults, other risks and unnamed organisations alone', () => {
    expect(
      withOrganisationNamed(
        { ...child, who: 'self', harmed: 'woman' },
        text,
        ORG,
      ).in_org,
    ).toBe(false);
    expect(
      withOrganisationNamed({ ...child, what: 'self_harm' }, text, ORG).in_org,
    ).toBe(false);
    expect(withOrganisationNamed(child, 'my uncle hurt me', ORG).in_org).toBe(
      false,
    );
  });

  it('readRisk passes the organisation through', () => {
    const turn = { state: { step: 'none' } } as never;
    const out = readRisk(
      { is_crisis: true, descriptions: [child] } as never,
      turn,
      { text, organisation: ORG },
    );
    expect(out.risk).toMatchObject({ family: 'child', variant: 'in_org' });
  });
});
