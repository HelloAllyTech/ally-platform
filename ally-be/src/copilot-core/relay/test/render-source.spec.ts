import { CopilotRelayService } from '../copilot-relay.service';

describe('CopilotRelayService.render: a fact line names its source', () => {
  const relay = new (CopilotRelayService as any)() as CopilotRelayService;
  const fact = (source: string, kind: string) => [
    {
      text_id: 'L-1',
      values: { fact: 'सेफ़्टी पैक "Legal" है।', source, source_kind: kind },
      source: 'read:0',
    },
  ];

  it("names a part's English label by its kind in another language", () => {
    expect(
      relay.render(fact('Safety setting', "your bot's settings") as any, 'hi'),
    ).toBe('सेफ़्टी पैक "Legal" है। (आपके बॉट की सेटिंग्स से)');
  });

  it("keeps the part's own label in English", () => {
    expect(
      relay.render(fact('Safety setting', "your bot's settings") as any, 'en'),
    ).toContain('(from Safety setting)');
  });
});
