import assert from "node:assert/strict";
import type { EmailDraftRecord } from "./emailDraftStorage.ts";
import { sendClaimedDraft } from "./emailSender.ts";

const environmentKeys = [
  "EMAIL_HOST",
  "EMAIL_PORT",
  "EMAIL_USER",
  "EMAIL_PASSWORD",
  "EMAIL_FROM",
] as const;

function configureFakeSmtp(): void {
  process.env.EMAIL_HOST = "smtp.test.invalid";
  process.env.EMAIL_PORT = "587";
  process.env.EMAIL_USER = "test-user";
  process.env.EMAIL_PASSWORD = "test-password";
  process.env.EMAIL_FROM = "sender@test.invalid";
}

function clearSmtpConfiguration(): void {
  for (const key of environmentKeys) {
    delete process.env[key];
  }
}

function draft(overrides: Partial<EmailDraftRecord> = {}): EmailDraftRecord {
  return {
    draftId: "sender-test-draft",
    userId: "sender-test-user",
    recipient: "recipient@test.invalid",
    subject: "Test subject",
    body: "Test body",
    status: "sending",
    createdAt: "2026-12-13T00:00:00.000Z",
    ...overrides,
  };
}

async function expectRejected(
  operation: () => Promise<unknown>,
  message: string
): Promise<void> {
  await assert.rejects(operation, new RegExp(message));
}

async function runTests(): Promise<void> {
  try {
    // Successful delivery uses only a mocked transport.
    configureFakeSmtp();
    let sentOptions: Record<string, string> | undefined;
    const success = await sendClaimedDraft(draft(), () => ({
      sendMail: async (options) => {
        sentOptions = options;
        return {
          accepted: ["recipient@test.invalid"],
          messageId: "mock-message-id",
        };
      },
    }));
    assert.deepEqual(success, {
      accepted: true,
      acceptedRecipientCount: 1,
      messageId: "mock-message-id",
    });

    // Missing optional SMTP response fields remain safe and are represented as
    // unavailable rather than fabricated.
    const missingResponseFields = await sendClaimedDraft(draft(), () => ({
      sendMail: async () => ({}),
    }));
    assert.deepEqual(missingResponseFields, {
      accepted: true,
      acceptedRecipientCount: null,
      messageId: null,
    });
    assert.deepEqual(sentOptions, {
      from: "sender@test.invalid",
      to: "recipient@test.invalid",
      subject: "Test subject",
      text: "Test body",
    });

    // Missing configuration is rejected before transport use.
    clearSmtpConfiguration();
    await expectRejected(
      () => sendClaimedDraft(draft(), () => {
        throw new Error("transport must not be created");
      }),
      "Email SMTP configuration is incomplete"
    );

    // Invalid draft state and content are rejected before transport use.
    configureFakeSmtp();
    await expectRejected(
      () => sendClaimedDraft(draft({ status: "approved" }), () => {
        throw new Error("transport must not be created");
      }),
      "Only a claimed draft can be sent"
    );
    await expectRejected(
      () => sendClaimedDraft(draft({ recipient: "   " }), () => {
        throw new Error("transport must not be created");
      }),
      "valid recipient is required"
    );
    await expectRejected(
      () => sendClaimedDraft(draft({ recipient: "not-an-email" }), () => {
        throw new Error("transport must not be created");
      }),
      "valid recipient is required"
    );
    await expectRejected(
      () => sendClaimedDraft(draft({ subject: "" }), () => {
        throw new Error("transport must not be created");
      }),
      "subject is required"
    );
    await expectRejected(
      () => sendClaimedDraft(draft({ body: "" }), () => {
        throw new Error("transport must not be created");
      }),
      "email body is required"
    );

    // SMTP failures are sanitized.
    await expectRejected(
      () =>
        sendClaimedDraft(draft(), () => ({
          sendMail: async () => {
            throw new Error("SECRET SMTP response and credential details");
          },
        })),
      "Email delivery failed"
    );

    console.log("PASS: mocked email sender tests.");
  } finally {
    clearSmtpConfiguration();
  }
}

runTests().catch((error) => {
  console.error("Email sender tests failed:", error);
  process.exitCode = 1;
});
