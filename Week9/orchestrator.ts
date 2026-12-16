
import { classifyIntent } from "./intentClassifier.ts";
import type {
  AgentRegistry,
  OrchestratorResult,
} from "./agentRegistry.ts";
import { sendClaimedDraft } from "./emailSender.ts";
import type { EmailDeliveryResult } from "./emailSender.ts";
import {
  createNewListingAlertDrafts,
  type NewListingAlertDependencies,
} from "./newListingAlerts.ts";
import {
  createWeeklyMarketReportDraft,
  type WeeklyMarketReportDependencies,
} from "./weeklyMarketReport.ts";
import {
  createPropertySummaryDraft,
  type PropertySummaryDependencies,
} from "./propertySummary.ts";
import {
  createRecommendationDigestDraft,
  type RecommendationDigestDependencies,
} from "./recommendationDigest.ts";
import {
  approveDraft,
  claimDraftForConfirmedSending,
  getDraftForUser,
  markDraftSendFailed,
  markDraftSent,
  requestDraftSendConfirmation,
  rejectDraft,
  saveDraft,
  setDraftRecipient,
  type EmailDraftRecord,
} from "./emailDraftStorage.ts";

const FALLBACK_USER_ID = "openclaw-user";
const CALIFORNIA_CITY_CLARIFICATION =
  "Please specify a California city for the market statistics report.";

function isCaliforniaStateMarketRequest(query: string): boolean {
  const text = query.toLowerCase();
  const hasMarketIntent =
    /\b(market|prices|pricing|trends|appreciation|median|average sale|days on market|comps)\b/.test(
      text
    );
  const namesCaliforniaAsLocation =
    /\b(?:in|for|across|throughout)\s+california\b/.test(text) ||
    /\bcalifornia(?:'s)?\s+(?:market|prices|pricing|trends)\b/.test(text);

  return hasMarketIntent && namesCaliforniaAsLocation;
}

function formatDraftStatus(status: string): string {
  return status === "pending_approval" ? "Pending approval" : status;
}

type EmailDelivery = (
  draft: EmailDraftRecord
) => Promise<EmailDeliveryResult>;

export interface EmailDiagnosticEvent {
  stage: string;
  draftId: string;
  messageIdPresent?: boolean;
  sentAtPresent?: boolean;
  acceptedRecipientCountPresent?: boolean;
  acceptedRecipientCount?: number | null;
  storageRecordPresent?: boolean;
  error?: string;
}

type EmailDiagnosticLogger = (event: EmailDiagnosticEvent) => void;

type NewListingAlertCreator = (
  userId: string,
  since: Date,
  dependencies?: NewListingAlertDependencies
) => Promise<EmailDraftRecord[]>;

type WeeklyMarketReportCreator = (
  userId: string,
  city: string,
  dependencies?: WeeklyMarketReportDependencies
) => Promise<EmailDraftRecord>;

type PropertySummaryCreator = (
  userId: string,
  listingId: string,
  dependencies?: PropertySummaryDependencies
) => Promise<EmailDraftRecord>;

type RecommendationDigestCreator = (
  userId: string,
  dependencies?: RecommendationDigestDependencies
) => Promise<EmailDraftRecord>;

function defaultEmailDiagnosticLogger(event: EmailDiagnosticEvent): void {
  if (process.env.IDX_EMAIL_DIAGNOSTICS === "1") {
    console.error(`[idx-email-diagnostic] ${JSON.stringify(event)}`);
  }
}

function emitEmailDiagnostic(
  logger: EmailDiagnosticLogger,
  event: EmailDiagnosticEvent
): void {
  try {
    logger(event);
  } catch {
    // Diagnostics must never affect email workflow behavior.
  }
}

async function handleEmailDraftAction(
  query: string,
  userId: string,
  emailDelivery: EmailDelivery,
  diagnosticLogger: EmailDiagnosticLogger,
  newListingAlertCreator: NewListingAlertCreator,
  weeklyMarketReportCreator: WeeklyMarketReportCreator,
  propertySummaryCreator: PropertySummaryCreator,
  recommendationDigestCreator: RecommendationDigestCreator
): Promise<string | null> {
  const input = query.trim();
  const actionLike = /^(view draft|set recipient for draft|approve draft|reject draft|send approved draft|confirm send draft|draft new listing alerts since|draft (?:a )?weekly market report for|draft property summary for listing|draft (?:a )?(?:personalized )?recommendation digest)\b/i.test(input);

  if (!actionLike) {
    return null;
  }

  if (!userId || userId === FALLBACK_USER_ID) {
    return "I need your user session before I can manage an email draft.";
  }

  const viewMatch = input.match(/^View draft\s+(\S+)$/i);
  const recipientMatch = input.match(
    /^Set recipient for draft\s+(\S+)\s+to\s+(.+)$/i
  );
  const approveMatch = input.match(/^Approve draft\s+(\S+)$/i);
  const rejectMatch = input.match(/^Reject draft\s+(\S+)$/i);
  const sendMatch = input.match(/^Send approved draft\s+(\S+)$/i);
  const confirmSendMatch = input.match(/^Confirm send draft\s+(\S+)$/i);
  const newListingAlertMatch = input.match(
    /^Draft new listing alerts since\s+(.+)$/i
  );
  const weeklyMarketReportMatch = input.match(
    /^Draft (?:a )?weekly market report for\s+(.+)$/i
  );
  const propertySummaryMatch = input.match(
    /^Draft property summary for listing\s+(\S+)$/i
  );
  const recommendationDigestMatch = input.match(
    /^Draft (?:a )?(?:personalized )?recommendation digest$/i
  );

  if (confirmSendMatch) {
    emitEmailDiagnostic(diagnosticLogger, {
      stage: "confirm_handler_entry",
      draftId: confirmSendMatch[1],
    });
  }

  try {
    if (viewMatch) {
      const draft = getDraftForUser(viewMatch[1], userId);

      if (!draft) {
        return "I couldn't find that email draft.";
      }

      return [
        `Draft ID: ${draft.draftId}`,
        `Subject: ${draft.subject}`,
        `Recipient: ${draft.recipient ?? "(not provided)"}`,
        `Status: ${formatDraftStatus(draft.status)}`,
        "",
        "Body:",
        draft.body,
      ].join("\n");
    }

    if (recipientMatch) {
      const draft = setDraftRecipient(
        recipientMatch[1],
        userId,
        recipientMatch[2]
      );
      return `Recipient saved for draft ${draft.draftId}. Status: ${formatDraftStatus(draft.status)}.`;
    }

    if (approveMatch) {
      const draft = approveDraft(approveMatch[1], userId);
      return `Draft ${draft.draftId} approved. It has not been sent.`;
    }

    if (rejectMatch) {
      const draft = rejectDraft(rejectMatch[1], userId);
      return `Draft ${draft.draftId} rejected. It has not been sent.`;
    }

    if (sendMatch) {
      const draft = requestDraftSendConfirmation(sendMatch[1], userId);
      return `Sending draft ${draft.draftId} requires confirmation. Reply "Confirm send draft ${draft.draftId}" to continue. No email has been sent.`;
    }

    if (newListingAlertMatch) {
      const since = new Date(newListingAlertMatch[1]);
      const drafts = await newListingAlertCreator(userId, since);

      if (drafts.length === 0) {
        return "No new matching listings were found. No email draft was created.";
      }

      return [
        `Created ${drafts.length} pending new-listing email draft${drafts.length === 1 ? "" : "s"}.`,
        `Draft IDs: ${drafts.map((draft) => draft.draftId).join(", ")}`,
        "No email has been sent. Review each draft, set a recipient, approve it, and confirm sending explicitly.",
      ].join("\n");
    }

    if (weeklyMarketReportMatch) {
      const draft = await weeklyMarketReportCreator(
        userId,
        weeklyMarketReportMatch[1]
      );
      return [
        `Created pending weekly market report draft ${draft.draftId} for ${weeklyMarketReportMatch[1].trim()}.`,
        "No email has been sent. Review the draft, set a recipient, approve it, and confirm sending explicitly.",
      ].join("\n");
    }

    if (propertySummaryMatch) {
      const draft = await propertySummaryCreator(
        userId,
        propertySummaryMatch[1]
      );
      return [
        `Created pending property-summary draft ${draft.draftId}.`,
        "No email has been sent. Review the draft, set a recipient, approve it, and confirm sending explicitly.",
      ].join("\n");
    }

    if (recommendationDigestMatch) {
      const draft = await recommendationDigestCreator(userId);
      return [
        `Created pending recommendation digest draft ${draft.draftId}.`,
        "No email has been sent. Review the draft, set a recipient, approve it, and confirm sending explicitly.",
      ].join("\n");
    }

    if (confirmSendMatch) {
      let claimedDraft: EmailDraftRecord;
      try {
        claimedDraft = claimDraftForConfirmedSending(
          confirmSendMatch[1],
          userId
        );
      } catch {
        emitEmailDiagnostic(diagnosticLogger, {
          stage: "confirmed_claim_failed",
          draftId: confirmSendMatch[1],
          error: "claim_failed",
        });
        throw new Error("confirmed claim failed");
      }

      let delivery: EmailDeliveryResult;
      try {
        delivery = await emailDelivery(claimedDraft);
      } catch {
        emitEmailDiagnostic(diagnosticLogger, {
          stage: "send_claimed_draft_failed",
          draftId: confirmSendMatch[1],
          error: "delivery_failed",
        });
        try {
          markDraftSendFailed(confirmSendMatch[1], userId);
        } catch {
          // Keep the user-facing result sanitized if recovery also fails.
        }
        return "Email delivery failed. The draft remains approved and must be confirmed again before retrying.";
      }

      emitEmailDiagnostic(diagnosticLogger, {
        stage: "send_claimed_draft_result",
        draftId: confirmSendMatch[1],
        messageIdPresent: Boolean(delivery.messageId),
        acceptedRecipientCountPresent:
          delivery.acceptedRecipientCount !== null &&
          delivery.acceptedRecipientCount !== undefined,
        acceptedRecipientCount: delivery.acceptedRecipientCount,
      });

      emitEmailDiagnostic(diagnosticLogger, {
        stage: "mark_draft_sent_arguments",
        draftId: confirmSendMatch[1],
        messageIdPresent: Boolean(delivery.messageId),
        acceptedRecipientCountPresent:
          delivery.acceptedRecipientCount !== null &&
          delivery.acceptedRecipientCount !== undefined,
        acceptedRecipientCount: delivery.acceptedRecipientCount,
      });

      try {
        const sentDraft = markDraftSent(
          confirmSendMatch[1],
          userId,
          delivery.messageId ?? undefined,
          delivery.acceptedRecipientCount ?? undefined
        );
        emitEmailDiagnostic(diagnosticLogger, {
          stage: "storage_write_result",
          draftId: confirmSendMatch[1],
          messageIdPresent: Boolean(sentDraft.messageId),
          sentAtPresent: Boolean(sentDraft.sentAt),
          acceptedRecipientCountPresent:
            sentDraft.acceptedRecipientCount !== undefined,
          acceptedRecipientCount: sentDraft.acceptedRecipientCount,
        });

        const storedDraft = getDraftForUser(confirmSendMatch[1], userId);
        emitEmailDiagnostic(diagnosticLogger, {
          stage: "storage_readback_result",
          draftId: confirmSendMatch[1],
          storageRecordPresent: storedDraft !== null,
          messageIdPresent: Boolean(storedDraft?.messageId),
          sentAtPresent: Boolean(storedDraft?.sentAt),
          acceptedRecipientCountPresent:
            storedDraft?.acceptedRecipientCount !== undefined,
          acceptedRecipientCount: storedDraft?.acceptedRecipientCount,
        });
        return `Email sent successfully for draft ${sentDraft.draftId}${delivery.messageId ? ` (message ID: ${delivery.messageId})` : ""}.`;
      } catch {
        emitEmailDiagnostic(diagnosticLogger, {
          stage: "storage_write_failed",
          draftId: confirmSendMatch[1],
          error: "storage_write_failed",
        });
        return "The email transport accepted the message, but the draft status could not be updated. Do not retry automatically.";
      }
    }
  } catch {
    return "I couldn't perform that email action. The draft may not exist, may not belong to you, may not be approved, may have an invalid recipient, or may require a recent confirmation.";
  }

  return "Please specify a valid email draft action and draft ID.";
}

export async function orchestrate(
  query: string,
  userId: string,
  agents: AgentRegistry,
  emailDelivery: EmailDelivery = sendClaimedDraft,
  diagnosticLogger: EmailDiagnosticLogger = defaultEmailDiagnosticLogger,
  newListingAlertCreator: NewListingAlertCreator = createNewListingAlertDrafts,
  weeklyMarketReportCreator: WeeklyMarketReportCreator = createWeeklyMarketReportDraft,
  propertySummaryCreator: PropertySummaryCreator = createPropertySummaryDraft,
  recommendationDigestCreator: RecommendationDigestCreator = createRecommendationDigestDraft
): Promise<OrchestratorResult> {
  const emailDraftAction = await handleEmailDraftAction(
    query,
    userId,
    emailDelivery,
    diagnosticLogger,
    newListingAlertCreator,
    weeklyMarketReportCreator,
    propertySummaryCreator,
    recommendationDigestCreator
  );

  if (emailDraftAction !== null) {
    return emailDraftAction;
  }

  if (isCaliforniaStateMarketRequest(query)) {
    return CALIFORNIA_CITY_CLARIFICATION;
  }

  const intent = classifyIntent(query);
  let response: string;

  switch (intent) {
    case "search":
      response = await agents.propertySearchAgent(query, userId);
      break;

    case "market":
      response = await agents.marketStatsAgent(query);
      break;

    case "recommend":
      response = await agents.recommendationAgent(userId);
      break;

    case "knowledge":
      response = await agents.ragAgent(query);
      break;

    case "mixed": {
      const [propertyResults, marketResults] = await Promise.all([
        agents.propertySearchAgent(query, userId),
        agents.marketStatsAgent(query),
      ]);

      response = [
        "PROPERTY SEARCH RESULTS",
        propertyResults,
        "",
        "MARKET STATISTICS",
        marketResults,
      ].join("\n");
      break;
    }
  }

  // Draft an email when the user explicitly requests one.
  if (/\b(email|draft an email|write an email)\b/i.test(query)) {
    const emailResult = await agents.emailDraftAgent(response);

    if (typeof emailResult !== "string") {
      saveDraft({
        ...emailResult,
        userId,
        recipient: null,
        status: "pending_approval",
        createdAt: new Date().toISOString(),
      });
    }

    return emailResult;
  }

  return response;
}
