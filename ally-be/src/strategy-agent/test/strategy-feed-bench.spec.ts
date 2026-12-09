import { Not } from 'typeorm';
import {
  StrategyQuestionOrigin,
  StrategyQuestionStatus,
} from '../enum/strategy-agent.enum';
import { StrategyFeedService } from '../service/strategy-feed.service';

/**
 * Product Hub chunk 09 files a conflict card on the bench (origin `product_hub`). A new ranking
 * replaces the Strategy Agent's own bench cards, as before, and leaves the Hub's card waiting.
 */
describe('StrategyFeedService.replaceBench', () => {
  const make = () => {
    const questions = {
      find: jest.fn(async () => [{ id: 'old-1' }, { id: 'old-2' }]),
    };
    const feed = new StrategyFeedService(
      {} as never,
      questions as never,
      {} as never,
      {} as never,
    );
    const supersede = jest
      .spyOn(feed, 'supersede')
      .mockResolvedValue(2 as never);
    const addToBench = jest
      .spyOn(feed, 'addToBench')
      .mockResolvedValue([] as never);
    return { feed, questions, supersede, addToBench };
  };

  it('supersedes every bench card except a Product Hub one, then adds the ranking', async () => {
    const { feed, questions, supersede, addToBench } = make();
    await feed.replaceBench([], 'run-1');
    expect(questions.find).toHaveBeenCalledWith({
      where: {
        status: StrategyQuestionStatus.BENCH,
        originKind: Not(StrategyQuestionOrigin.PRODUCT_HUB),
      },
      select: ['id'],
    });
    expect(supersede).toHaveBeenCalledWith(
      ['old-1', 'old-2'],
      'Replaced by a newer ranking.',
    );
    expect(addToBench).toHaveBeenCalledWith([], 'run-1');
  });
});
