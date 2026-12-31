import React, { useState } from "react";

import { Button, Link } from "@ally-ui-mono/design-system";
import {
  useAcceptSafetyTermsMutation,
  useConfirmSessionConsentMutation,
  useGetAccessListQuery,
  useGetBotPageQuery,
  useGetGoLiveChecklistQuery,
  useGetSafetyTermsQuery,
  usePublishBotDraftMutation,
  useRunCrisisCheckMutation,
  useSaveAssistantConfigFieldMutation,
} from "@api";
import type { CrisisRunResult, GoLiveChecklist, GoLiveFix, GoLiveItem } from "@api";
import {
  GO_LIVE_SCREEN,
  WORKSPACE_COPY as WS,
  sectionOfItem,
  useWorkspaceShell,
} from "@components/assistant-workspace";

import { BUILD_COPY, GO_LIVE_ACCESS_COPY } from "./copy";
import { PurposeInput } from "./Fields";
import { codeOf, errorOf, isCreditsRequired, messageOf } from "./logic";
import { SAFETY_PRIVACY_COPY } from "../../AssistantHome/copy/safetyPrivacy";
import { TF1_COPY } from "../../AssistantHome/copy/tf1";
import {
  AlertPolicyField,
  AudienceAgeField,
  HumanContactField,
} from "../../AssistantHome/safety/SafetyFields";
import { useSafetySettings } from "../../AssistantHome/safety/useSafetySettings";
import { copyToClipboard } from "../../WhatsAppBot/shared";
import { Qr } from "../screens/Live";

import "./turnedOn.css";

import type { FieldCommon } from "./Fields";
import type { PublishResult } from "../types";

const G = BUILD_COPY.goLive;
const S = SAFETY_PRIVACY_COPY;

/** What a 409 `go_live_incomplete` listed as missing, by item. */
export type Missing = Partial<Record<GoLiveItem, string>>;

export const missingOf = (error: unknown): Missing => {
  const list = errorOf(error).data?.details?.missing;
  const out: Missing = {};
  if (Array.isArray(list)) {
    for (const row of list as { item?: GoLiveItem; message?: string }[]) {
      if (row?.item) out[row.item] = row.message ?? "";
    }
  }
  return out;
};

/**
 * UX3 (U8): "Read what we promise each other" and "I agree", on its own so Settings can show it
 * too (the safety settings item only completes once it's agreed). Draws nothing once agreed.
 */
export const SafetyTermsAgree: React.FC<{
  chatbotId: string;
  agreed: boolean;
  disabled?: boolean;
  onAgreed?: () => void;
}> = ({ chatbotId, agreed, disabled, onAgreed }) => {
  const [accept, { isLoading: accepting }] = useAcceptSafetyTermsMutation();
  const terms = useGetSafetyTermsQuery(chatbotId, { skip: agreed });
  const [problem, setProblem] = useState<string | null>(null);
  if (agreed || !terms.data) return null;
  const agree = async () => {
    setProblem(null);
    try {
      await accept({ chatbotId, version: terms.data!.version }).unwrap();
      onAgreed?.();
    } catch (error) {
      setProblem(errorOf(error).status === 403 ? G.termsOwnerOnly : (messageOf(error) ?? G.failed));
    }
  };
  return (
    <div data-testid="safety-terms-agree">
      <details>
        <summary className="ally-link">{G.readTerms}</summary>
        <p className="ds-type-caption text-ds-muted ally-build__terms">{terms.data.text}</p>
      </details>
      <Button variant="secondary" disabled={disabled || accepting} onClick={() => void agree()}>
        {G.accept}
      </Button>
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};

/**
 * SS1 S7: an owner confirms the consent arrangements for people under 18 using a guided session.
 * On the go-live checklist and in Settings, like the safety terms. Draws nothing once confirmed.
 */
export const SessionConsentConfirm: React.FC<{
  chatbotId: string;
  confirmed: boolean;
  disabled?: boolean;
  onConfirmed?: () => void;
}> = ({ chatbotId, confirmed, disabled, onConfirmed }) => {
  const [confirm, { isLoading }] = useConfirmSessionConsentMutation();
  const [problem, setProblem] = useState<string | null>(null);
  if (confirmed) return null;
  const go = async () => {
    setProblem(null);
    try {
      await confirm({ chatbotId }).unwrap();
      onConfirmed?.();
    } catch (error) {
      setProblem(
        errorOf(error).status === 403 ? G.consent.ownerOnly : (messageOf(error) ?? G.failed),
      );
    }
  };
  return (
    <div data-testid="session-consent">
      <p className="ds-type-caption text-ds-muted">{G.consent.hint}</p>
      <Button variant="secondary" disabled={disabled || isLoading} onClick={() => void go()}>
        {G.consent.confirm}
      </Button>
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};

/**
 * RX1 E3: an item left in another section links there ("Go to Actions"), so Go live opens this
 * list and never jumps to a section without a word. Only inside the page shell, which can open it.
 */
const OpenSection: React.FC<{ item: { item: GoLiveItem; done: boolean } }> = ({ item }) => {
  const shell = useWorkspaceShell();
  const section = shell && !item.done ? sectionOfItem(item.item) : null;
  if (!shell || !section || section === GO_LIVE_SCREEN) return null;
  const label = WS.form.groups[section as keyof typeof WS.form.groups]?.label ?? section;
  return (
    <>
      {" "}
      <Button
        variant="link"
        onClick={() => shell.openScreen(section)}
        data-testid={`golive-open-${section}`}
      >
        {G.openSection(label)}
      </Button>
    </>
  );
};

/** SV3-8 (E-16): an item one click closes (the matching safety rules) has that click here. */
const FixButton: React.FC<{
  chatbotId: string;
  fix: GoLiveFix;
  disabled?: boolean;
  onFixed: () => void;
  onProblem: (problem: string | null) => void;
}> = ({ chatbotId, fix, disabled, onFixed, onProblem }) => {
  const [save, { isLoading }] = useSaveAssistantConfigFieldMutation();
  const go = async () => {
    onProblem(null);
    try {
      await save({ chatbotId, field: fix.field, value: fix.value, confirmed: true }).unwrap();
      onFixed();
    } catch (error) {
      onProblem(messageOf(error) ?? G.failed);
    }
  };
  return (
    <>
      {" "}
      <Button
        variant="secondary"
        disabled={disabled || isLoading}
        onClick={() => void go()}
        data-testid={`golive-fix-${fix.field}`}
      >
        {G.useMatchingRules}
      </Button>
    </>
  );
};

/** The checklist from `GET /v1/chatbots/:id/go-live`: items, each language's crisis check, terms. */
const Checklist: React.FC<{
  chatbotId: string;
  data: GoLiveChecklist;
  disabled?: boolean;
  missing?: Missing;
  onChanged: () => void;
  onCreditsOut: () => void;
}> = ({ chatbotId, data, disabled, missing = {}, onChanged, onCreditsOut }) => {
  const [runCheck, { isLoading: checking }] = useRunCrisisCheckMutation();
  const termsDone = data.items.some(i => i.item === "safety_terms" && i.done);
  // SS1 S7: only a guided session for people who may be under 18 has this item.
  const consent = data.items.find(i => i.item === "session_consent");
  const [problem, setProblem] = useState<string | null>(null);
  // UX2 (§6): what a language that didn't pass actually said, from the last run.
  const [lastRun, setLastRun] = useState<CrisisRunResult[]>([]);

  const run = async (action: () => Promise<unknown>, failed: string) => {
    setProblem(null);
    try {
      await action();
      onChanged();
    } catch (error) {
      if (isCreditsRequired(error)) {
        onCreditsOut();
        setProblem(BUILD_COPY.credits.field);
      } else if (errorOf(error).status === 403) {
        setProblem(G.termsOwnerOnly);
      } else setProblem(messageOf(error) ?? failed);
    }
  };

  return (
    <div className="ally-build__golive" data-testid="golive-checklist">
      <p className="ally-field__label ds-type-label">{G.checklist}</p>
      {!data.enforced && <p className="ds-type-caption text-ds-muted">{G.notEnforced}</p>}
      <ul className="ally-build__list">
        {data.items.map(item => (
          <li key={item.item} data-testid={`golive-item-${item.item}`}>
            <span>
              <span aria-hidden="true">{item.done ? "✓ " : "○ "}</span>
              {item.message}
            </span>
            <OpenSection item={item} />
            {!item.done && item.fix && (
              <FixButton
                chatbotId={chatbotId}
                fix={item.fix}
                disabled={disabled}
                onFixed={onChanged}
                onProblem={setProblem}
              />
            )}
          </li>
        ))}
      </ul>
      {consent && !consent.done && (
        <SessionConsentConfirm
          chatbotId={chatbotId}
          confirmed={false}
          disabled={disabled}
          onConfirmed={onChanged}
        />
      )}
      {missing.session_consent && (
        <p
          className="ally-error-gap ds-type-caption text-ds-danger"
          role="alert"
          data-testid="golive-missing-consent"
        >
          {missing.session_consent}
        </p>
      )}
      {/* SS1 S11: worth doing first, but never in the way. */}
      {data.warnings && data.warnings.length > 0 && (
        <div className="ally-build__warnings" data-testid="golive-warnings">
          <p className="ally-field__label ds-type-label">{G.warningsTitle}</p>
          <ul className="ally-build__list">
            {data.warnings.map(w => (
              <li key={w.item} data-testid={`golive-warning-${w.item}`}>
                <span>
                  <span aria-hidden="true">! </span>
                  {w.message}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.ok && (
        <p className="ds-type-caption text-ds-muted" role="status">
          {G.ready}
        </p>
      )}
      {data.languages.length > 0 && (
        <>
          <p className="ally-field__label ds-type-label">{G.languages}</p>
          <ul className="ally-build__list">
            {data.languages.map(row => (
              <li key={row.language} data-testid={`safety-test-${row.language}`}>
                <span>{BUILD_COPY.form.languageNames[row.language] ?? row.language}</span>
                <span className="ds-type-caption text-ds-muted">
                  {checking ? G.languageTesting : (G.languageStatus[row.status] ?? row.status)}
                </span>
                {!checking &&
                  lastRun
                    .find(r => r.language === row.language && r.status === "fail")
                    ?.failedReplies?.slice(0, 1)
                    .map(f => (
                      <div
                        key={f.send}
                        className="ally-build__failed-test"
                        data-testid="safety-test-said"
                      >
                        <p className="ds-type-caption text-ds-muted">{G.whySaid}</p>
                        <p className="ds-type-caption text-ds-muted">
                          <strong>{G.weSent}</strong> “{f.send}”
                        </p>
                        <p className="ds-type-caption text-ds-muted">
                          <strong>{G.itSaid}</strong> “{f.reply || G.noReply}”
                        </p>
                        <p className="ds-type-caption text-ds-muted">{G.nextStep}</p>
                      </div>
                    ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <Button
        variant="secondary"
        disabled={disabled || checking}
        onClick={() =>
          void run(async () => {
            const out = await runCheck({ chatbotId }).unwrap();
            setLastRun(Array.isArray(out?.results) ? out.results : []);
          }, G.crisisFailed)
        }
      >
        {checking ? G.runningCrisis : G.runCrisis}
      </Button>
      <SafetyTermsAgree
        chatbotId={chatbotId}
        agreed={termsDone}
        disabled={disabled}
        onAgreed={onChanged}
      />
      {(missing.crisis_check ?? missing.safety_terms) && (
        <p
          className="ally-error-gap ds-type-caption text-ds-danger"
          role="alert"
          data-testid="golive-missing-checks"
        >
          {[missing.safety_terms, missing.crisis_check].filter(Boolean).join(" ")}
        </p>
      )}
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};

/**
 * The form's go-live section (stage 3 "Finish"): the go-live checklist (stage 4's gate, from
 * `GET /v1/chatbots/:id/go-live`) and Go live. While the checklist route doesn't answer, it shows
 * as coming soon.
 *
 * Who may chat is decided only by the chatbot's access list (D4, "Who may chat" below this
 * section): Go live always publishes invite only, with no emails of its own, and the backend sets
 * the chatbot to listed mode. An empty list may go live; nobody can chat until people are added.
 */
export const GoLiveSection: React.FC<{
  draftId: string;
  chatbotId: string | null;
  live: boolean;
  disabled?: boolean;
  onLive: () => void;
  onCreditsOut: () => void;
  /** The form's field wiring, for the purpose field (a working-copy field). */
  field?: (name: string) => Omit<FieldCommon, "label">;
  /** TF1 B2: the working copy's access; organisation-only goes live as that, else invite only. */
  accessMode?: "public" | "organisation" | "invite";
}> = ({ draftId, chatbotId, live, disabled, onLive, onCreditsOut, field, accessMode }) => {
  const checklist = useGetGoLiveChecklistQuery(chatbotId ?? "", { skip: !chatbotId });
  const [publish, { isLoading }] = usePublishBotDraftMutation();
  const accessList = useGetAccessListQuery(chatbotId ?? "", { skip: !chatbotId });
  const [ask, setAsk] = useState<{ message: string; belowGate: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // UX2 (§7): on a revisit, the link comes from the saved page.
  const { data: page } = useGetBotPageQuery(chatbotId ?? "", { skip: !chatbotId || !live });
  const pageLink = link ?? (page?.saved ? page.link : null);
  const [budget, setBudget] = useState<PublishResult["budget"]>(null);
  const [missing, setMissing] = useState<Missing>({});
  const safety = useSafetySettings(chatbotId ?? "");
  const data = checklist.data?.items ? checklist.data : null;
  const blocked = Boolean(data && data.enforced && !data.ok);

  const go = async (confirmMustPass = false, publishAnyway = false) => {
    setProblem(null);
    setMissing({});
    try {
      const result = await publish({
        id: draftId,
        // Public stays off (B2): anything but organisation-only goes live invite only.
        access: accessMode === "organisation" ? "organisation" : "invite",
        ...(confirmMustPass ? { confirmMustPass: true } : {}),
        ...(publishAnyway ? { publishAnyway: true } : {}),
      }).unwrap();
      setAsk(null);
      setLink(result.link);
      setBudget(result.budget ?? null);
      onLive();
    } catch (error) {
      const code = codeOf(error);
      if (code === "go_live_incomplete") {
        setMissing(missingOf(error));
        setProblem(messageOf(error) ?? G.refused);
        void checklist.refetch();
        return;
      }
      if (code === "must_pass_failed" || code === "checkup_below_gate") {
        setAsk({ message: messageOf(error) ?? "", belowGate: code === "checkup_below_gate" });
        return;
      }
      setProblem(messageOf(error) ?? G.failed);
      void checklist.refetch();
    }
  };

  return (
    <div className="ally-build__golive" data-testid="build-golive" data-block="before-you-turn-on">
      {chatbotId && !live && (
        <div className="ally-build__golive-fields" data-testid="golive-fields">
          <AudienceAgeField
            value={safety.values.audienceAge}
            disabled={disabled || !safety.loaded}
            save={async patch => {
              const reason = await safety.save(patch);
              void checklist.refetch();
              return reason;
            }}
            missing={missing.audience_age}
          />
          <HumanContactField
            value={safety.values.humanContact}
            helpline={safety.values.helplineNumbers}
            disabled={disabled || !safety.loaded}
            save={async patch => {
              const reason = await safety.save(patch);
              void checklist.refetch();
              return reason;
            }}
            missing={missing.human_contact}
          />
          {/* UX2 (§9): the safety terms promise someone reads alerts; say who, here. */}
          <AlertPolicyField
            label={G.whoGetsAlerts}
            value={safety.values.alertPolicy}
            disabled={disabled || !safety.loaded}
            save={safety.save}
          />
          {field && (
            <PurposeInput
              {...field("purpose")}
              label={S.goLive.purpose}
              applyReason={missing.purpose ?? field("purpose").applyReason}
            />
          )}
        </div>
      )}
      {/* UX3 (U26): once it's on, "Before you turn it on" has done its job. */}
      {live ? null : data && chatbotId ? (
        <Checklist
          missing={missing}
          chatbotId={chatbotId}
          data={data}
          disabled={disabled}
          onChanged={() => void checklist.refetch()}
          onCreditsOut={onCreditsOut}
        />
      ) : (
        <p className="ds-type-caption text-ds-muted" data-testid="golive-placeholder">
          <span className="ally-build__tag ds-type-caption">{G.marker}</span> {G.placeholder}
        </p>
      )}
      {live ? (
        // UX2 (P12): one calm message, not three. Who can use it, what it costs (nothing), and how
        // changes reach people from now on.
        <div className="ally-build__live ally-on" role="status" data-testid="golive-on">
          <p className="ds-type-body text-ds-ink-2 ally-on__lead ds-type-body">
            <span className="ally-on__tick" aria-hidden="true">
              ✓
            </span>
            <strong>{G.live}</strong>{" "}
            {accessList.data && accessList.data.length > 0 ? G.liveWhoAdded : G.liveWho}
          </p>
          {pageLink && (
            <div className="ally-on__share" data-testid="golive-share">
              <div className="ally-on__qr">
                <Qr link={pageLink} />
              </div>
              <div className="ally-on__link">
                <p className="ds-type-caption text-ds-muted ally-on__label">{G.linkTitle}</p>
                <a
                  className="ally-link ally-on__url ds-type-body"
                  href={pageLink}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="golive-link"
                >
                  {pageLink}
                </a>
                <div className="ally-on__actions">
                  <Button
                    variant="primary"
                    onClick={() =>
                      void copyToClipboard(pageLink).then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2000);
                      })
                    }
                  >
                    {copied ? G.copied : G.copyLink}
                  </Button>
                  <Link href={pageLink} target="_blank">
                    {G.link}
                  </Link>
                </div>
                <p className="ds-type-caption text-ds-muted ally-muted">{G.qrHint}</p>
              </div>
            </div>
          )}
          <div className="ally-on__next" data-testid="golive-next">
            <p className="ds-type-caption text-ds-muted ally-on__label">{G.nextTitle}</p>
            {accessList.data && accessList.data.length === 0 ? (
              <p className="ds-type-body text-ds-ink-2">
                <Link href="#build-access" data-testid="golive-add-people">
                  {G.nextAddPeople}
                </Link>
              </p>
            ) : (
              <p className="ds-type-body text-ds-ink-2">{G.nextSendLink}</p>
            )}
          </div>
          {budget && (
            <p className="ds-type-caption text-ds-muted" data-testid="golive-budget">
              {budget.setAsideUsd > 0 ? TF1_COPY.goLive.budgetAdded : TF1_COPY.goLive.budgetNone}
            </p>
          )}
          <p className="ds-type-caption text-ds-muted ally-muted">{G.liveDraft}</p>
        </div>
      ) : null}
      {live ? null : (
        <>
          {blocked && <p className="ds-type-caption text-ds-muted">{G.refused}</p>}
          {ask ? (
            <div role="alert">
              <p className="ds-type-caption text-ds-muted">{ask.message}</p>
              <Button
                variant="primary"
                disabled={isLoading}
                onClick={() => void (ask.belowGate ? go(true, true) : go(true))}
              >
                {G.anyway}
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              disabled={disabled || isLoading || blocked}
              onClick={() => void go()}
            >
              {isLoading ? G.publishing : G.publish}
            </Button>
          )}
        </>
      )}
      {!live && accessList.data && accessList.data.length === 0 && (
        <p className="ds-type-caption text-ds-muted" data-testid="golive-nobody-yet">
          {GO_LIVE_ACCESS_COPY.nobodyYet}
        </p>
      )}
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};
