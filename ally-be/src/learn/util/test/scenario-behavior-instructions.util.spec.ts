import { BehaviorInstructionCategory } from '../../enum/behavior-instruction.enum';
import { formatBehaviorInstructionsForLivekitMetadata } from '../scenario-behavior-instructions.util';

describe('formatBehaviorInstructionsForLivekitMetadata', () => {
  it('sends the library ids of each instruction behaviours (IDEA-0930)', () => {
    const [formatted] = formatBehaviorInstructionsForLivekitMetadata([
      {
        id: 'bi-1',
        category: BehaviorInstructionCategory.SHOULD_DO,
        score: 15,
        behaviors: [
          { id: 'b-reflect', name: 'Reflected feelings' },
          { id: 'b-validate', name: 'Validated experience' },
        ],
        stateInstructions: [],
      } as any,
    ]);
    expect(formatted).toMatchObject({
      behaviorInstructionId: 'bi-1',
      behaviors: ['Reflected feelings', 'Validated experience'],
      behaviorIds: ['b-reflect', 'b-validate'],
      score: 15,
    });
  });
});
