import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EmailDraftRecord } from "./emailDraftStorage.ts";

interface MailOptions {
  from: string;
  to: string;
  subject: string;
  text: string;
}

interface MailTransport {
  sendMail(options: MailOptions): Promise<{
    accepted?: string[];
    messageId?: string;
  }>;
}

interface NodemailerModule {
  createTransport(options: {
    host: string;
    port: number;
    secure: boolean;
    auth: { user: string; pass: string };
  }): MailTransport;
}

export interface EmailDeliveryResult {
  accepted: true;
  /** Number of accepted recipients; addresses are deliberately not returned. */
  acceptedRecipientCount: number | null;
  messageId: string | null;
}

const requireFromWeek3 = createRequire(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../Week3/package.json")
);

function loadNodemailer(): NodemailerModule {
  return requireFromWeek3("nodemailer") as NodemailerModule;
}

function getRequiredConfiguration(): {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
} {
  const host = process.env.EMAIL_HOST?.trim();
  const portText = process.env.EMAIL_PORT?.trim();
  const user = process.env.EMAIL_USER?.trim();
  const password = process.env.EMAIL_PASSWORD;
  const from = process.env.EMAIL_FROM?.trim();
  const port = Number(portText);

  if (
    !host ||
    !portText ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !user ||
    !password ||
    !from
  ) {
    throw new Error("Email SMTP configuration is incomplete.");
  }

  return { host, port, user, password, from };
}

function validateDraft(draft: EmailDraftRecord): void {
  if (draft.status !== "sending") {
    throw new Error("Only a claimed draft can be sent.");
  }

  const recipient = draft.recipient?.trim();

  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw new Error("A valid recipient is required.");
  }

  if (!draft.subject.trim()) {
    throw new Error("A subject is required.");
  }

  if (!draft.body.trim()) {
    throw new Error("An email body is required.");
  }
}

export function createSmtpTransport(): MailTransport {
  const configuration = getRequiredConfiguration();
  const nodemailer = loadNodemailer();

  return nodemailer.createTransport({
    host: configuration.host,
    port: configuration.port,
    secure: configuration.port === 465,
    auth: {
      user: configuration.user,
      pass: configuration.password,
    },
  });
}

export async function sendClaimedDraft(
  draft: EmailDraftRecord,
  transportFactory: () => MailTransport = createSmtpTransport
): Promise<EmailDeliveryResult> {
  validateDraft(draft);
  const configuration = getRequiredConfiguration();
  const transport = transportFactory();

  try {
    const result = await transport.sendMail({
      from: configuration.from,
      to: draft.recipient!.trim(),
      subject: draft.subject.trim(),
      text: draft.body.trim(),
    });

    return {
      accepted: true,
      acceptedRecipientCount: Array.isArray(result.accepted)
        ? result.accepted.length
        : null,
      messageId: result.messageId ?? null,
    };
  } catch {
    throw new Error("Email delivery failed.");
  }
}
