import assert from "node:assert/strict";
import { runRecommendationForListing } from "./agentImplementations.ts";

const successful = await runRecommendationForListing(
  "target-listing",
  async () => ({
    stdout: JSON.stringify([{ listing_id: "candidate", similarity_score: 80 }]),
  })
);
assert.match(successful, /candidate/);

const fallback = await runRecommendationForListing(
  "target-listing",
  async () => {
    throw new Error("secret provider or database details");
  }
);
assert.equal(
  fallback,
  "I couldn't generate similar-property recommendations because the required property data or embedding is unavailable. You can still search for properties or try recommendations again later."
);
assert.equal(fallback.includes("secret"), false);

console.log("PASS: recommendation agent success and safe fallback tests.");
