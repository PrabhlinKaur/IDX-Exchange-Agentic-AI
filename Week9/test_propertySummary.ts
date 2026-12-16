import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  approveDraft,
  getDraft,
  setDraftRecipient,
} from "./emailDraftStorage.ts";
import { createPropertySummaryDraft } from "./propertySummary.ts";
import { orchestrate } from "./orchestrator.ts";
import type { AgentRegistry } from "./agentRegistry.ts";

const testDirectory = mkdtempSync(path.join(tmpdir(), "idx-property-summary-test-"));
process.env.IDX_EMAIL_DRAFTS_FILE = path.join(testDirectory, "drafts.json");

try {
  const completeProperty = {
    L_ListingID: "summary-listing-1",
    L_Address: "123 Test Street",
    L_City: "Irvine",
    L_SystemPrice: 875000,
    bedrooms: 3,
    bathrooms: 2,
    squareFeet: 1800,
    propertyType: "SingleFamilyResidence",
    photoCount: 5,
  };

  const completeDraft = await createPropertySummaryDraft(
    "property-summary-test-user",
    "summary-listing-1",
    {
      getSession: () => ({ lastResults: [completeProperty] }),
      validatePrice: async () => ({
        comp_price: 860000,
        avg_price_per_sqft: 477.78,
        comp_count: 4,
        delta_pct: 1.7,
      }),
      createDraft: async (content) => ({
        kind: "email_draft" as const,
        status: "pending_approval" as const,
        draftId: "property-summary-draft-1",
        subject: content.split("\n", 1)[0].replace("Subject: ", ""),
        body: content.split("\n").slice(2).join("\n"),
      }),
      now: () => new Date("2026-12-15T12:00:00.000Z"),
    }
  );

  assert.equal(completeDraft.status, "pending_approval");
  assert.equal(completeDraft.recipient, null);
  assert.match(completeDraft.body, /123 Test Street/);
  assert.match(completeDraft.body, /\$875,000/);
  assert.match(completeDraft.body, /5 photo\(s\)/);
  assert.match(completeDraft.body, /Estimated comparable value: \$860,000/);
  assert.equal(getDraft(completeDraft.draftId)?.status, "pending_approval");

  const mockAgents: AgentRegistry = {
    propertySearchAgent: async () => "not used",
    marketStatsAgent: async () => "not used",
    recommendationAgent: async () => "not used",
    ragAgent: async () => "not used",
    emailDraftAgent: async () => completeDraft,
  };
  const routed = await orchestrate(
    "Draft property summary for listing summary-listing-1",
    "property-summary-test-user",
    mockAgents,
    undefined,
    undefined,
    undefined,
    undefined,
    async () => completeDraft
  );
  assert.match(String(routed), /Created pending property-summary draft/);

  const incompleteDraft = await createPropertySummaryDraft(
    "property-summary-test-user",
    "summary-listing-2",
    {
      getSession: () => ({
        lastResults: [
          {
            L_ListingID: "summary-listing-2",
            L_Address: null,
            L_City: "Irvine",
            L_SystemPrice: null,
            photoCount: null,
          },
        ],
      }),
      validatePrice: async () => null,
      createDraft: async (content) => ({
        kind: "email_draft" as const,
        status: "pending_approval" as const,
        draftId: "property-summary-draft-2",
        subject: "Property summary — summary-listing-2",
        body: content,
      }),
    }
  );

  assert.match(incompleteDraft.body, /Address: Unavailable, Irvine/);
  assert.match(incompleteDraft.body, /Listing price: Unavailable/);
  assert.match(incompleteDraft.body, /Photo references: Unavailable/);
  assert.match(incompleteDraft.body, /Validated comparable-property price assessment: Unavailable/);

  setDraftRecipient(completeDraft.draftId, "property-summary-test-user", "review@example.invalid");
  const approved = approveDraft(completeDraft.draftId, "property-summary-test-user");
  assert.equal(approved.status, "approved");
  assert.equal(getDraft(completeDraft.draftId)?.messageId, undefined);

  console.log("PASS: property-summary content, missing-data, and approval-gate tests.");
} finally {
  delete process.env.IDX_EMAIL_DRAFTS_FILE;
  rmSync(testDirectory, { recursive: true, force: true });
}
