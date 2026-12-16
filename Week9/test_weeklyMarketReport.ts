import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  approveDraft,
  getDraft,
  setDraftRecipient,
} from "./emailDraftStorage.ts";
import { createWeeklyMarketReportDraft } from "./weeklyMarketReport.ts";

const testDirectory = mkdtempSync(
  path.join(tmpdir(), "idx-weekly-market-report-test-")
);
process.env.IDX_EMAIL_DRAFTS_FILE = path.join(testDirectory, "drafts.json");

try {
  let generatedReportCity = "";
  const draft = await createWeeklyMarketReportDraft(
    "weekly-report-test-user",
    "Irvine",
    {
      generateReport: async (city) => {
        generatedReportCity = city;
        return "Total Sold Properties: 42\nMonthly Market Trends (Last 12 Months):\n2026-12: 4 sales";
      },
      createDraft: async (content) => ({
        kind: "email_draft" as const,
        status: "pending_approval" as const,
        draftId: "weekly-report-draft-1",
        subject: content.split("\n", 1)[0].replace("Subject: ", ""),
        body: content.split("\n").slice(2).join("\n"),
      }),
      now: () => new Date("2026-12-15T12:00:00.000Z"),
    }
  );

  assert.equal(generatedReportCity, "Irvine");
  assert.equal(draft.status, "pending_approval");
  assert.equal(draft.recipient, null);
  assert.equal(draft.subject, "Weekly market report — Irvine");
  assert.match(draft.body, /Total Sold Properties: 42/);
  assert.match(draft.body, /Monthly Market Trends/);
  assert.equal(getDraft(draft.draftId)?.status, "pending_approval");

  setDraftRecipient(draft.draftId, "weekly-report-test-user", "review@example.invalid");
  const approved = approveDraft(draft.draftId, "weekly-report-test-user");
  assert.equal(approved.status, "approved");
  assert.equal(getDraft(draft.draftId)?.status, "approved");
  assert.equal(getDraft(draft.draftId)?.messageId, undefined);

  await assert.rejects(
    () =>
      createWeeklyMarketReportDraft("weekly-report-test-user", "California", {
        generateReport: async () => "should not run",
      }),
    /California city/
  );

  console.log("PASS: weekly market report content, draft creation, and approval-gate tests.");
} finally {
  delete process.env.IDX_EMAIL_DRAFTS_FILE;
  rmSync(testDirectory, { recursive: true, force: true });
}
