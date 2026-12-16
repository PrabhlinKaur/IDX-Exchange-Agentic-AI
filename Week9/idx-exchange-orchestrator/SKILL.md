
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

Use the OpenClaw `exec` tool with a shell command that contains only environment-variable references:

```bash
node --experimental-strip-types {baseDir}/../runOrchestrator.ts "$IDX_EXCHANGE_QUERY" "$IDX_EXCHANGE_USER_ID"
```

Set the `exec` tool's `workdir` to the IDX Exchange project directory and pass the raw request and user ID through its separate `env` object:

```json
{
  "workdir": "<IDX Exchange project directory>",
  "env": {
    "IDX_EXCHANGE_QUERY": "<raw user request>",
    "IDX_EXCHANGE_USER_ID": "<user ID>"
  }
}
```

Replace `{baseDir}` with the Week9 directory path. Do not interpolate the raw user request directly into the shell command. The quoted environment-variable expansions preserve dollar signs, quotation marks, whitespace, and other shell-special characters as argument contents.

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
