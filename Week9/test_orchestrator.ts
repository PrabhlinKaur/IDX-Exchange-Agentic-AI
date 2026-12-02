
import assert from "node:assert/strict";
import { orchestrate } from "./orchestrator.ts";
import type { AgentRegistry } from "./agentRegistry.ts";

const calls: string[] = [];

const mockAgents: AgentRegistry = {
  propertySearchAgent: async () => {
    calls.push("search");
    return "Mock property results";
  },

  marketStatsAgent: async () => {
    calls.push("market");
    return "Mock market report";
  },

  recommendationAgent: async () => {
    calls.push("recommend");
    return "Mock recommendations";
  },

  ragAgent: async () => {
    calls.push("knowledge");
    return "Mock knowledge context";
  },

  emailDraftAgent: async (content) => {
    calls.push("email");
    return `Email draft:\n${content}`;
  },
};

async function runTests() {
  calls.length = 0;
  assert.equal(
    await orchestrate("Find homes in Pasadena", "test-user", mockAgents),
    "Mock property results"
  );
  assert.deepEqual(calls, ["search"]);

  calls.length = 0;
  assert.equal(
    await orchestrate("Show me market trends in Pasadena", "test-user", mockAgents),
    "Mock market report"
  );
  assert.deepEqual(calls, ["market"]);

  calls.length = 0;
  assert.equal(
    await orchestrate("Recommend similar properties", "test-user", mockAgents),
    "Mock recommendations"
  );
  assert.deepEqual(calls, ["recommend"]);

  calls.length = 0;
  assert.match(
    await orchestrate("What does DOM mean?", "test-user", mockAgents),
    /Mock knowledge context/
  );
  assert.deepEqual(calls, ["knowledge"]);

  calls.length = 0;
  const mixed = await orchestrate(
    "Find affordable homes in Pasadena and tell me whether prices are rising",
    "test-user",
    mockAgents
  );
  assert.match(mixed, /Mock property results/);
  assert.match(mixed, /Mock market report/);
  assert.deepEqual(calls, ["search", "market"]);

  calls.length = 0;
  const email = await orchestrate(
    "Draft an email explaining what DOM means",
    "test-user",
    mockAgents
  );
  assert.match(email, /Email draft:/);
  assert.deepEqual(calls, ["knowledge", "email"]);

  console.log("All 6 orchestrator tests passed.");
}

runTests().catch((error) => {
  console.error("Orchestrator tests failed:", error);
  process.exitCode = 1;
});
