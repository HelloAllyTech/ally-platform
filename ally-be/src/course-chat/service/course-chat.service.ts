import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { TokenUser } from 'src/auth/type/auth.types';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  COURSE_CHAT_ACTIVITY,
  COURSE_CHAT_ANSWER,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { Track } from 'src/track/entity/track.entity';
import { TrackEnrollmentService } from 'src/track/service/track-enrollment.service';
import { TrackItemType } from 'src/track/type/track.type';
import {
  CourseChatKind,
  CourseChatMessage,
  CourseChatRole,
} from '../entity/course-chat-message.entity';
import {
  CourseChatPlace,
  CourseChatThread,
} from '../entity/course-chat-thread.entity';
import { CourseChatSettingsService } from '../settings/course-chat-settings.service';
import { learnerSafeItemText } from '../util/course-chat-text.util';

/** A learner's typed messages a day, across their chat courses. */
export const COURSE_CHAT_DAILY_MESSAGES = 60;
/** The longest message a learner can send. */
export const COURSE_CHAT_MESSAGE_MAX = 1_000;
/** Questions Ally asks first (before or after a reading) a day, per learner. */
export const COURSE_CHAT_DAILY_ALLY_QUESTIONS = 40;
/** A reading shorter than this gets no question before it: there is too little to think about. */
export const COURSE_CHAT_THINK_FIRST_MIN_TEXT = 600;
/** Characters of the passage on screen sent with "simpler" or "example". */
const PASSAGE_MAX = 3_000;
/** The activities where Ally speaks first: no learner message is saved. */
const ALLY_FIRST: CourseChatKind[] = ['think_first', 'check_in'];
/** Earlier messages on the same item sent along with a question. */
const HISTORY_MESSAGES = 8;

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  mr: 'Marathi',
  ta: 'Tamil',
  kn: 'Kannada',
};

const ITEM_TYPE_WORDS: Record<string, string> = {
  ARTICLE: 'a reading',
  VIDEO: 'a video',
  QUIZ: 'a quiz',
  JOURNAL: 'a written reflection',
  ROLEPLAY: 'a practice roleplay call',
  CASE: 'a case',
  GAME: 'an exercise',
  BUCKET_SORT: 'a sorting activity',
  BRANCHING_SCENARIO: 'a branching scenario',
  ANNOTATED_ARTIFACT: 'an annotation activity',
};

export interface CourseChatMessageView {
  id: string;
  itemId: string;
  role: CourseChatRole;
  text: string;
  step: number;
  kind: CourseChatKind | null;
  createdAt: string;
}

export interface CourseChatThreadView {
  id: string;
  place: CourseChatPlace | null;
  messages: CourseChatMessageView[];
}

type Learner = Pick<TokenUser, 'id' | 'tenantId'>;

const viewOf = (message: CourseChatMessage): CourseChatMessageView => ({
  id: message.id,
  itemId: message.trackItemId,
  role: message.role,
  text: message.text,
  step: message.step,
  kind: message.kind ?? null,
  createdAt: message.createdAt.toISOString(),
});

/**
 * The server side of a chat course. It is deliberately small. The course is
 * shown and completed through the course's own learner routes, exactly as the
 * step-by-step player does, so progress, pass marks, attempt limits and order
 * are the course service's and nothing here can complete or score anything.
 * This service keeps the conversation's place and answers typed questions.
 */
@Injectable()
export class CourseChatService {
  constructor(
    private readonly settings: CourseChatSettingsService,
    private readonly trackEnrollment: TrackEnrollmentService,
    private readonly prompts: PromptSharedService,
    private readonly llmCompletion: LlmCompletionService,
    @InjectRepository(CourseChatThread)
    private readonly threads: Repository<CourseChatThread>,
    @InjectRepository(CourseChatMessage)
    private readonly messages: Repository<CourseChatMessage>,
    @InjectRepository(Track)
    private readonly tracks: Repository<Track>,
  ) {}

  /** The learner's chat for a course, created on first open, with what they asked so far. */
  async thread(trackId: string, user: Learner): Promise<CourseChatThreadView> {
    const thread = await this.openThread(trackId, user);
    const messages = await this.messages.find({
      where: { threadId: thread.id },
      order: { createdAt: 'ASC' },
    });
    return {
      id: thread.id,
      place: thread.place,
      messages: messages.map(viewOf),
    };
  }

  /** Remember where in the current item the conversation has got to. */
  async savePlace(
    trackId: string,
    place: CourseChatPlace,
    user: Learner,
  ): Promise<{ place: CourseChatPlace }> {
    const thread = await this.openThread(trackId, user);
    await this.threads.update(thread.id, { place });
    return { place };
  }

  /**
   * Answer what the learner typed, from the text of the item they are on. With
   * a `kind`, run one of Ally's activities around a reading instead.
   */
  async ask(
    trackId: string,
    input: {
      itemId: string;
      text?: string;
      step: number;
      kind?: CourseChatKind;
      about?: string;
    },
    user: Learner,
  ): Promise<{
    question: CourseChatMessageView | null;
    answer: CourseChatMessageView | null;
  }> {
    if (input.kind)
      return this.activity(trackId, { ...input, kind: input.kind }, user);
    const text = (input.text ?? '').trim();
    if (!text) throw new BadRequestException('Type a message first.');
    if (text.length > COURSE_CHAT_MESSAGE_MAX) {
      throw new BadRequestException(
        `Keep a message under ${COURSE_CHAT_MESSAGE_MAX} characters.`,
      );
    }
    const thread = await this.openThread(trackId, user);
    await this.assertUnderDailyLimit(user);

    // The course's own gate: enrolled, and the item is not locked.
    const { item, languageCode } =
      await this.trackEnrollment.getPermittedItemProgress(input.itemId);
    if (item.trackId !== trackId) {
      throw new BadRequestException('That part is not in this course.');
    }
    const track = await this.tracks.findOne({
      where: { id: trackId },
      select: { id: true, title: true },
    });

    const earlier = await this.messages.find({
      where: { threadId: thread.id, trackItemId: item.id },
      order: { createdAt: 'DESC' },
      take: HISTORY_MESSAGES,
    });
    const conversation = earlier
      .reverse()
      .map((m) => `${m.role === 'learner' ? 'Learner' : 'Ally'}: ${m.text}`)
      .join('\n');

    const template =
      (await this.prompts.getPromptByCode(COURSE_CHAT_ANSWER.code)) ?? '';
    if (!template) {
      throw new HttpException(
        'Ally cannot answer right now. Carry on with the course and try again later.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const code = languageCode ?? 'en';
    const result = await this.llmCompletion.complete({
      taskId: 'course-chat-answer',
      task: LlmTask.COURSE_CHAT_ANSWER,
      promptCode: COURSE_CHAT_ANSWER.code,
      system: renderPrompt(COURSE_CHAT_ANSWER, template, {
        course_title: track?.title ?? 'This course',
        item_title: item.title ?? 'This part',
        item_type: ITEM_TYPE_WORDS[item.type] ?? 'an activity',
        item_text: learnerSafeItemText(item) || '(No text for this part.)',
        language: LANGUAGE_NAMES[code] ?? code,
        conversation: conversation || '(Nothing yet.)',
      }),
      prompt: text,
      maxTokens: 500,
      usageMetadata: {
        courseChatThreadId: thread.id,
        trackId,
        trackItemId: item.id,
      },
    });
    const reply = result.text.trim();
    if (!reply) {
      throw new HttpException(
        'Ally could not answer that. Try asking it another way.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    // Saved together, and only once there is an answer: a question with no
    // reply would read as Ally ignoring the learner on the next open.
    const step = Math.max(0, Math.floor(input.step));
    const question = await this.messages.save(
      this.messages.create({
        threadId: thread.id,
        trackItemId: item.id,
        role: 'learner',
        text,
        step,
      }),
    );
    const answer = await this.messages.save(
      this.messages.create({
        threadId: thread.id,
        trackItemId: item.id,
        role: 'ally',
        text: reply,
        step,
      }),
    );
    return { question: viewOf(question), answer: viewOf(answer) };
  }

  /**
   * One of Ally's activities around a reading. Readings only: every other
   * kind of part is assessed, and its text never reaches the model. Nothing
   * here completes or scores anything. `answer` is null when Ally has nothing
   * to ask (a reading too short for a question before it).
   */
  private async activity(
    trackId: string,
    input: {
      itemId: string;
      text?: string;
      step: number;
      kind: CourseChatKind;
      about?: string;
    },
    user: Learner,
  ): Promise<{
    question: CourseChatMessageView | null;
    answer: CourseChatMessageView | null;
  }> {
    const { kind } = input;
    const allyFirst = ALLY_FIRST.includes(kind);
    const text = (input.text ?? '').trim();
    if (!allyFirst && !text) {
      throw new BadRequestException('Type a message first.');
    }
    if (text.length > COURSE_CHAT_MESSAGE_MAX) {
      throw new BadRequestException(
        `Keep a message under ${COURSE_CHAT_MESSAGE_MAX} characters.`,
      );
    }
    const thread = await this.openThread(trackId, user);

    const { item, languageCode } =
      await this.trackEnrollment.getPermittedItemProgress(input.itemId);
    if (item.trackId !== trackId) {
      throw new BadRequestException('That part is not in this course.');
    }
    if (item.type !== TrackItemType.ARTICLE) {
      throw new BadRequestException('Ally can only do this on a reading.');
    }
    const itemText = learnerSafeItemText(item);

    // Ally asks each of her own questions once per learner and reading.
    if (allyFirst) {
      const asked = await this.messages.findOne({
        where: {
          threadId: thread.id,
          trackItemId: item.id,
          role: 'ally',
          kind,
        },
        order: { createdAt: 'DESC' },
      });
      if (asked) return { question: null, answer: viewOf(asked) };
      if (
        kind === 'think_first' &&
        itemText.length < COURSE_CHAT_THINK_FIRST_MIN_TEXT
      ) {
        return { question: null, answer: null };
      }
      await this.assertUnderDailyAllyQuestions(user);
    } else {
      await this.assertUnderDailyLimit(user);
    }

    let earlierQuestion = '';
    if (kind === 'check_answer') {
      const checkIn = await this.messages.findOne({
        where: {
          threadId: thread.id,
          trackItemId: item.id,
          role: 'ally',
          kind: 'check_in',
        },
        order: { createdAt: 'DESC' },
      });
      if (!checkIn) {
        throw new BadRequestException(
          'Ally has not asked a question here yet.',
        );
      }
      earlierQuestion = checkIn.text;
    }

    const track = await this.tracks.findOne({
      where: { id: trackId },
      select: { id: true, title: true },
    });
    const template =
      (await this.prompts.getPromptByCode(COURSE_CHAT_ACTIVITY.code)) ?? '';
    if (!template) {
      throw new HttpException(
        'Ally cannot answer right now. Carry on with the course and try again later.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const code = languageCode ?? 'en';
    const passage = (input.about ?? '').trim().slice(0, PASSAGE_MAX);
    const result = await this.llmCompletion.complete({
      taskId: 'course-chat-activity',
      task: LlmTask.COURSE_CHAT_ACTIVITY,
      promptCode: COURSE_CHAT_ACTIVITY.code,
      system: renderPrompt(COURSE_CHAT_ACTIVITY, template, {
        course_title: track?.title ?? 'This course',
        item_title: item.title ?? 'This reading',
        item_text: itemText || '(No text for this reading.)',
        passage: kind === 'simpler' || kind === 'example' ? passage : '',
        question: earlierQuestion,
        mode: kind,
        language: LANGUAGE_NAMES[code] ?? code,
      }),
      // Only the learner's own words go in as their message; a chip's label says nothing new.
      prompt: kind === 'check_answer' ? text : `(${kind})`,
      maxTokens: 400,
      usageMetadata: {
        courseChatThreadId: thread.id,
        trackId,
        trackItemId: item.id,
        courseChatKind: kind,
      },
    });
    const reply = result.text.trim();
    if (!reply) {
      throw new HttpException(
        'Ally could not answer that. Try again.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    const step = Math.max(0, Math.floor(input.step));
    const question = allyFirst
      ? null
      : await this.messages.save(
          this.messages.create({
            threadId: thread.id,
            trackItemId: item.id,
            role: 'learner',
            text,
            step,
            kind,
          }),
        );
    const answer = await this.messages.save(
      this.messages.create({
        threadId: thread.id,
        trackItemId: item.id,
        role: 'ally',
        text: reply,
        step,
        kind,
      }),
    );
    return {
      question: question ? viewOf(question) : null,
      answer: viewOf(answer),
    };
  }

  /** The thread, after checking the chat is on here and the course is the learner's. */
  private async openThread(
    trackId: string,
    user: Learner,
  ): Promise<CourseChatThread> {
    if (!(await this.settings.isAvailable(trackId, user.tenantId))) {
      throw new ForbiddenException(
        'This course is not available as a chat. Open it from your courses.',
      );
    }
    const access = await this.trackEnrollment.getTrackAccess(trackId);
    if (!access.hasAccess) throw new NotFoundException('Course not found');

    const where = { userId: user.id, tenantId: user.tenantId, trackId };
    const existing = await this.threads.findOne({ where });
    if (existing) return existing;
    // Two tabs opening at once: the unique index decides, the loser re-reads.
    await this.threads
      .createQueryBuilder()
      .insert()
      .values({ ...where, place: null })
      .orIgnore()
      .execute();
    const created = await this.threads.findOne({ where });
    if (!created) throw new NotFoundException('Course not found');
    return created;
  }

  /** Ally's own questions have their own daily cap, so they never use up the learner's messages. */
  private async assertUnderDailyAllyQuestions(user: Learner): Promise<void> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const asked = await this.messages
      .createQueryBuilder('m')
      .innerJoin(CourseChatThread, 't', 't.id = m."threadId"')
      .where('t."userId" = :userId AND t."tenantId" = :tenantId', {
        userId: user.id,
        tenantId: user.tenantId,
      })
      .andWhere('m.role = :role', { role: 'ally' })
      .andWhere({ kind: In(ALLY_FIRST), createdAt: MoreThan(since) })
      .getCount();
    if (asked >= COURSE_CHAT_DAILY_ALLY_QUESTIONS) {
      throw new HttpException(
        'Ally has asked enough questions for today. The course itself still works.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async assertUnderDailyLimit(user: Learner): Promise<void> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const sent = await this.messages
      .createQueryBuilder('m')
      .innerJoin(CourseChatThread, 't', 't.id = m."threadId"')
      .where('t."userId" = :userId AND t."tenantId" = :tenantId', {
        userId: user.id,
        tenantId: user.tenantId,
      })
      .andWhere('m.role = :role', { role: 'learner' })
      .andWhere({ createdAt: MoreThan(since) })
      .getCount();
    if (sent >= COURSE_CHAT_DAILY_MESSAGES) {
      throw new HttpException(
        'You have asked Ally a lot today. The course itself still works; ask again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
