import { LIBRARY_TEMPLATES } from '../templates/library-templates';
import {
  servedLibraryTemplateById,
  servedLibraryTemplates,
} from '../templates/library-session-templates';
import { alwaysReadIdsFor } from '../templates/library-template.service';
import { builtInTemplates } from '../templates/template-registry.service';
import { TEMPLATES } from '../../chatbot/templates/templates';
import { ALWAYS_READ_MAX_CHARS } from '../../chatbot/sessions/always-read';

const KEY = 'ASSISTANT_SESSIONS_ENABLED';
const before = process.env[KEY];
const setSessions = (on: boolean) => {
  if (on) process.env[KEY] = 'true';
  else process.env[KEY] = 'false';
};
afterAll(() => {
  if (before === undefined) delete process.env[KEY];
  else process.env[KEY] = before;
});

describe('library templates v3 (SS1)', () => {
  it('serves exactly v1 while guided sessions are off', () => {
    setSessions(false);
    expect(servedLibraryTemplates()).toBe(LIBRARY_TEMPLATES);
    expect(builtInTemplates()).toBe(TEMPLATES);
    expect(servedLibraryTemplateById('lib-ssi-loneliness')).toBeUndefined();
    expect(servedLibraryTemplateById('lib-ssi-small-steps')?.version).toBe(1);
  });

  it('serves each single-session template as v3, with Loneliness, while they are on', () => {
    setSessions(true);
    const served = servedLibraryTemplates();
    expect(served).toHaveLength(LIBRARY_TEMPLATES.length + 1);
    const ssi = served.filter((t) => t.base.startsWith('ssi_'));
    expect(ssi).toHaveLength(9);
    for (const t of ssi) {
      expect(t.version).toBe(3);
      // The script is the guide now: no step-by-step document, the rest read every time.
      expect(
        t.documents.some((d) => /^(Session|Preparation) guide/.test(d.title)),
      ).toBe(false);
      expect(t.alwaysRead).toEqual(t.documents.map((d) => d.title));
      expect(t.persona.instructions).toMatch(/sent exactly as \{name\} wrote/);
      const chars = t.documents.reduce((n, d) => n + d.text.length, 0);
      expect(chars).toBeLessThanOrEqual(ALWAYS_READ_MAX_CHARS);
      // Its base is served too (the session version).
      expect(
        builtInTemplates().find((b) => b.id === t.base)?.session,
      ).toBeTruthy();
    }
    // Every other library template is untouched.
    for (const t of LIBRARY_TEMPLATES.filter(
      (x) => !x.base.startsWith('ssi_'),
    )) {
      expect(served.find((x) => x.id === t.id)).toBe(t);
    }
    expect(servedLibraryTemplateById('lib-ssi-loneliness')?.base).toBe(
      'ssi_loneliness',
    );
  });

  it('marks the copied documents always read by title, in order', () => {
    const template = {
      documents: [
        { title: 'About this session', text: '' },
        { title: 'Getting help', text: '' },
      ],
      alwaysRead: ['Getting help', 'About this session', 'Missing'],
    };
    expect(alwaysReadIdsFor(template, ['d1', 'd2'])).toEqual(['d2', 'd1']);
    expect(alwaysReadIdsFor({ documents: [] }, ['d1'])).toEqual([]);
  });
});
