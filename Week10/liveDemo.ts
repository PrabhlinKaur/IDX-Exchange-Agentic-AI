import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { orchestrate } from "../Week9/orchestrator.ts";
import type { AgentRegistry, EmailDraftResult } from "../Week9/agentRegistry.ts";
import {
  emailDraftAgent,
  marketStatsAgent,
  propertySearchAgent,
  ragAgent,
  recommendationAgent,
} from "../Week9/agentImplementations.ts";
import { pool } from "../Week3/dbConnection.ts";

const DEMO_USER_ID = "week10-live-demo";
const PROPERTY_QUERY = "Find 3-bedroom homes in Irvine under $1 million.";
const MARKET_QUERY = "What are the current market trends in Irvine?";
const EMAIL_QUERY = "Draft an email summarizing the current market statistics in Irvine.";

const agents: AgentRegistry = {
  propertySearchAgent,
  marketStatsAgent,
  recommendationAgent,
  ragAgent,
  emailDraftAgent,
};

function printSection(title: string, content: unknown): void {
  console.log(`\n=== ${title} ===`);
  console.log(typeof content === "string" ? content : JSON.stringify(content, null, 2));
}

async function runStep<T>(title: string, operation: () => Promise<T>): Promise<T | null> {
  try {
    const result = await operation();
    printSection(title, result);
    return result;
  } catch {
    printSection(title, "BLOCKED: this step could not complete. No internal error details are shown.");
    return null;
  }
}

async function main(): Promise<void> {
  const temporaryDirectory = mkdtempSync(
    path.join(tmpdir(), "idx-exchange-live-demo-")
  );
  const previousDraftFile = process.env.IDX_EMAIL_DRAFTS_FILE;
  process.env.IDX_EMAIL_DRAFTS_FILE = path.join(
    temporaryDirectory,
    "demo-drafts.json"
  );

  console.log("IDX Exchange live demonstration");
  console.log("Read-only MLS analytics; email draft preview only; no email will be sent.");

  try {
    await runStep("Property search", () =>
      orchestrate(PROPERTY_QUERY, DEMO_USER_ID, agents)
    );

    await runStep("Market analytics", () =>
      orchestrate(MARKET_QUERY, DEMO_USER_ID, agents)
    );

    const emailDraft = await runStep<EmailDraftResult>(
      "Email draft preview",
      async () => {
        const result = await orchestrate(EMAIL_QUERY, DEMO_USER_ID, agents);
        if (typeof result === "string") {
          throw new Error("The email workflow did not return a structured draft.");
        }
        return result;
      }
    );

    if (emailDraft) {
      console.log("\nEmail status: Pending approval. It has NOT been sent.");
      console.log("The demo uses temporary draft storage; no production draft record was changed.");
    }

    if (process.env.DEMO_INCLUDE_RECOMMENDATIONS === "1") {
      if (!process.env.GEMINI_API_KEY) {
        printSection(
          "Optional recommendations",
          "SKIPPED: Gemini configuration is unavailable."
        );
      } else {
        await runStep("Optional recommendations", () =>
          orchestrate("Recommend similar properties", DEMO_USER_ID, agents)
        );
      }
    } else {
      printSection(
        "Optional recommendations",
        "SKIPPED: set DEMO_INCLUDE_RECOMMENDATIONS=1 to test this path explicitly."
      );
    }
  } finally {
    if (previousDraftFile === undefined) {
      delete process.env.IDX_EMAIL_DRAFTS_FILE;
    } else {
      process.env.IDX_EMAIL_DRAFTS_FILE = previousDraftFile;
    }
    rmSync(temporaryDirectory, { recursive: true, force: true });
    await pool.end();
  }
}

main().catch(() => {
  console.error("Demo failed before completion. No internal error details are shown.");
  process.exitCode = 1;
});
