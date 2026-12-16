
import { orchestrate } from "./orchestrator.ts";
import type { AgentRegistry } from "./agentRegistry.ts";

import {
  propertySearchAgent,
  marketStatsAgent,
  recommendationAgent,
  ragAgent,
  emailDraftAgent,
} from "./agentImplementations.ts";

const agents: AgentRegistry = {
  propertySearchAgent,
  marketStatsAgent,
  recommendationAgent,
  ragAgent,
  emailDraftAgent,
};

async function main() {
  const query = process.argv[2];
  const userId = process.argv[3] ?? "openclaw-user";

  if (!query) {
    console.error("Please provide a request.");
    process.exitCode = 1;
    return;
  }

  try {
    const response = await orchestrate(query, userId, agents);
    console.log(
      typeof response === "string" ? response : JSON.stringify(response)
    );
  } catch (error) {
    console.error("IDX Exchange orchestration failed:", error);
    process.exitCode = 1;
  }
}

main();
