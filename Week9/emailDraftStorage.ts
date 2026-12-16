import {
  existsSync,
  closeSync,
  readFileSync,
  renameSync,
  openSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

export type EmailDraftStatus =
  | "pending_approval"
  | "approved"
  | "rejected"
  | "sending"
  | "sent";

export interface EmailDraftRecord {
  draftId: string;
  userId: string;
  recipient: string | null;
  subject: string;
  body: string;
  status: EmailDraftStatus;
  createdAt: string;
  sendConfirmationRequestedAt?: string;
  sendConfirmationUsedAt?: string;
  sentAt?: string;
  messageId?: string;
  /** Count only; accepted recipient addresses are never persisted. */
  acceptedRecipientCount?: number;
  /** Internal idempotency key for generated alert drafts. */
  alertKey?: string;
}

export const SEND_CONFIRMATION_TTL_MS = 5 * 60 * 1000;

const DEFAULT_DRAFTS_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.idx_email_drafts.json"
);

function getDraftsFile(): string {
  return process.env.IDX_EMAIL_DRAFTS_FILE?.trim() || DEFAULT_DRAFTS_FILE;
}

function getDraftsLockFile(): string {
  return `${getDraftsFile()}.lock`;
}

function loadDrafts(): Record<string, EmailDraftRecord> {
  const draftsFile = getDraftsFile();

  if (!existsSync(draftsFile)) {
    return {};
  }

  return JSON.parse(readFileSync(draftsFile, "utf8")) as Record<
    string,
    EmailDraftRecord
  >;
}

function saveDrafts(drafts: Record<string, EmailDraftRecord>): void {
  const draftsFile = getDraftsFile();
  const temporaryFile = `${draftsFile}.${randomUUID()}.tmp`;

  writeFileSync(temporaryFile, JSON.stringify(drafts, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });

  renameSync(temporaryFile, draftsFile);
}

function withDraftLock<T>(operation: () => T): T {
  let lockFile: number | undefined;

  try {
    lockFile = openSync(getDraftsLockFile(), "wx", 0o600);
    return operation();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error("Draft storage is busy. Please try again.");
    }

    throw error;
  } finally {
    if (lockFile !== undefined) {
      closeSync(lockFile);
      unlinkSync(getDraftsLockFile());
    }
  }
}

export function saveDraft(draft: EmailDraftRecord): void {
  if (!draft.draftId) {
    throw new Error("Draft ID is required.");
  }

  const drafts = loadDrafts();
  drafts[draft.draftId] = draft;
  saveDrafts(drafts);
}

export function saveDraftIfAbsent(draft: EmailDraftRecord): boolean {
  if (!draft.draftId) {
    throw new Error("Draft ID is required.");
  }

  if (!draft.alertKey) {
    throw new Error("Alert key is required.");
  }

  return withDraftLock(() => {
    const drafts = loadDrafts();
    const alreadySaved = Object.values(drafts).some(
      (existingDraft) => existingDraft.alertKey === draft.alertKey
    );

    if (alreadySaved) {
      return false;
    }

    drafts[draft.draftId] = draft;
    saveDrafts(drafts);
    return true;
  });
}

export function getDraft(draftId: string): EmailDraftRecord | null {
  return loadDrafts()[draftId] ?? null;
}

export function getDraftForUser(
  draftId: string,
  userId: string
): EmailDraftRecord | null {
  const draft = getDraft(draftId);

  if (!draft || draft.userId !== userId) {
    return null;
  }

  return draft;
}

function loadOwnedDraft(
  draftId: string,
  userId: string
): {
  drafts: Record<string, EmailDraftRecord>;
  draft: EmailDraftRecord;
} {
  const drafts = loadDrafts();
  const draft = drafts[draftId];

  if (!draft || draft.userId !== userId) {
    throw new Error("Draft not found or not owned by this user.");
  }

  return { drafts, draft };
}

function loadOwnedPendingDraft(
  draftId: string,
  userId: string
): {
  drafts: Record<string, EmailDraftRecord>;
  draft: EmailDraftRecord;
} {
  const result = loadOwnedDraft(draftId, userId);

  if (result.draft.status !== "pending_approval") {
    throw new Error("Only pending drafts can be changed.");
  }

  return result;
}

export function setDraftRecipient(
  draftId: string,
  userId: string,
  recipient: string
): EmailDraftRecord {
  if (!recipient.trim()) {
    throw new Error("Recipient must not be empty.");
  }

  const { drafts, draft } = loadOwnedPendingDraft(draftId, userId);
  const updatedDraft = {
    ...draft,
    recipient: recipient.trim(),
  };

  drafts[draftId] = updatedDraft;
  saveDrafts(drafts);

  return updatedDraft;
}

export function approveDraft(
  draftId: string,
  userId: string
): EmailDraftRecord {
  const { drafts, draft } = loadOwnedPendingDraft(draftId, userId);

  if (!draft.recipient?.trim()) {
    throw new Error("A recipient is required before approving a draft.");
  }

  const updatedDraft = {
    ...draft,
    status: "approved" as const,
  };

  drafts[draftId] = updatedDraft;
  saveDrafts(drafts);

  return updatedDraft;
}

export function rejectDraft(
  draftId: string,
  userId: string
): EmailDraftRecord {
  const { drafts, draft } = loadOwnedPendingDraft(draftId, userId);
  const updatedDraft = {
    ...draft,
    status: "rejected" as const,
  };

  drafts[draftId] = updatedDraft;
  saveDrafts(drafts);

  return updatedDraft;
}

export function claimDraftForSending(
  draftId: string,
  userId: string
): EmailDraftRecord {
  return withDraftLock(() => {
    const { drafts, draft } = loadOwnedDraft(draftId, userId);

    if (draft.status !== "approved") {
      throw new Error("Only approved drafts can be claimed for sending.");
    }

    if (!draft.recipient?.trim()) {
      throw new Error("A recipient is required before sending a draft.");
    }

    const claimedDraft = {
      ...draft,
      status: "sending" as const,
    };

    drafts[draftId] = claimedDraft;
    saveDrafts(drafts);

    return claimedDraft;
  });
}

export function requestDraftSendConfirmation(
  draftId: string,
  userId: string,
  now = new Date()
): EmailDraftRecord {
  return withDraftLock(() => {
    const { drafts, draft } = loadOwnedDraft(draftId, userId);

    if (draft.status !== "approved") {
      throw new Error("Only approved drafts can request sending.");
    }

    if (!draft.recipient?.trim()) {
      throw new Error("A recipient is required before requesting sending.");
    }

    const requestedDraft = {
      ...draft,
      sendConfirmationRequestedAt: now.toISOString(),
      sendConfirmationUsedAt: undefined,
    };

    drafts[draftId] = requestedDraft;
    saveDrafts(drafts);
    return requestedDraft;
  });
}

export function claimDraftForConfirmedSending(
  draftId: string,
  userId: string,
  now = new Date()
): EmailDraftRecord {
  return withDraftLock(() => {
    const { drafts, draft } = loadOwnedDraft(draftId, userId);

    if (draft.status !== "approved") {
      throw new Error("Only approved drafts can be confirmed for sending.");
    }

    if (!draft.recipient?.trim()) {
      throw new Error("A recipient is required before sending a draft.");
    }

    if (draft.sendConfirmationUsedAt) {
      throw new Error("The send confirmation has already been used.");
    }

    const requestedAt = draft.sendConfirmationRequestedAt
      ? Date.parse(draft.sendConfirmationRequestedAt)
      : Number.NaN;
    const age = now.getTime() - requestedAt;

    if (!Number.isFinite(requestedAt) || age < 0 || age > SEND_CONFIRMATION_TTL_MS) {
      throw new Error("The send confirmation is missing or expired.");
    }

    const claimedDraft = {
      ...draft,
      status: "sending" as const,
      sendConfirmationUsedAt: now.toISOString(),
    };

    drafts[draftId] = claimedDraft;
    saveDrafts(drafts);
    return claimedDraft;
  });
}

export function markDraftSent(
  draftId: string,
  userId: string,
  messageId?: string,
  acceptedRecipientCount?: number
): EmailDraftRecord {
  return withDraftLock(() => {
    const { drafts, draft } = loadOwnedDraft(draftId, userId);

    if (draft.status !== "sending") {
      throw new Error("Only a sending draft can be marked as sent.");
    }

    const sentDraft = {
      ...draft,
      status: "sent" as const,
      sentAt: new Date().toISOString(),
      ...(messageId ? { messageId } : {}),
      ...(acceptedRecipientCount !== undefined
        ? { acceptedRecipientCount }
        : {}),
    };

    drafts[draftId] = sentDraft;
    saveDrafts(drafts);

    return sentDraft;
  });
}

export function markDraftSendFailed(
  draftId: string,
  userId: string
): EmailDraftRecord {
  return withDraftLock(() => {
    const { drafts, draft } = loadOwnedDraft(draftId, userId);

    if (draft.status !== "sending") {
      throw new Error("Only a sending draft can be recovered.");
    }

    const {
      sendConfirmationRequestedAt: _sendConfirmationRequestedAt,
      sendConfirmationUsedAt: _sendConfirmationUsedAt,
      sentAt: _sentAt,
      messageId: _messageId,
      ...draftWithoutSendMetadata
    } = draft;
    const recoveredDraft = {
      ...draftWithoutSendMetadata,
      status: "approved" as const,
    };

    drafts[draftId] = recoveredDraft;
    saveDrafts(drafts);

    return recoveredDraft;
  });
}
