import {
  BASIS_COUNTS,
  BASIS_PERIODS,
  CHART_BASIS,
  GLOSSARY_TERMS,
  basisFor,
} from '../tenant-chart-basis.constants';
import { TENANT_CHART_LIBRARY } from '../tenant-chart-library.constants';

const live = TENANT_CHART_LIBRARY.filter((c) => c.live);

describe('chart basis', () => {
  it('explains every live chart, and only live charts', () => {
    const missing = live.filter((c) => !CHART_BASIS[c.id]).map((c) => c.id);
    expect(missing).toEqual([]);
    const liveIds = new Set(live.map((c) => c.id));
    const stray = Object.keys(CHART_BASIS).filter((id) => !liveIds.has(id));
    expect(stray).toEqual([]);
  });

  it('uses only known counts, periods and glossary terms', () => {
    Object.values(CHART_BASIS).forEach((basis) => {
      expect(BASIS_COUNTS).toContain(basis.counts);
      expect(BASIS_PERIODS).toContain(basis.period);
      basis.terms.forEach((term) => expect(GLOSSARY_TERMS).toContain(term));
    });
  });

  it('says so when a chart ignores the period buttons', () => {
    // TSQ-088 shows every learner to date; the buttons must be explained on it.
    expect(basisFor('TSQ-088', false)?.terms).toContain('periodButtons');
    // TSQ-001 follows the buttons, so there is nothing to explain.
    expect(basisFor('TSQ-001', false)?.terms).not.toContain('periodButtons');
  });

  it('adds the small-sample note to a chart with a data floor', () => {
    expect(basisFor('TSQ-020', true)?.terms).toContain('smallSample');
    expect(basisFor('TSQ-020', false)?.terms).not.toContain('smallSample');
  });

  it('gives nothing for an unknown chart', () => {
    expect(basisFor('TSQ-999', true)).toBeUndefined();
  });

  it('keeps charts that follow the period buttons to the ones that do', () => {
    // A chart that reads the period must say "selected"; the ones that do not
    // must not. These are the charts whose handlers take a range.
    const follows = [
      'TSQ-001',
      'TSQ-002',
      'TSQ-003',
      'TSQ-005',
      'TSQ-006',
      'TSQ-008',
      'TSQ-009',
      'TSQ-012',
      'TSQ-019',
      'TSQ-020',
      'TSQ-021',
      'TSQ-022',
      'TSQ-026',
      'TSQ-027',
      'TSQ-063',
    ];
    const selected = Object.entries(CHART_BASIS)
      .filter(([, basis]) => basis.period === 'selected')
      .map(([id]) => id)
      .sort();
    expect(selected).toEqual([...follows].sort());
  });
});
