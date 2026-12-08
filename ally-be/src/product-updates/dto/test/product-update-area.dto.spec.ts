import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  GetPublicProductUpdatesDto,
  UpdateProductUpdateDto,
} from '../product-update.dto';

/**
 * "WhatsApp assistant" became "Good Bots" (2026-12-08). A client or published
 * prompt from before the rename still sends the old name; it must keep working.
 */
describe('product-update area, old name read as the new one', () => {
  it('reads the old area on the public feed query as Good Bots', async () => {
    const dto = plainToInstance(GetPublicProductUpdatesDto, {
      area: 'WhatsApp assistant',
    });
    expect(dto.area).toBe('Good Bots');
    expect(await validate(dto)).toHaveLength(0);
  });

  it('reads the old area on an edit as Good Bots', async () => {
    const dto = plainToInstance(UpdateProductUpdateDto, {
      area: 'WhatsApp assistant',
    });
    expect(dto.area).toBe('Good Bots');
    expect(await validate(dto)).toHaveLength(0);
  });

  it('accepts the new name and still refuses an unknown one', async () => {
    const current = plainToInstance(GetPublicProductUpdatesDto, {
      area: 'Good Bots',
    });
    expect(await validate(current)).toHaveLength(0);

    const unknown = plainToInstance(GetPublicProductUpdatesDto, {
      area: 'Chatbots',
    });
    const errors = await validate(unknown);
    expect(errors.map((error) => error.property)).toEqual(['area']);
  });
});
