import { BadRequestException } from '@nestjs/common';
import { TrackItemType } from '../type/track.type';
import {
  findEarlierSpot,
  resumeScore,
  roleplaySpotContent,
  validateRoleplaySpotContent,
} from './roleplay-continuation.util';

const STATES = [
  { name: 'Rupture', scoreLower: -50, scoreUpper: 0 },
  { name: 'Starting', scoreLower: 0, scoreUpper: 60 },
  { name: 'Middle', scoreLower: 60, scoreUpper: 110 },
  { name: 'Ready to end', scoreLower: 110, scoreUpper: 160 },
];

describe('resumeScore', () => {
  it('starts at the beginning of the state the earlier session ended in', () => {
    expect(resumeScore(STATES, 85)).toBe(60);
    expect(resumeScore(STATES, 110)).toBe(110); // lower bound is inclusive
    expect(resumeScore(STATES, 59)).toBe(0);
  });
  it('clamps past the last state to its start', () => {
    expect(resumeScore(STATES, 240)).toBe(110);
  });
  it('never resumes below the usual start (a rupture resumes at 0)', () => {
    expect(resumeScore(STATES, -30)).toBe(0);
    expect(resumeScore(STATES, -190)).toBe(0);
  });
  it('is 0 without states or a score', () => {
    expect(resumeScore(undefined, 85)).toBe(0);
    expect(resumeScore([], 85)).toBe(0);
    expect(resumeScore(STATES, null)).toBe(0);
  });
  it('ignores the order states come in', () => {
    expect(resumeScore([...STATES].reverse(), 85)).toBe(60);
  });
});

describe('findEarlierSpot', () => {
  const rp = (id: string, scenarioId: number) => ({
    id,
    type: TrackItemType.ROLEPLAY,
    scenarioId,
  });
  const quiz = (id: string) => ({
    id,
    type: TrackItemType.QUIZ,
    scenarioId: null,
  });
  const items = [rp('a', 7), quiz('q'), rp('b', 9), rp('c', 7), rp('d', 7)];

  it('finds the nearest earlier spot of the same roleplay', () => {
    expect(findEarlierSpot(items, 'c')?.id).toBe('a');
    expect(findEarlierSpot(items, 'd')?.id).toBe('c');
  });
  it('is null for the first spot or another roleplay', () => {
    expect(findEarlierSpot(items, 'a')).toBeNull();
    expect(findEarlierSpot(items, 'b')).toBeNull();
    expect(findEarlierSpot(items, 'q')).toBeNull();
  });
});

describe('roleplaySpotContent', () => {
  it('reads the settings and trims text', () => {
    expect(
      roleplaySpotContent({
        continuesEarlier: true,
        openingLine: '  Hi again. ',
        endEventId: 'e1',
        endMessage: 'See you next week.',
      }),
    ).toEqual({
      continuesEarlier: true,
      openingLine: 'Hi again.',
      endEventId: 'e1',
      endMessage: 'See you next week.',
    });
  });
  it('is null for empty or missing settings', () => {
    expect(roleplaySpotContent(null)).toBeNull();
    expect(roleplaySpotContent({})).toBeNull();
    expect(
      roleplaySpotContent({ continuesEarlier: false, openingLine: ' ' }),
    ).toBeNull();
  });
});

describe('validateRoleplaySpotContent', () => {
  const ok = (c: unknown) => () => validateRoleplaySpotContent(c, 'Spot 2');
  it('accepts no settings and valid settings', () => {
    expect(ok(undefined)).not.toThrow();
    expect(ok(null)).not.toThrow();
    expect(
      ok({
        continuesEarlier: true,
        openingLine: 'Hi',
        endEventId: 'e',
        endMessage: 'Bye',
      }),
    ).not.toThrow();
  });
  it('rejects unknown keys, wrong types and overlong text', () => {
    expect(ok({ foo: 1 })).toThrow(BadRequestException);
    expect(ok({ continuesEarlier: 'yes' })).toThrow(/on or off/);
    expect(ok({ openingLine: 'x'.repeat(501) })).toThrow(/longer than 500/);
    expect(ok([1])).toThrow(/invalid settings/);
  });
  it('needs an end event when a closing line is set', () => {
    expect(ok({ endMessage: 'Bye' })).toThrow(/pick the event/);
  });
});
