import assert from "node:assert/strict";
import { runRecommendationForListing } from "./agentImplementations.ts";

const events: unknown[] = [];
const diagnostics = (event: unknown): void => {
  events.push(event);
};

const successful = await runRecommendationForListing(
  "target-listing",
  async () => ({
    stdout: JSON.stringify([{ listing_id: "candidate" }]),
    stderr: JSON.stringify({
      stage: "recommendation_startup_import",
      status: "success",
      exit_code: 0,
      diagnostics_enabled: true,
    }),
  }),
  diagnostics
);

assert.match(successful, /candidate/);
assert.equal((events[0] as { stage: string }).stage, "recommendation_startup_import");
assert.equal((events[0] as { diagnostics_enabled: boolean }).diagnostics_enabled, true);

events.length = 0;
const fallback = await runRecommendationForListing(
  "target-listing",
  async () => {
    const error = new Error("private startup detail") as Error & {
      code?: number;
      stderr?: string;
    };
    error.code = 1;
    error.stderr = JSON.stringify({
      stage: "recommendation_startup_import",
      status: "failure",
      exception_type: "ModuleNotFoundError",
      category: "dependency",
      exit_code: 1,
      diagnostics_enabled: true,
    });
    throw error;
  },
  diagnostics
);

assert.match(fallback, /couldn't generate similar-property recommendations/);
assert.equal((events[0] as { category: string }).category, "dependency");
assert.equal((events[0] as { exit_code: number }).exit_code, 1);
assert.equal((events[1] as { stage: string }).stage, "recommendation_subprocess_transport");
assert.equal(String(events).includes("private startup detail"), false);

console.log("PASS: recommendation subprocess diagnostic boundary tests.");
