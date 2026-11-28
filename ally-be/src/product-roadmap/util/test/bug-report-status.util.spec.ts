import { bugReportStatus } from '../bug-report-status.util';

describe('bugReportStatus (what a reporter sees)', () => {
  const at = (status: string | null, queued = true, dismissedReason?: string) =>
    bugReportStatus({ queued, status, dismissedReason });

  it('a report Bug Hunter does not have yet is Received, whatever the queue says', () => {
    expect(at(null, false).key).toBe('received');
    expect(at('running', false).key).toBe('received');
  });

  it('maps Bug Hunter states to plain words, never showing queued, running or failed as such', () => {
    expect(at('backlog')).toMatchObject({ key: 'received', label: 'Received' });
    expect(at('queued').key).toBe('investigating');
    expect(at('running').key).toBe('investigating');
    expect(at('needs_you').key).toBe('with_team');
    // A failed fix attempt is the team's problem, not an error the reporter has to read.
    expect(at('failed')).toMatchObject({ key: 'with_team' });
    expect(at('pr_open').key).toBe('fix_in_review');
    expect(at('merged').key).toBe('fixed');
    expect(at('released')).toMatchObject({
      key: 'released',
      label: 'Fixed and live',
    });
  });

  it('says why a report was closed without a fix', () => {
    expect(at('done', true, 'not_a_bug').label).toBe('Closed: not a bug');
    expect(at('done', true, 'duplicate').label).toBe(
      'Closed: already reported',
    );
    expect(at('done', true, 'wont_fix').label).toBe("Closed: won't be fixed");
    expect(at('done').label).toBe('Closed');
  });

  it('an unknown status falls back to Received rather than showing a raw enum', () => {
    expect(at('something_new').key).toBe('received');
  });
});
