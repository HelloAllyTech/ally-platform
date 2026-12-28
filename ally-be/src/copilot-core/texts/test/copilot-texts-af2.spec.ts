import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { COPILOT_TEXTS_AF2 } from '../copilot-texts-af2';
import { COPILOT_TEXTS, copilotText } from '../copilot-texts';

const DOC = join(__dirname, '../../../../../docs/agents-v2/TEXTS-AF2.md');

/** The doc's text rows: `| Id | Part | en | hi | hinglish | mr |`. */
function docRows(): Record<string, Record<string, string>> {
  const rows: Record<string, Record<string, string>> = {};
  for (const line of readFileSync(DOC, 'utf8').split('\n')) {
    if (!line.startsWith('| ')) continue;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.length !== 6 || !/^[A-Z]{2}-\d+$/.test(cells[0])) continue;
    const [id, , en, hi, hinglish, mr] = cells;
    rows[id] = { en, hi, hinglish, mr };
  }
  return rows;
}

describe('AF2 texts', () => {
  (existsSync(DOC) ? it : it.skip)(
    'match TEXTS-AF2.md, every id and language',
    () => {
      expect(COPILOT_TEXTS_AF2).toEqual(docRows());
    },
  );

  it('are in the one lookup, without replacing an AF1 text', () => {
    for (const id of Object.keys(COPILOT_TEXTS_AF2)) {
      expect(COPILOT_TEXTS[id]).toBe(COPILOT_TEXTS_AF2[id]);
    }
    expect(copilotText('TL-12', 'mr', { screen: 'Knowledge' })).toBe(
      'ही घ्या Knowledge स्क्रीन.',
    );
  });
});
