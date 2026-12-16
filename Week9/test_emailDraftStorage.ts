import assert from "node:assert/strict";
import {
  existsSync,
  readFileSync,
} from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import {
  approveDraft,
  claimDraftForConfirmedSending,
  claimDraftForSending,
  getDraft,
  getDraftForUser,
  markDraftSendFailed,
  markDraftSent,
  rejectDraft,
  requestDraftSendConfirmation,
  saveDraft,
  SEND_CONFIRMATION_TTL_MS,
  setDraftRecipient,
  type EmailDraftRecord,
} from "./emailDraftStorage.ts";

const productionDraftsFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.idx_email_drafts.json"
);
const productionHadExistingFile = existsSync(productionDraftsFile);
const productionOriginalContents = productionHadExistingFile
  ? readFileSync(productionDraftsFile)
  : undefined;
const testDirectory = mkdtempSync(path.join(tmpdir(), "idx-email-drafts-test-"));
const draftsFile = path.join(testDirectory, "drafts.json");
process.env.IDX_EMAIL_DRAFTS_FILE = draftsFile;

function draft(
  draftId: string,
  userId = "week11-test-user"
): EmailDraftRecord {
  return {
    draftId,
    userId,
    recipient: null,
    subject: "Test subject",
    body: "Test body",
    status: "pending_approval",
    createdAt: "2026-12-09T00:00:00.000Z",
  };
}

function expectError(action: () => unknown, message: string): void {
  assert.throws(action, new RegExp(message));
}

try {
  const first = draft(randomUUID());
  const second = draft(randomUUID());
  const otherUserDraft = draft(randomUUID(), "other-user");

  saveDraft(first);
  saveDraft(second);
  saveDraft(otherUserDraft);

  // 1. Save and retrieve by draftId.
  assert.deepEqual(getDraft(first.draftId), first);

  // 2. Retrieve succeeds for the owning user.
  assert.deepEqual(getDraftForUser(first.draftId, first.userId), first);

  // 3. Ownership mismatch returns null.
  assert.equal(getDraftForUser(first.draftId, "wrong-user"), null);

  // 4. Unknown draft ID returns null.
  assert.equal(getDraftForUser("missing-draft", first.userId), null);

  const beforeInvalidApproval = readFileSync(draftsFile, "utf8");

  // 5. Null recipient cannot be approved.
  expectError(
    () => approveDraft(first.draftId, first.userId),
    "recipient is required"
  );
  assert.equal(readFileSync(draftsFile, "utf8"), beforeInvalidApproval);
  assert.equal(getDraft(first.draftId)?.status, "pending_approval");

  // 6. Whitespace-only recipient is rejected.
  expectError(
    () => setDraftRecipient(first.draftId, first.userId, "   "),
    "Recipient must not be empty"
  );
  assert.equal(readFileSync(draftsFile, "utf8"), beforeInvalidApproval);

  // 7. Explicit recipient assignment succeeds for the owner.
  const withRecipient = setDraftRecipient(
    first.draftId,
    first.userId,
    "recipient@example.com"
  );
  assert.equal(withRecipient.recipient, "recipient@example.com");
  assert.equal(getDraft(first.draftId)?.recipient, "recipient@example.com");

  // 8. Approval succeeds only after recipient assignment.
  const approved = approveDraft(first.draftId, first.userId);
  assert.equal(approved.status, "approved");
  assert.equal(getDraft(first.draftId)?.status, "approved");

  // 9. Approved drafts cannot be approved again.
  expectError(
    () => approveDraft(first.draftId, first.userId),
    "Only pending drafts can be changed"
  );

  // 10. Rejection changes a pending draft to rejected.
  const rejected = rejectDraft(second.draftId, second.userId);
  assert.equal(rejected.status, "rejected");
  assert.equal(getDraft(second.draftId)?.status, "rejected");

  // 11. Rejected drafts cannot later be approved.
  expectError(
    () => approveDraft(second.draftId, second.userId),
    "Only pending drafts can be changed"
  );

  // 12. Approved drafts cannot be rejected.
  expectError(
    () => rejectDraft(first.draftId, first.userId),
    "Only pending drafts can be changed"
  );

  // 13. Ownership and preservation checks cover recipient and rejection updates.
  expectError(
    () => setDraftRecipient(otherUserDraft.draftId, first.userId, "x@example.com"),
    "Draft not found or not owned"
  );
  assert.deepEqual(getDraft(otherUserDraft.draftId), otherUserDraft);

  // 14. Approved drafts without recipients cannot be claimed.
  const missingRecipientId = randomUUID();
  saveDraft({ ...first, draftId: missingRecipientId, status: "approved" });
  expectError(
    () => claimDraftForSending(missingRecipientId, first.userId),
    "recipient is required"
  );
  assert.equal(getDraft(missingRecipientId)?.status, "approved");

  // 15. Ownership is required to claim a draft.
  const ownedClaimId = randomUUID();
  saveDraft({
    ...first,
    draftId: ownedClaimId,
    recipient: "recipient@example.com",
    status: "approved",
  });
  expectError(
    () => claimDraftForSending(ownedClaimId, "wrong-user"),
    "Draft not found or not owned"
  );
  assert.equal(getDraft(ownedClaimId)?.status, "approved");

  // 16. Pending, rejected, sending, and sent drafts cannot be claimed.
  const pendingId = randomUUID();
  const rejectedId = randomUUID();
  const sendingId = randomUUID();
  const sentId = randomUUID();
  saveDraft({ ...first, draftId: pendingId, recipient: "a@example.com" });
  saveDraft({
    ...first,
    draftId: rejectedId,
    recipient: "b@example.com",
    status: "rejected",
  });
  saveDraft({
    ...first,
    draftId: sendingId,
    recipient: "c@example.com",
    status: "sending",
  });
  saveDraft({
    ...first,
    draftId: sentId,
    recipient: "d@example.com",
    status: "sent",
  });
  for (const draftId of [pendingId, rejectedId, sendingId, sentId]) {
    expectError(
      () => claimDraftForSending(draftId, first.userId),
      "Only approved drafts can be claimed"
    );
  }

  // 17. Competing claims allow exactly one approved-to-sending transition.
  const concurrentId = randomUUID();
  saveDraft({
    ...first,
    draftId: concurrentId,
    recipient: "concurrent@example.com",
    status: "approved",
  });
  let claimSuccesses = 0;
  let claimFailures = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      assert.equal(claimDraftForSending(concurrentId, first.userId).status, "sending");
      claimSuccesses += 1;
    } catch {
      claimFailures += 1;
    }
  }
  assert.equal(claimSuccesses, 1);
  assert.equal(claimFailures, 1);
  assert.equal(getDraft(concurrentId)?.status, "sending");

  // 18b. A confirmed claim requires an owner, an approved draft, a recipient,
  // and a recent unused confirmation, and consumes that confirmation atomically.
  const confirmedId = randomUUID();
  saveDraft({
    ...first,
    draftId: confirmedId,
    recipient: "confirmed@example.com",
    status: "approved",
  });
  const confirmationTime = new Date("2026-12-13T12:00:00.000Z");
  requestDraftSendConfirmation(confirmedId, first.userId, confirmationTime);
  const confirmedClaim = claimDraftForConfirmedSending(
    confirmedId,
    first.userId,
    new Date("2026-12-13T12:01:00.000Z")
  );
  assert.equal(confirmedClaim.status, "sending");
  assert.ok(confirmedClaim.sendConfirmationUsedAt);
  expectError(
    () => claimDraftForConfirmedSending(confirmedId, first.userId),
    "Only approved drafts"
  );

  // 18c. Missing, expired, wrong-user, invalid-status, and missing-recipient
  // confirmations are rejected without changing the draft.
  const noConfirmationId = randomUUID();
  saveDraft({
    ...first,
    draftId: noConfirmationId,
    recipient: "none@example.com",
    status: "approved",
  });
  expectError(
    () => claimDraftForConfirmedSending(noConfirmationId, first.userId),
    "missing or expired"
  );
  const expiredConfirmationId = randomUUID();
  saveDraft({
    ...first,
    draftId: expiredConfirmationId,
    recipient: "expired@example.com",
    status: "approved",
  });
  requestDraftSendConfirmation(
    expiredConfirmationId,
    first.userId,
    new Date(Date.now() - SEND_CONFIRMATION_TTL_MS - 1)
  );
  expectError(
    () => claimDraftForConfirmedSending(expiredConfirmationId, first.userId),
    "missing or expired"
  );
  const wrongOwnerConfirmationId = randomUUID();
  saveDraft({
    ...first,
    draftId: wrongOwnerConfirmationId,
    recipient: "owner@example.com",
    status: "approved",
  });
  expectError(
    () => requestDraftSendConfirmation(wrongOwnerConfirmationId, "wrong-user"),
    "Draft not found or not owned"
  );
  const noRecipientConfirmationId = randomUUID();
  saveDraft({ ...first, draftId: noRecipientConfirmationId, status: "approved" });
  expectError(
    () => requestDraftSendConfirmation(noRecipientConfirmationId, first.userId),
    "recipient is required"
  );
  const rejectedConfirmationId = randomUUID();
  saveDraft({
    ...first,
    draftId: rejectedConfirmationId,
    recipient: "rejected@example.com",
    status: "rejected",
  });
  expectError(
    () => requestDraftSendConfirmation(rejectedConfirmationId, first.userId),
    "Only approved drafts"
  );

  // 18. A claimed draft can be completed with sentAt and messageId.
  const completedId = randomUUID();
  saveDraft({
    ...first,
    draftId: completedId,
    recipient: "sent@example.com",
    status: "approved",
  });
  claimDraftForSending(completedId, first.userId);
  const sentDraft = markDraftSent(
    completedId,
    first.userId,
    "message-123",
    1
  );
  assert.equal(sentDraft.status, "sent");
  assert.equal(sentDraft.messageId, "message-123");
  assert.equal(sentDraft.acceptedRecipientCount, 1);
  assert.match(sentDraft.sentAt ?? "", /^\d{4}-\d{2}-\d{2}T/);

  // 19. A failed delivery returns a claimed draft to approved.
  const recoveryId = randomUUID();
  saveDraft({
    ...first,
    draftId: recoveryId,
    recipient: "retry@example.com",
    status: "approved",
  });
  claimDraftForSending(recoveryId, first.userId);
  const recoveredDraft = markDraftSendFailed(recoveryId, first.userId);
  assert.equal(recoveredDraft.status, "approved");
  assert.equal(recoveredDraft.sentAt, undefined);
  assert.equal(recoveredDraft.messageId, undefined);
  assert.equal(claimDraftForSending(recoveryId, first.userId).status, "sending");

  // 19b. Failed confirmed delivery clears confirmation metadata and returns
  // the draft to approved for a fresh explicit confirmation.
  const confirmedRecoveryId = randomUUID();
  saveDraft({
    ...first,
    draftId: confirmedRecoveryId,
    recipient: "confirmed-retry@example.com",
    status: "approved",
  });
  requestDraftSendConfirmation(confirmedRecoveryId, first.userId);
  claimDraftForConfirmedSending(confirmedRecoveryId, first.userId);
  const confirmedRecovered = markDraftSendFailed(
    confirmedRecoveryId,
    first.userId
  );
  assert.equal(confirmedRecovered.status, "approved");
  assert.equal(confirmedRecovered.sendConfirmationRequestedAt, undefined);
  assert.equal(confirmedRecovered.sendConfirmationUsedAt, undefined);

  // 20. A sent draft cannot be claimed again.
  expectError(
    () => claimDraftForSending(completedId, first.userId),
    "Only approved drafts can be claimed"
  );

  console.log("PASS: all email draft approval and send-state tests.");
} finally {
  if (productionHadExistingFile && productionOriginalContents) {
    assert.deepEqual(readFileSync(productionDraftsFile), productionOriginalContents);
  } else {
    assert.equal(existsSync(productionDraftsFile), false);
  }
  delete process.env.IDX_EMAIL_DRAFTS_FILE;
  rmSync(testDirectory, { recursive: true, force: true });
}
