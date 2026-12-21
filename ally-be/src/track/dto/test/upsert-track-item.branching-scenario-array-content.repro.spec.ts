import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpsertTrackItemDto } from '../upsert-track-structure.dto';
import { TrackItemType } from '../../type/track.type';

describe('UpsertTrackItemDto', () => {
  it('accepts BRANCHING_SCENARIO inline content shapes that the service layer owns, including array JSON payloads', async () => {
    const dto = plainToInstance(UpsertTrackItemDto, {
      type: TrackItemType.BRANCHING_SCENARIO,
      order: 1,
      title: 'SJT item',
      content: [],
    });

    const errors = await validate(dto);

    expect(errors).toEqual([]);
  });
});
