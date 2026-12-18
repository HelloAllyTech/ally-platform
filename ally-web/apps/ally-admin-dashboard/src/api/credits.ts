import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Credits (stage 6). Shapes match ally-be `billing/service/ledger.service.ts` (dollars, never
 * micros) and the controllers `my-credits.controller.ts` and `credits-admin.controller.ts`.
 *
 * - The builder (any signed-in user, for themselves): their Credits page, each chatbot's budget and
 *   how it is shared (CR4: an equal share per invited person, the pool for everyone else). People
 *   show by name with a percentage, never a dollar amount each.
 * - Ally staff (`manage_costs`, checked by ally-be): every account and its ledger, grants and
 *   adjustments, moving a budget between accounts, and the cutover grant.
 */

export interface CreditBudgetLine {
  chatbotId: string;
  name: string | null;
  setAsideUsd: number;
  spentUsd: number;
  remainingUsd: number;
  archived: boolean;
  /** CR4: how the budget is split, for the line under it (B3). Absent on older servers. */
  sharing?: { invitedCount: number; invitedPartUsd: number; poolUsd: number };
}

export interface CreditGrantLine {
  id: string;
  kind: string;
  amountUsd: number;
  /** Staff: Ally's note. Owner: the customer-facing reason, or null (FX2 M8). */
  note: string | null;
  /** Staff only: the reason the builder sees. */
  ownerNote?: string | null;
  at: string;
  grantedBy: string | null;
}

export interface PausedJob {
  kind: string;
  subjectId: string;
  reason: string;
  since: string;
  batches: number;
}

/** One account as the builder and Ally staff see it (`accountView`). */
export interface CreditAccountView {
  accountId: string | null;
  ownerUserId?: number;
  /** `none` until the builder has an account. */
  status: string;
  grantedUsd: number;
  usedUsd: number;
  builderSpentUsd: number;
  customerSpentUsd: number;
  setAsideUsd: number;
  reservedUsd: number;
  freeBalanceUsd: number;
  /** The free balance a budget change should not take them under. */
  reserveUsd: number;
  budgets: CreditBudgetLine[];
  spendByTask: { task: string; costUsd: number }[];
  /** By usage kind (try_it, checkup, setup, customer_reply…): what the work was for. */
  spendByKind?: { kind: string; costUsd: number }[];
  spendByChatbot: { chatbotId: string | null; name: string | null; costUsd: number }[];
  spendByDay: { day: string; costUsd: number }[];
  grants: CreditGrantLine[];
}

/** `GET v1/me/credits`. */
export interface MyCredits extends CreditAccountView {
  pausedJobs: PausedJob[];
}

export type VisitorCapPeriod = "day" | "month";

/** CR4: how an assistant's budget is shared. Creator only; dollars are the creator's own view. */
export interface BudgetSharing {
  /** The pool's effective share of the budget, 0–100. */
  poolPercent: number;
  /** The owner's own value; null = the default. */
  poolPercentSet: number | null;
  defaultReason: "nobody_invited" | "list_only" | "mixed";
  /** Nobody is invited: the pool is 100% and can't be changed. */
  locked: boolean;
  visitorCapUsd: number | null;
  visitorCapPeriod: VisitorCapPeriod;
  invitedCount: number;
  /** The equal share per invited person now (0 with nobody invited). */
  shareUsd: number;
  invitedPartUsd: number;
  poolUsd: number;
  poolUsedUsd: number;
  totalUsedUsd: number;
  setAsideUsd: number;
  /** Invited people who have used any of their share, by name. Never dollars. */
  people: { name: string; pctUsed: number; usedUp: boolean }[];
  /** Someone taken off the list had spent part of their share. */
  removedSpent: boolean;
}

export interface SharingInput {
  poolPercent: number | null;
  visitorCapUsd: number | null;
  visitorCapPeriod: VisitorCapPeriod;
}

/** `GET v1/me/credits/chatbots/:id/budget`. */
export interface ChatbotBudget {
  chatbotId: string;
  hasBudget: boolean;
  setAsideUsd: number;
  spentUsd: number;
  reservedUsd: number;
  remainingUsd: number;
  /** The paying account's free balance; null when there is no budget yet. */
  freeBalanceUsd: number | null;
  reserveUsd: number;
  /** CR4. Absent on an older server. */
  sharing?: BudgetSharing;
}

/**
 * FX2 D4: what an owner who isn't the creator sees instead of `ChatbotBudget`: no amounts.
 * Running low = under 20% of what is set aside is left.
 */
export interface ChatbotBudgetStatus {
  readOnly: true;
  status: "enough" | "running_low" | "used_up";
  creatorName: string;
  askCreator: string;
}

export const isBudgetStatus = (
  data: ChatbotBudget | ChatbotBudgetStatus | undefined,
): data is ChatbotBudgetStatus => Boolean(data && "readOnly" in data && data.readOnly);

/** The answer to a set or a top-up: the budget again, with what happened. */
export interface ChatbotBudgetResult extends ChatbotBudget {
  clamped: boolean;
  /** Set when the free balance left is under the reserve. */
  warning: string | null;
}

export interface CreditAccountRow {
  accountId: string;
  ownerUserId: number;
  name: string | null;
  email: string | null;
  status: string;
  grantedUsd: number;
  setAsideUsd: number;
  builderSpentUsd: number;
  freeBalanceUsd: number;
}

export interface GrantCreditsInput {
  userId?: number;
  accountId?: string;
  /** The person's sign-in email, for someone with no account yet; ally-be creates it. */
  email?: string;
  amountUsd: number;
  kind: "grant" | "adjustment";
  note: string;
  /** FX2 M8: the reason the builder sees (optional); `note` stays Ally's own. */
  ownerNote?: string;
}

/** FX2 D3: an account's monthly renewal of its free balance. */
export interface CreditRenewal {
  topUpToUsd: number;
  dayOfMonth: number;
  nextRunOn: string | null;
  lastRunOn: string | null;
  active: boolean;
  note: string | null;
}

export interface TransferBudgetInput {
  chatbotId: string;
  toUserId?: number;
  toAccountId?: string;
}

export interface CutoverReport {
  dryRun: boolean;
  /** FX17 A: a dry run's count and token; the real run repeats them. */
  confirm?: { count: number; token: string };
  startingCreditsUsd: number;
  startingBudgetUsd: number;
  builders: { userId: number; granted: "new" | "already" | "would" }[];
  budgets: {
    chatbotId: string;
    userId: number;
    outcome: "set" | "would" | "already" | "skipped";
    reason?: string;
  }[];
  totals: {
    buildersGranted: number;
    budgetsSet: number;
    skipped: number;
    grantedUsd: number;
  };
}

const C = () => ApiEndpoints.CREDITS;
const budgetTag = (id: string) => ({ type: TAG_TYPES.CREDITS, id: `budget:${id}` });
const mineChanged = (chatbotId: string) => [
  budgetTag(chatbotId),
  { type: TAG_TYPES.CREDITS, id: "me" },
];

export const creditsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    // ── Builder ──
    getMyCredits: builder.query<MyCredits, void>({
      query: () => ({ url: C().ME, method: HttpMethod.GET }),
      providesTags: [{ type: TAG_TYPES.CREDITS, id: "me" }],
    }),
    getChatbotBudget: builder.query<ChatbotBudget | ChatbotBudgetStatus, string>({
      query: id => ({ url: C().BUDGET(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [budgetTag(id)],
    }),
    /** Asks Ally for credits: ally-be emails the message to a person; nothing is stored. */
    requestCredits: builder.mutation<{ received: boolean }, { message: string }>({
      query: body => ({ url: C().REQUEST, method: HttpMethod.POST, body }),
    }),
    setChatbotBudget: builder.mutation<ChatbotBudgetResult, { id: string; setAsideUsd: number }>({
      query: ({ id, setAsideUsd }) => ({
        url: C().BUDGET(id),
        method: HttpMethod.PUT,
        body: { setAsideUsd },
      }),
      invalidatesTags: (_r, _e, { id }) => mineChanged(id),
    }),
    topUpChatbotBudget: builder.mutation<ChatbotBudgetResult, { id: string; amountUsd: number }>({
      query: ({ id, amountUsd }) => ({
        url: C().TOP_UP(id),
        method: HttpMethod.POST,
        body: { amountUsd },
      }),
      invalidatesTags: (_r, _e, { id }) => mineChanged(id),
    }),
    /** CR4: the pool and per-visitor cap. 400 `{ message }` on bad input; 403 for non-creators. */
    setChatbotSharing: builder.mutation<{ sharing: BudgetSharing }, { id: string } & SharingInput>({
      query: ({ id, ...body }) => ({ url: C().SHARING(id), method: HttpMethod.PUT, body }),
      invalidatesTags: (_r, _e, { id }) => mineChanged(id),
    }),

    // ── Ally admin → Credits ──
    getCreditAccounts: builder.query<CreditAccountRow[], void>({
      query: () => ({ url: C().ADMIN_ACCOUNTS, method: HttpMethod.GET }),
      providesTags: [{ type: TAG_TYPES.CREDITS, id: "accounts" }],
    }),
    getCreditAccount: builder.query<CreditAccountView & { renewal?: CreditRenewal | null }, string>(
      {
        query: accountId => ({ url: C().ADMIN_ACCOUNT(accountId), method: HttpMethod.GET }),
        providesTags: (_r, _e, accountId) => [
          { type: TAG_TYPES.CREDITS, id: `account:${accountId}` },
        ],
      },
    ),
    grantCredits: builder.mutation<CreditAccountView, GrantCreditsInput>({
      query: body => ({ url: C().ADMIN_GRANTS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    // ── FX2 D3 ──
    getGrantReversible: builder.query<
      { grantId: string; leftUsd: number; freeBalanceUsd: number; reversibleUsd: number },
      string
    >({
      query: grantId => ({ url: C().ADMIN_REVERSIBLE(grantId), method: HttpMethod.GET }),
    }),
    reverseGrant: builder.mutation<unknown, { grantId: string; note: string; ownerNote?: string }>({
      query: ({ grantId, ...body }) => ({
        url: C().ADMIN_REVERSE(grantId),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    suspendAccount: builder.mutation<unknown, { accountId: string; note: string }>({
      query: ({ accountId, note }) => ({
        url: C().ADMIN_SUSPEND(accountId),
        method: HttpMethod.POST,
        body: { note },
      }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    resumeAccount: builder.mutation<unknown, { accountId: string; note: string }>({
      query: ({ accountId, note }) => ({
        url: C().ADMIN_RESUME(accountId),
        method: HttpMethod.POST,
        body: { note },
      }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    setCreditRenewal: builder.mutation<
      CreditRenewal,
      { accountId: string; topUpToUsd: number; dayOfMonth: number; note: string }
    >({
      query: ({ accountId, ...body }) => ({
        url: C().ADMIN_RENEWAL(accountId),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    stopCreditRenewal: builder.mutation<CreditRenewal, { accountId: string; note: string }>({
      query: ({ accountId, note }) => ({
        url: C().ADMIN_RENEWAL_STOP(accountId),
        method: HttpMethod.POST,
        body: { note },
      }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    transferChatbotBudget: builder.mutation<unknown, TransferBudgetInput>({
      query: ({ chatbotId, ...body }) => ({
        url: C().ADMIN_TRANSFER(chatbotId),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.CREDITS],
    }),
    runCreditsCutover: builder.mutation<
      CutoverReport,
      { dryRun: boolean; confirm?: number; confirmToken?: string }
    >({
      query: body => ({ url: C().ADMIN_CUTOVER, method: HttpMethod.POST, body }),
      invalidatesTags: (_r, _e, { dryRun }) => (dryRun ? [] : [TAG_TYPES.CREDITS]),
    }),
  }),
});

export const {
  useGetMyCreditsQuery,
  useRequestCreditsMutation,
  useGetChatbotBudgetQuery,
  useSetChatbotBudgetMutation,
  useTopUpChatbotBudgetMutation,
  useSetChatbotSharingMutation,
  useGetCreditAccountsQuery,
  useGetCreditAccountQuery,
  useGrantCreditsMutation,
  useTransferChatbotBudgetMutation,
  useRunCreditsCutoverMutation,
  // FX2 D3
  useLazyGetGrantReversibleQuery,
  useReverseGrantMutation,
  useSuspendAccountMutation,
  useResumeAccountMutation,
  useSetCreditRenewalMutation,
  useStopCreditRenewalMutation,
} = creditsApi;
