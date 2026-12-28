import { BadRequestException } from '@nestjs/common';
import { ListOwnerService } from '../list-owner.service';

// SV3-21 (E-31): the owner adds an entry for a new person, never by renaming someone.
describe('SV3-21 ListOwnerService.addContact', () => {
  const make = () => {
    const query = jest.fn().mockResolvedValue([{ id: 'c-new' }]);
    const service = Object.create(
      ListOwnerService.prototype,
    ) as ListOwnerService;
    (service as unknown as { dataSource: unknown }).dataSource = {
      manager: { query },
    };
    return { service, query };
  };

  it('inserts a new person with the name given', async () => {
    const { service, query } = make();
    expect(await service.addContact('bot-1', '  Kamla Devi ')).toEqual({
      id: 'c-new',
      name: 'Kamla Devi',
      hint: '',
    });
    expect(query.mock.calls[0][0]).toContain('INSERT INTO chatbot_contacts');
    expect(query.mock.calls[0][0]).not.toContain('UPDATE');
  });

  it('refuses an empty name', async () => {
    const { service } = make();
    await expect(service.addContact('bot-1', '  ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
