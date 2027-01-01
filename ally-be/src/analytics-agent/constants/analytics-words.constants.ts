import { ReviewStatus } from '../../review/type/review.type';
import { ChatStatus } from '../../chat/entity/chat.entity';
import { SessionItemStatus } from '../../common/type/common.type';
import { UserRole } from '../../common/constants/user.constants';
import { ScenarioSessionStatus } from '../../learn/enum/scenario-session-status.enum';
import { ScenarioStatus } from '../../learn/type/scenario.type';
import { TenantStatus } from '../../tenant/entity/tenant.entity';
import { TrackItemType, TrackStatus } from '../../track/type/track.type';
import { UserStatus } from '../../user/constants/user-status.constants';
import { COURSE_FUNNEL_STALLED_AFTER_DAYS } from '../../analytics/util/curriculum.util';

/**
 * What the words in a question mean in the data, for the planner. Column names and types alone
 * don't say it: on 12-31 "completed roleplays" was looked for as status 'COMPLETED', which no
 * session has, and the answer was 0 beside 3,000 real ones; and "stalled in a course" was asked
 * back, though the product has one meaning for it. The values come from the code that writes them.
 */
const oneOf = (values: Record<string, string>): string =>
  Object.values(values)
    .map((v) => `'${v}'`)
    .join(', ');

export const CATALOG_WORDS: readonly string[] = Object.freeze([
  `Roleplay, simulation, practice = analytics_agent_scenario_sessions. status is one of ${oneOf(ScenarioSessionStatus)}. Completed or finished = status '${ScenarioSessionStatus.ENDED}' (there is no 'COMPLETED').`,
  `The learner of a roleplay = "counselorId". The roleplay itself (its text and settings) = scenarios, status ${oneOf(ScenarioStatus)}; who made it = scenarios."createdBy", the id of an account. Its scoring after the call = analytics_agent_scenario_session_details."evaluationStatus": 'IN_PROGRESS', 'COMPLETED', 'FAILED'.`,
  `Language a roleplay was held in = in the session's own metadata, never the scenario's: FROM analytics_agent_scenario_sessions ss LEFT JOIN languages l ON l.id = NULLIF(ss.metadata->>'languageId', '')::int, then COALESCE(l.value, 'en'). Values: 'en', 'hi-IN' Hindi, 'kn-IN' Kannada, 'mr-IN' Marathi, 'ta-IN' Tamil…; compare the first two letters.`,
  `Course = tracks, status ${oneOf(TrackStatus)}; enrolled = analytics_agent_track_enrollments. Started = "startedAt" is set, finished = "completedAt" is set. Stalled or stuck = started, not finished, and "lastActivityAt" (or "startedAt" when empty) more than ${COURSE_FUNNEL_STALLED_AFTER_DAYS} days ago.`,
  `Course item = track_items, type ${oneOf(TrackItemType)}; progress status ${oneOf(SessionItemStatus)}.`,
  `Role (learner, trainer or supervisor, admin) = analytics_agent_user_groups joined to groups; groups.name is one of ${oneOf(UserRole)}.`,
  `Active organisation = analytics_agent_tenants.status '${TenantStatus.ACTIVE}'; one that uses Ally = has sessions in the period. Account status ${oneOf(UserStatus)}.`,
  `Learner's rating of a roleplay = analytics_agent_scenario_session_feedbacks.rating. Reviewed by a trainer = a row in analytics_agent_scenario_session_reviews with status '${ReviewStatus.IN_REVIEW}'.`,
  'Dates: CURRENT_DATE and now(); there is no TODAY(). Never guess a key inside a JSON column (settings, metadata): use only the keys named here.',
  'Page visits, views or opens of a screen = endpoint_usage_daily: SUM(hits) of the GET route that screen reads (route LIKE \'%customer-statistics%\' is the Statistics page). One opening can call several routes, so take one route and call it "calls", never visits or people; also return (SELECT MIN(day) FROM endpoint_usage_daily) AS counted_since, since counting began only recently. How many people opened it is not recorded here.',
  'An event in a roleplay made by an admin or trainer = analytics_agent_event_library ("createdBy" is the account, "deletedAt" is empty). Events detected while somebody practised are analytics_agent_scenario_session_events.',
  'Reminders on for an organisation = analytics_agent_tenant_reminders: for learners who stopped practising (engagement) and for a practice streak. Course reminders are another setting, per course, and are not readable here: say so, never answer with these instead. Organisations have no messaging consent setting: that is agreed per person and is not readable here.',
  `Live helpline chat status ${oneOf(ChatStatus)}.`,
]);
