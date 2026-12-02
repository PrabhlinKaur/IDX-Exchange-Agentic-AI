
import { classifyIntent } from "./intentClassifier.ts";
import type { AgentRegistry } from "./agentRegistry.ts";

export async function orchestrate(
  query: string,
  userId: string,
  agents: AgentRegistry
): Promise<string> {
  const intent = classifyIntent(query);
  let response: string;

  switch (intent) {
    case "search":
      response = await agents.propertySearchAgent(query, userId);
      break;

    case "market":
      response = await agents.marketStatsAgent(query);
      break;

    case "recommend":
      response = await agents.recommendationAgent(userId);
      break;

    case "knowledge":
      response = await agents.ragAgent(query);
      break;

    case "mixed": {
      const [propertyResults, marketResults] = await Promise.all([
        agents.propertySearchAgent(query, userId),
        agents.marketStatsAgent(query),
      ]);

      response = [
        "PROPERTY SEARCH RESULTS",
        propertyResults,
        "",
        "MARKET STATISTICS",
        marketResults,
      ].join("\n");
      break;
    }
  }

  // Draft an email when the user explicitly requests one.
  if (/\b(email|draft an email|write an email)\b/i.test(query)) {
    return agents.emailDraftAgent(response);
  }

  return response;
}
