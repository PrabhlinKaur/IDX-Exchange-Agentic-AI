import { randomUUID } from "node:crypto";
import type { OrchestratorResult } from "./agentRegistry.ts";

export async function emailDraftAgent(
  content: string
): Promise<OrchestratorResult> {
  const existingEmail = content.indexOf("Subject:");
  const date = new Date().toLocaleDateString("en-US");

  const draft = existingEmail !== -1
    ? content.slice(existingEmail).trim()
    : `
Subject: Property and Market Summary

Hello,

I wanted to share the following property and market information with you.

${content}

Please let me know if you have any questions or would like to discuss these findings further.

Best regards,
IDX Exchange Team

Prepared on: ${date}
`.trim();

  const [subjectLine, ...bodyLines] = draft.split("\n");

  return {
    kind: "email_draft",
    status: "pending_approval",
    draftId: randomUUID(),
    subject: subjectLine.replace(/^Subject:\s*/, "").trim(),
    body: bodyLines.join("\n").trim(),
  };
}
