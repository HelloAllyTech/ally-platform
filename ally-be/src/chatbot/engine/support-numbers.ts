import { isIndiaAssistant } from '../agent-tools/list-tools';
import { stopScreenNumbers } from './crisis-helplines';

type Settings = Parameters<typeof stopScreenNumbers>[0];

/**
 * FX17 B5 (T17-4): the numbers a person in need is given, worked out once. Every support box (the
 * bot page, Try it and the Settings phone frame, through `GET chatbots/:id/crisis-numbers`) and the
 * crisis reply give the same ones: in India 112 and Tele-MANAS 14416 first (Childline 1098 too for a
 * good bot about children), then the bot's own numbers once the owner confirmed them; elsewhere the
 * bot's confirmed numbers. Null when there is nothing to call (the box then gives its general
 * line). The order is FX1 N31's, approved 3 Dec.
 *
 * `botSettings` are the bot's merged settings (as a turn reads them); `chatbotSettings` its own row,
 * which says where it is (`isIndiaAssistant`, by its time zone).
 */
export function supportNumbers(
  chatbotSettings: unknown,
  botSettings: Settings,
): string | null {
  return stopScreenNumbers(botSettings, isIndiaAssistant(chatbotSettings));
}
