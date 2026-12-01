import { NotFoundException } from '@nestjs/common';
import { ConnectorService } from 'src/chatbot/service/connector.service';
import { WhatsAppBusinessNumberService } from '../whatsapp-business-number.service';

/**
 * Disconnecting a WhatsApp number (Assistants admin → Channels & numbers): a platform admin may
 * remove any number, even on an assistant they aren't on; anyone else must own its assistant.
 */
describe('WhatsAppBusinessNumberService.disconnect', () => {
  const NUMBER = {
    id: 'aac2d8ba-92da-4c38-b723-65c2e779f11e',
    connectorId: 'connector-1',
  };
  const CONNECTOR = {
    id: 'connector-1',
    type: 'whatsapp',
    chatbotId: 'bot-they-are-not-on',
  };

  let access: { isPlatformAdmin: jest.Mock; assert: jest.Mock };
  let numberRepository: { findOne: jest.Mock };
  let connectorRepository: {
    findOne: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let typeDisconnect: jest.Mock;
  let service: WhatsAppBusinessNumberService;

  beforeEach(() => {
    access = {
      isPlatformAdmin: jest.fn().mockResolvedValue(false),
      // Not on the assistant: 404, as ChatbotAccessService answers.
      assert: jest
        .fn()
        .mockRejectedValue(new NotFoundException('Chatbot not found')),
    };
    numberRepository = { findOne: jest.fn().mockResolvedValue(NUMBER) };
    connectorRepository = {
      findOne: jest.fn().mockResolvedValue(CONNECTOR),
      update: jest.fn().mockResolvedValue(undefined),
      softDelete: jest.fn().mockResolvedValue(undefined),
    };
    typeDisconnect = jest.fn().mockResolvedValue(undefined);
    const connectors = new ConnectorService(
      connectorRepository as never,
      {} as never,
      { get: () => ({ disconnect: typeDisconnect }) } as never,
      access as never,
    );
    service = new WhatsAppBusinessNumberService(
      numberRepository as never,
      {} as never,
      {} as never,
      connectorRepository as never,
      {} as never,
      access as never,
      connectors,
      {} as never,
    );
  });

  it('a platform admin removes a number on an assistant they are not on', async () => {
    access.isPlatformAdmin.mockResolvedValue(true);

    await service.disconnect(NUMBER.id);

    expect(access.assert).not.toHaveBeenCalled();
    // The WhatsApp side wipes the credentials; the channel is unbound and removed.
    expect(typeDisconnect).toHaveBeenCalledWith(CONNECTOR.id);
    expect(connectorRepository.update).toHaveBeenCalledWith(
      { id: CONNECTOR.id },
      expect.objectContaining({ chatbotId: null, status: 'disconnected' }),
    );
    expect(connectorRepository.softDelete).toHaveBeenCalledWith({
      id: CONNECTOR.id,
    });
  });

  it('anyone else who is not on the assistant gets "not found", and nothing changes', async () => {
    await expect(service.disconnect(NUMBER.id)).rejects.toThrow(
      'WhatsApp number not found',
    );

    expect(typeDisconnect).not.toHaveBeenCalled();
    expect(connectorRepository.softDelete).not.toHaveBeenCalled();
  });

  it('the assistant’s owner still removes it', async () => {
    access.assert.mockResolvedValue({});

    await service.disconnect(NUMBER.id);

    expect(typeDisconnect).toHaveBeenCalledWith(CONNECTOR.id);
  });

  it('a number already removed is "not found", even for a platform admin', async () => {
    access.isPlatformAdmin.mockResolvedValue(true);
    numberRepository.findOne.mockResolvedValue(null);

    await expect(service.disconnect(NUMBER.id)).rejects.toThrow(
      'WhatsApp number not found',
    );
    expect(typeDisconnect).not.toHaveBeenCalled();
  });
});
