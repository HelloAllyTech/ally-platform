import { AssistantCopilotController } from '../controller/assistant-copilot.controller';

// SV3-12 (E-17): a setting saved on the form answers its interview topic, so the
// Copilot never asks "Which languages…" after the form set them.
describe('SV3-12 a form save covers its interview topic', () => {
  it('notes the field as changed after the write', async () => {
    const c = Object.create(
      AssistantCopilotController.prototype,
    ) as AssistantCopilotController;
    const noteFieldChanged = jest.fn().mockResolvedValue(undefined);
    Object.assign(c, {
      registry: {
        write: jest.fn().mockResolvedValue({
          event: { id: 'e1' },
          field: 'languages',
          after: ['en', 'hi'],
        }),
      },
      interviews: { noteFieldChanged },
    });
    await c.writeField(
      'b1',
      'languages',
      { value: ['en', 'hi'] } as never,
      {
        id: 7,
      } as never,
    );
    expect(noteFieldChanged).toHaveBeenCalledWith('b1', 7, 'languages');
  });
});
