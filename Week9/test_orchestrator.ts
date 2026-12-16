
import assert from "node:assert/strict";
import {
  existsSync,
  readFileSync,
  rmSync,
  mkdtempSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import {
  orchestrate,
  type EmailDiagnosticEvent,
} from "./orchestrator.ts";
import type { AgentRegistry, EmailDraftResult } from "./agentRegistry.ts";
import {
  getDraft,
  requestDraftSendConfirmation,
  saveDraft,
  SEND_CONFIRMATION_TTL_MS,
} from "./emailDraftStorage.ts";

const productionDraftsFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.idx_email_drafts.json"
);
const productionHadExistingDrafts = existsSync(productionDraftsFile);
const productionOriginalDrafts = productionHadExistingDrafts
  ? readFileSync(productionDraftsFile)
  : undefined;
const testDirectory = mkdtempSync(path.join(tmpdir(), "idx-email-orchestrator-test-"));
const draftsFile = path.join(testDirectory, "drafts.json");
process.env.IDX_EMAIL_DRAFTS_FILE = draftsFile;

const testDraftId = randomUUID();
const mockEmailDraft: EmailDraftResult = {
  kind: "email_draft",
  status: "pending_approval",
  draftId: testDraftId,
  subject: "Test subject",
  body: "Test body",
};

const calls: string[] = [];
let deliveryCalls = 0;
let deliveryShouldFail = false;
const diagnosticEvents: EmailDiagnosticEvent[] = [];
const collectEmailDiagnostics = (event: EmailDiagnosticEvent): void => {
  diagnosticEvents.push(event);
};

const mockEmailDelivery = async (draft: Parameters<typeof mockDeliveryResult>[0]) => {
  deliveryCalls += 1;
  if (deliveryShouldFail) {
    throw new Error("smtp-secret-internal-error");
  }
  return mockDeliveryResult(draft);
};

function mockDeliveryResult(_draft: { draftId: string }) {
  return Promise.resolve({
    accepted: true as const,
    acceptedRecipientCount: 1,
    messageId: "mock-message-id",
  });
}

const mockAgents: AgentRegistry = {
  propertySearchAgent: async () => {
    calls.push("search");
    return "Mock property results";
  },

  marketStatsAgent: async () => {
    calls.push("market");
    return "Mock market report";
  },

  recommendationAgent: async () => {
    calls.push("recommend");
    return "Mock recommendations";
  },

  ragAgent: async () => {
    calls.push("knowledge");
    return "Mock knowledge context";
  },

  emailDraftAgent: async (content) => {
    calls.push("email");
    return {
      ...mockEmailDraft,
      body: `${mockEmailDraft.body}\n${content}`,
    };
  },
};

async function runTests() {
  try {
    calls.length = 0;
    assert.equal(
      await orchestrate("Find homes in Pasadena", "test-user", mockAgents),
      "Mock property results"
    );
    assert.deepEqual(calls, ["search"]);
    assert.equal(getDraft(testDraftId), null);

    calls.length = 0;
    assert.equal(
      await orchestrate("Show me market trends in Pasadena", "test-user", mockAgents),
      "Mock market report"
    );
    assert.deepEqual(calls, ["market"]);

    calls.length = 0;
    assert.equal(
      await orchestrate("Recommend similar properties", "test-user", mockAgents),
      "Mock recommendations"
    );
    assert.deepEqual(calls, ["recommend"]);

    calls.length = 0;
    assert.match(
      await orchestrate("What does DOM mean?", "test-user", mockAgents),
      /Mock knowledge context/
    );
    assert.deepEqual(calls, ["knowledge"]);

    calls.length = 0;
    assert.equal(
      await orchestrate(
        "Draft an email summarizing current market conditions in California",
        "email-test-user",
        mockAgents
      ),
      "Please specify a California city for the market statistics report."
    );
    assert.deepEqual(calls, []);
    assert.equal(getDraft(testDraftId), null);

    calls.length = 0;
    assert.equal(
      await orchestrate(
        "What are the current market trends in Irvine?",
        "test-user",
        mockAgents
      ),
      "Mock market report"
    );
    assert.deepEqual(calls, ["market"]);

    calls.length = 0;
    const mixed = await orchestrate(
      "Find affordable homes in Pasadena and tell me whether prices are rising",
      "test-user",
      mockAgents
    );
    assert.match(mixed, /Mock property results/);
    assert.match(mixed, /Mock market report/);
    assert.deepEqual(calls, ["search", "market"]);

    calls.length = 0;
    const email = (await orchestrate(
      "Draft an email explaining what DOM means",
      "email-test-user",
      mockAgents
    )) as EmailDraftResult;
    assert.deepEqual(email, {
      ...mockEmailDraft,
      body: `${mockEmailDraft.body}\nMock knowledge context`,
    });
    assert.deepEqual(calls, ["knowledge", "email"]);

    const savedDraft = getDraft(testDraftId);
    assert.ok(savedDraft);
    assert.equal(savedDraft.draftId, email.draftId);
    assert.equal(savedDraft.userId, "email-test-user");
    assert.equal(savedDraft.recipient, null);
    assert.equal(savedDraft.subject, email.subject);
    assert.equal(savedDraft.body, email.body);
    assert.equal(savedDraft.status, "pending_approval");
    assert.match(savedDraft?.createdAt ?? "", /^\d{4}-\d{2}-\d{2}T/);

    const actionDraftId = randomUUID();
    const actionDraft = {
      draftId: actionDraftId,
      userId: "action-user",
      recipient: null,
      subject: "Action subject",
      body: "Action body",
      status: "pending_approval" as const,
      createdAt: "2026-12-09T00:00:00.000Z",
    };
    const otherUserDraftId = randomUUID();
    saveDraft(actionDraft);
    saveDraft({ ...actionDraft, draftId: otherUserDraftId, userId: "other-user" });

    // View, set recipient, approve, and reject actions.
    const viewed = await orchestrate(
      `View draft ${actionDraftId}`,
      "action-user",
      mockAgents
    );
    assert.match(viewed, /Subject: Action subject/);
    assert.match(viewed, /Recipient: \(not provided\)/);
    assert.match(viewed, /Status: Pending approval/);
    assert.match(viewed, /Body:\nAction body/);

    assert.equal(
      await orchestrate(
        `Set recipient for draft ${actionDraftId} to recipient@example.com`,
        "action-user",
        mockAgents
      ),
      `Recipient saved for draft ${actionDraftId}. Status: Pending approval.`
    );
    assert.equal(getDraft(actionDraftId)?.recipient, "recipient@example.com");

    assert.equal(
      await orchestrate(`Approve draft ${actionDraftId}`, "action-user", mockAgents),
      `Draft ${actionDraftId} approved. It has not been sent.`
    );
    assert.equal(getDraft(actionDraftId)?.status, "approved");

    assert.match(
      await orchestrate(`Reject draft ${actionDraftId}`, "action-user", mockAgents),
      /couldn't perform that email action/
    );

    // Ownership protection, fallback-user rejection, invalid input, and rejected status.
    assert.equal(
      await orchestrate(`View draft ${otherUserDraftId}`, "action-user", mockAgents),
      "I couldn't find that email draft."
    );
    assert.match(
      await orchestrate(
        `Set recipient for draft ${otherUserDraftId} to stolen@example.com`,
        "action-user",
        mockAgents
      ),
      /couldn't perform that email action/
    );
    assert.equal(
      await orchestrate(`Approve draft ${actionDraftId}`, "openclaw-user", mockAgents),
      "I need your user session before I can manage an email draft."
    );
    assert.equal(
      await orchestrate(
        `Reject draft ${actionDraftId}`,
        undefined as unknown as string,
        mockAgents
      ),
      "I need your user session before I can manage an email draft."
    );
    assert.equal(
      await orchestrate("Approve draft", "action-user", mockAgents),
      "Please specify a valid email draft action and draft ID."
    );
    assert.equal(
      await orchestrate(
        `Set recipient for draft ${actionDraftId} to    `,
        "action-user",
        mockAgents
      ),
      "Please specify a valid email draft action and draft ID."
    );

    const rejectedDraftId = randomUUID();
    saveDraft({ ...actionDraft, draftId: rejectedDraftId });
    assert.equal(
      await orchestrate(`Reject draft ${rejectedDraftId}`, "action-user", mockAgents),
      `Draft ${rejectedDraftId} rejected. It has not been sent.`
    );
    assert.match(
      await orchestrate(`Approve draft ${rejectedDraftId}`, "action-user", mockAgents),
      /couldn't perform that email action/
    );

    // Sending requires two separate actions. The first action only creates a
    // short-lived confirmation and never invokes the delivery function.
    const sendDraftId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: sendDraftId,
      recipient: "send@example.com",
      status: "approved",
    });
    deliveryCalls = 0;
    deliveryShouldFail = false;
    assert.match(
      await orchestrate(
        `Send approved draft ${sendDraftId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      /No email has been sent/
    );
    assert.equal(deliveryCalls, 0);
    assert.equal(getDraft(sendDraftId)?.status, "approved");
    assert.ok(getDraft(sendDraftId)?.sendConfirmationRequestedAt);

    // Only confirmation invokes the mocked sender and marks the draft sent.
    diagnosticEvents.length = 0;
    assert.match(
      await orchestrate(
        `Confirm send draft ${sendDraftId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery,
        collectEmailDiagnostics
      ),
      /Email sent successfully/
    );
    assert.equal(deliveryCalls, 1);
    assert.equal(getDraft(sendDraftId)?.status, "sent");
    assert.equal(getDraft(sendDraftId)?.messageId, "mock-message-id");
    assert.equal(getDraft(sendDraftId)?.acceptedRecipientCount, 1);
    assert.deepEqual(
      diagnosticEvents.map((event) => event.stage),
      [
        "confirm_handler_entry",
        "send_claimed_draft_result",
        "mark_draft_sent_arguments",
        "storage_write_result",
        "storage_readback_result",
      ]
    );
    assert.equal(diagnosticEvents[1].messageIdPresent, true);
    assert.equal(diagnosticEvents[1].acceptedRecipientCount, 1);
    assert.equal(diagnosticEvents[4].sentAtPresent, true);
    assert.equal(diagnosticEvents[4].messageIdPresent, true);
    assert.equal(diagnosticEvents[4].acceptedRecipientCountPresent, true);
    for (const event of diagnosticEvents) {
      assert.equal("recipient" in event, false);
      assert.equal("body" in event, false);
      assert.equal("userId" in event, false);
      assert.equal("messageId" in event, false);
    }

    // Replay, missing confirmation, wrong user, missing recipient, rejected,
    // and already-sent drafts never reach the sender.
    assert.match(
      await orchestrate(
        `Confirm send draft ${sendDraftId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      /couldn't perform that email action/
    );
    const unconfirmedId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: unconfirmedId,
      recipient: "unconfirmed@example.com",
      status: "approved",
    });
    assert.match(
      await orchestrate(
        `Confirm send draft ${unconfirmedId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      /couldn't perform that email action/
    );
    const wrongUserId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: wrongUserId,
      recipient: "owner@example.com",
      status: "approved",
    });
    assert.match(
      await orchestrate(
        `Send approved draft ${wrongUserId}`,
        "other-user",
        mockAgents,
        mockEmailDelivery
      ),
      /couldn't perform that email action/
    );
    const noRecipientId = randomUUID();
    saveDraft({ ...actionDraft, draftId: noRecipientId, status: "approved" });
    assert.match(
      await orchestrate(
        `Send approved draft ${noRecipientId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      /couldn't perform that email action/
    );
    const rejectedSendId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: rejectedSendId,
      recipient: "rejected@example.com",
      status: "rejected",
    });
    assert.match(
      await orchestrate(
        `Send approved draft ${rejectedSendId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      /couldn't perform that email action/
    );

    // Expired confirmations are rejected without delivery.
    const expiredId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: expiredId,
      recipient: "expired@example.com",
      status: "approved",
    });
    requestDraftSendConfirmation(
      expiredId,
      "action-user",
      new Date(Date.now() - SEND_CONFIRMATION_TTL_MS - 1)
    );
    assert.match(
      await orchestrate(
        `Confirm send draft ${expiredId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      /couldn't perform that email action/
    );

    // A failed SMTP delivery recovers to approved and requires a new request.
    const failureId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: failureId,
      recipient: "failure@example.com",
      status: "approved",
    });
    await orchestrate(
      `Send approved draft ${failureId}`,
      "action-user",
      mockAgents,
      mockEmailDelivery
    );
    diagnosticEvents.length = 0;
    deliveryShouldFail = true;
    assert.equal(
      await orchestrate(
        `Confirm send draft ${failureId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery,
        collectEmailDiagnostics
      ),
      "Email delivery failed. The draft remains approved and must be confirmed again before retrying."
    );
    assert.equal(getDraft(failureId)?.status, "approved");
    assert.deepEqual(
      diagnosticEvents.map((event) => event.stage),
      ["confirm_handler_entry", "send_claimed_draft_failed"]
    );
    assert.equal(diagnosticEvents[1].error, "delivery_failed");
    deliveryShouldFail = false;

    // Concurrent confirmations can claim the draft only once.
    const concurrentSendId = randomUUID();
    saveDraft({
      ...actionDraft,
      draftId: concurrentSendId,
      recipient: "concurrent-send@example.com",
      status: "approved",
    });
    await orchestrate(
      `Send approved draft ${concurrentSendId}`,
      "action-user",
      mockAgents,
      mockEmailDelivery
    );
    deliveryCalls = 0;
    const concurrentResults = await Promise.all([
      orchestrate(
        `Confirm send draft ${concurrentSendId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
      orchestrate(
        `Confirm send draft ${concurrentSendId}`,
        "action-user",
        mockAgents,
        mockEmailDelivery
      ),
    ]);
    assert.equal(deliveryCalls, 1);
    assert.equal(concurrentResults.filter((result) => /Email sent successfully/.test(result)).length, 1);
    assert.equal(getDraft(concurrentSendId)?.status, "sent");

    console.log("All orchestrator tests passed, including email draft actions.");
  } finally {
    if (productionHadExistingDrafts && productionOriginalDrafts) {
      assert.deepEqual(readFileSync(productionDraftsFile), productionOriginalDrafts);
    } else {
      assert.equal(existsSync(productionDraftsFile), false);
    }
    delete process.env.IDX_EMAIL_DRAFTS_FILE;
    rmSync(testDirectory, { recursive: true, force: true });
  }
}

runTests().catch((error) => {
  console.error("Orchestrator tests failed:", error);
  process.exitCode = 1;
});
