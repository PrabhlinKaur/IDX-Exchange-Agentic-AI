
---
name: idx-exchange-orchestrator
description: "Coordinates IDX Exchange property search, market statistics, recommendations, real estate knowledge retrieval, and email drafting through specialized agents."
---

# IDX Exchange Multi-Agent Orchestrator

Use this skill as the single entry point for IDX Exchange real estate requests.

## Capabilities

The orchestrator classifies requests into five intent categories:

- `search`: Search active property listings.
- `market`: Generate city market statistics and trends.
- `recommend`: Recommend properties similar to the user's most recent search.
- `knowledge`: Retrieve grounded information from the IDX Exchange knowledge base.
- `mixed`: Run property search and market statistics concurrently.

The orchestrator also supports email drafting.

## Command

Run:

```bash
node --experimental-strip-types {baseDir}/../runOrchestrator.ts "<user request>" "<user ID>"
```

Replace `{baseDir}` with the Week9 directory path.

## Examples

- "Find affordable homes in Pasadena."
- "Are home prices rising in Pasadena?"
- "Recommend similar properties."
- "What does DOM mean?"
- "Find affordable homes in Pasadena and tell me whether prices are rising."
- "Draft an email summarizing the market statistics."

## Important

- Recommendations require a previous property search using the same user ID. Search results are stored locally and persist between runs.
- Knowledge retrieval returns grounded context and an answer prompt.
- Email drafting creates a draft only; it does not send emails.
