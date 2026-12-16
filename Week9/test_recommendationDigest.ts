import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  approveDraft,
  getDraft,
  setDraftRecipient,
} from "./emailDraftStorage.ts";
import { createRecommendationDigestDraft } from "./recommendationDigest.ts";
import { orchestrate } from "./orchestrator.ts";
import type { AgentRegistry } from "./agentRegistry.ts";

const testDirectory = mkdtempSync(path.join(tmpdir(), "idx-recommendation-digest-test-"));
process.env.IDX_EMAIL_DRAFTS_FILE = path.join(testDirectory, "drafts.json");

let draftSequence = 0;
const createDraft = async (content: string) => ({
  kind: "email_draft" as const,
  status: "pending_approval" as const,
  draftId: `recommendation-digest-${++draftSequence}`,
  subject: content.split("\n", 1)[0].replace("Subject: ", ""),
  body: content.split("\n").slice(2).join("\n"),
});

try {
  const successful = await createRecommendationDigestDraft(
    "recommendation-digest-test-user",
    {
      getSession: () => ({ lastResults: [{ L_ListingID: "source-listing-1" }] }),
      getRecommendations: async () =>
        JSON.stringify([
          {
            listing_id: "recommended-1",
            similarity_score: 0.9123,
            city: "Irvine",
            bedrooms: 3,
            bathrooms: 2,
            square_feet: 1800,
            price: 850000,
            property_type: "SingleFamilyResidence",
            description: "Returned recommendation description",
            price_assessment: {
              comp_price: 840000,
              avg_price_per_sqft: 466.67,
              comp_count: 3,
              delta_pct: 1.2,
            },
          },
        ]),
      createDraft,
    }
  );

  assert.equal(successful.status, "pending_approval");
  assert.equal(successful.recipient, null);
  assert.match(successful.body, /recommended-1/);
  assert.match(successful.body, /Similarity score: 0\.9123/);
  assert.match(successful.body, /Validated comparable value: \$840,000/);
  assert.equal(getDraft(successful.draftId)?.status, "pending_approval");

  const mockAgents: AgentRegistry = {
    propertySearchAgent: async () => "not used",
    marketStatsAgent: async () => "not used",
    recommendationAgent: async () => "not used",
    ragAgent: async () => "not used",
    emailDraftAgent: async () => successful,
  };
  const routed = await orchestrate(
    "Draft personalized recommendation digest",
    "recommendation-digest-test-user",
    mockAgents,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    async () => successful
  );
  assert.match(String(routed), /Created pending recommendation digest draft/);

  const unavailableAssessment = await createRecommendationDigestDraft(
    "recommendation-digest-test-user",
    {
      getSession: () => ({ lastResults: [{ L_ListingID: "source-listing-2" }] }),
      getRecommendations: async () =>
        JSON.stringify([
          {
            listing_id: "recommended-2",
            price: 700000,
            price_assessment: { message: "No comparable sales found." },
          },
        ]),
      createDraft,
    }
  );
  assert.match(unavailableAssessment.body, /recommended-2/);
  assert.match(unavailableAssessment.body, /Validated comparable-sales price assessment: Unavailable/);
  assert.doesNotMatch(unavailableAssessment.body, /No comparable sales found/);

  const missingRecommendations = await createRecommendationDigestDraft(
    "recommendation-digest-test-user",
    {
      getSession: () => ({ conversationStep: "start" }),
      getRecommendations: async () => "recommendation fallback",
      createDraft,
    }
  );
  assert.match(missingRecommendations.body, /recommendations are currently unavailable/i);
  assert.match(missingRecommendations.body, /No listings, similarity scores/);

  setDraftRecipient(successful.draftId, "recommendation-digest-test-user", "review@example.invalid");
  const approved = approveDraft(successful.draftId, "recommendation-digest-test-user");
  assert.equal(approved.status, "approved");
  assert.equal(getDraft(successful.draftId)?.messageId, undefined);

  console.log("PASS: recommendation digest success, unavailable-data, comp-fallback, and approval-gate tests.");
} finally {
  delete process.env.IDX_EMAIL_DRAFTS_FILE;
  rmSync(testDirectory, { recursive: true, force: true });
}
