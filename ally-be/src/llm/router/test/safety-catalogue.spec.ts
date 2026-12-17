import {
  SAFETY_CATALOGUE,
  safetyEntry,
  uncatalogued,
} from '../recipe/safety-catalogue';
import { GUARDED_SAFETY_JOBS } from '../recipe/safety-model.service';

/** MESH3-FX C (M3-4, M3-5): one safety catalogue for the server and the screens. */
describe('the safety catalogue', () => {
  it('covers every crisis and safety job in the router table', () => {
    expect(uncatalogued()).toEqual([]);
  });

  it('gives every entry a label that is not a job id', () => {
    for (const entry of SAFETY_CATALOGUE) {
      expect(entry.label).not.toMatch(/^[a-z0-9-]+$/);
      expect(entry.jobs).not.toContain(entry.label);
    }
  });

  it('finds an entry by its key or any of its jobs', () => {
    expect(safetyEntry('crisis-check')?.jobs).toContain(
      'whatsapp-crisis-classify',
    );
    expect(safetyEntry('whatsapp-crisis-subject')?.key).toBe('crisis-check');
    expect(safetyEntry('chatbot-crisis-check')).toBeNull();
  });

  it('never lets staff set the reply check until its call reads a staff model', () => {
    expect(safetyEntry('output-screen')?.overridable).toBe(false);
    expect(GUARDED_SAFETY_JOBS).not.toContain('output-screen');
  });
});
