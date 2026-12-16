import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createNewListingAlertDrafts } from "./newListingAlerts.ts";
import {
  approveDraft,
  getDraft,
  setDraftRecipient,
} from "./emailDraftStorage.ts";

const testDirectory = mkdtempSync(
  path.join(tmpdir(), "idx-new-listing-alert-test-")
);
process.env.IDX_EMAIL_DRAFTS_FILE = path.join(testDirectory, "drafts.json");

const listing = {
  L_ListingID: "new-listing-1",
  L_Address: "Test address",
  L_City: "Irvine",
  L_SystemPrice: 900000,
  bedrooms: 3,
  bathrooms: 2,
  squareFeet: 1800,
  propertyType: "SingleFamilyResidence",
  photoCount: 4,
  listingDate: "2026-12-15",
};

let draftSequence = 0;
const dependencies = {
  getSession: () => ({ city: "Irvine", maxPrice: 1000000, beds: 3 }),
  findListings: async () => [listing],
  createDraft: async () => ({
    kind: "email_draft" as const,
    status: "pending_approval" as const,
    draftId: `alert-draft-${++draftSequence}`,
    subject: "New listing alert",
    body: "A matching listing is available.",
  }),
  now: () => new Date("2026-12-15T12:00:00.000Z"),
};

try {
  const firstRun = await createNewListingAlertDrafts(
    "alert-test-user",
    new Date("2026-12-14T00:00:00.000Z"),
    dependencies
  );
  assert.equal(firstRun.length, 1);
  assert.equal(firstRun[0].status, "pending_approval");
  assert.equal(firstRun[0].recipient, null);
  assert.equal(firstRun[0].alertKey, "new-listing:alert-test-user:new-listing-1");
  assert.equal(getDraft(firstRun[0].draftId)?.status, "pending_approval");

  const duplicateRun = await createNewListingAlertDrafts(
    "alert-test-user",
    new Date("2026-12-14T00:00:00.000Z"),
    dependencies
  );
  assert.equal(duplicateRun.length, 0);
  assert.equal(draftSequence, 2);

  // Alert creation is approval-gated: the draft remains pending until the
  // existing recipient and approval actions are used explicitly.
  const draftId = firstRun[0].draftId;
  setDraftRecipient(draftId, "alert-test-user", "review@example.invalid");
  const approved = approveDraft(draftId, "alert-test-user");
  assert.equal(approved.status, "approved");
  assert.equal(getDraft(draftId)?.status, "approved");
  assert.equal(getDraft(draftId)?.messageId, undefined);

  console.log("PASS: new-listing alert, duplicate-prevention, and approval-gate tests.");
} finally {
  delete process.env.IDX_EMAIL_DRAFTS_FILE;
  rmSync(testDirectory, { recursive: true, force: true });
}
