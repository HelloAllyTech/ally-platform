import { greetingAfterRename } from '../greeting-name';
import { LIBRARY_TEMPLATES } from '../templates/library-templates';
import { STARTER_COPY } from '../service/starter-bot';

/** FX21 TA-24: a greeting Ally generated follows a rename; the builder's own words never change. */
describe('greetingAfterRename (FX21 TA-24)', () => {
  const template = LIBRARY_TEMPLATES.find((t) =>
    t.persona.greeting.includes('{name}'),
  )!;
  const filled = (name: string) =>
    template.persona.greeting.replace(/\{name\}/g, name).slice(0, 600);

  it("a template's greeting takes the new name", () => {
    expect(
      greetingAfterRename(
        filled('MT Aadhar Saathi'),
        'MT Aadhar Saathi',
        'MT Aadhar Mitra',
      ),
    ).toBe(filled('MT Aadhar Mitra'));
  });

  it('the starter greeting takes the new name', () => {
    expect(
      greetingAfterRename(
        STARTER_COPY.greeting('Old Name'),
        'Old Name',
        'New Name',
      ),
    ).toBe(STARTER_COPY.greeting('New Name'));
  });

  it("leaves the builder's own greeting, an edited one, and an unchanged name alone", () => {
    expect(
      greetingAfterRename(
        'Hello from MT Aadhar Saathi!',
        'MT Aadhar Saathi',
        'MT Aadhar Mitra',
      ),
    ).toBeNull();
    expect(
      greetingAfterRename(
        `${filled('MT Aadhar Saathi')} Call us any time.`,
        'MT Aadhar Saathi',
        'MT Aadhar Mitra',
      ),
    ).toBeNull();
    expect(greetingAfterRename(filled('A'), 'A', 'A')).toBeNull();
    expect(greetingAfterRename('', 'A', 'B')).toBeNull();
    expect(greetingAfterRename(filled('A'), '', 'B')).toBeNull();
  });
});

describe('a template’s instructions take the bot’s real name on its first rename', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { instructionsAfterRename } = require('../greeting-name');
  const text = 'You answer for Untitled good bot, a support service.';

  it('replaces the default name everywhere', () => {
    expect(
      instructionsAfterRename(
        `${text} Untitled good bot offers a callback.`,
        'Untitled good bot',
        'Saathi',
      ),
    ).toBe(
      'You answer for Saathi, a support service. Saathi offers a callback.',
    );
  });

  it('leaves the builder’s own words alone when the old name was a real one', () => {
    expect(
      instructionsAfterRename('You answer for Asha.', 'Asha', 'Saathi'),
    ).toBeNull();
  });

  it('does nothing when the instructions do not carry the name', () => {
    expect(
      instructionsAfterRename('Be kind.', 'Untitled good bot', 'Saathi'),
    ).toBeNull();
  });
});
