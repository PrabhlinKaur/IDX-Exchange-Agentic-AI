# IDX Exchange Orchestrator Architecture

## 1. Project purpose and architecture overview

IDX Exchange is an AI-powered real-estate assistant intended to accept natural-language requests, route each request to the appropriate specialized agent, query MLS data or indexed knowledge, and return a concise response through a conversational interface.

The handbook target architecture is:

```text
WhatsApp -> OpenClaw Channel -> orchestrate() -> specialized agents
         -> rets_property / california_sold
         -> formatted response -> WhatsApp
```

The Week 9 repository implementation provides the orchestration function and a command-line runner. The Week 10 WhatsApp architecture is the target integration. Basic WhatsApp-to-OpenClaw messaging and Gemini response generation have been validated separately, but the Week 9 runner has not yet been connected to the live WhatsApp path through a completed OpenClaw skill.

## 2. Core databases

### `rets_property` - active MLS listings

`rets_property` is the active-listing data source for natural-language property searches. The property-search agent parses filters such as city, price, bedrooms, bathrooms, property type, pool, view, and square footage, then calls the Week 3 property-query functions. The verified search path performs a read-only database query and formats the returned listings.

### `california_sold` - sold transactions and comparable sales

`california_sold` is the sold-property data source for historical market statistics, trends, and comparable-sales analysis. The market-statistics agent uses it to calculate city-level totals, average and median sale prices, days on market, price per square foot, list-to-close ratios, and monthly trends.

The handbook identifies shared listing fields such as `ListingKey` and `L_ListingID` for relationships between active and sold records. The two tables have distinct roles: active inventory supports current listing search, while sold transactions support historical analytics and comparable-market context. The exact joins used by each later agent must be verified in that agent's implementation before being described as operational.

## 3. Five specialized agents

The Week 9 `AgentRegistry` defines five asynchronous agents. Each returns a response string.

### Property search agent

`propertySearchAgent(query, userId)` parses the natural-language request, calls the Week 3 property search, stores the returned listings in the user's session, and formats the listings for display. The current implementation uses the active property search path and does not write database records.

### Market statistics agent

`marketStatsAgent(query)` extracts a city from text matching the form `in <city>`. If no city is provided, it asks the user to specify one. Otherwise it calls `generateMarketReport(city)` to produce statistics and monthly trends from sold-property data.

### Recommendation agent

`recommendationAgent(userId)` reads the user's most recent search results. It requires a previous search with a valid `L_ListingID`. It passes the first result's listing ID to `Week9/runRecommendation.py`, which invokes the Week 7 recommendation engine and returns JSON recommendations. The recommendation engine's complete database behavior is delegated to the existing Week 7 implementation and is not replaced by Week 9.

### RAG knowledge-retrieval agent

`ragAgent(query)` invokes `Week9/runRag.py` with the question. The Python process loads `Week8/document_index.json`, retrieves the top four indexed chunks, and asks Gemini to generate an answer from the retrieved context. The current RAG process requires `GEMINI_API_KEY` in its environment and uses the Gemini embedding and generation services. It must not invent an answer when the indexed context does not contain the requested information.

### Email-drafting agent

`emailDraftAgent(content)` creates an email draft from an existing response. The Week 9 handbook expects this agent to compose formatted property or market summaries. The Week 9 skill documentation states that the current implementation creates a draft only and does not send email. The handbook's later email workflow requires a human approval gate before any outbound email; the approval-gated workflow remains incomplete and autonomous sending is not part of the verified Week 9 implementation.

## 4. Intent classification and orchestration

The intent classifier supports five categories:

- `search` - property-listing requests
- `market` - market statistics, pricing, trends, appreciation, median prices, comps, or days on market
- `recommend` - recommendations, similar properties, or alternatives
- `knowledge` - explanatory or definitional questions
- `mixed` - a request containing both property-search and market-analysis terms

`orchestrate(query, userId, agents)` calls `classifyIntent(query)` and routes the result through the supplied `AgentRegistry`:

- `search` calls `propertySearchAgent(query, userId)`.
- `market` calls `marketStatsAgent(query)`.
- `recommend` calls `recommendationAgent(userId)`.
- `knowledge` calls `ragAgent(query)`.
- `mixed` calls the property-search and market-statistics agents concurrently with `Promise.all`, then labels and joins both responses.

If the query explicitly contains email wording, the completed response is passed to `emailDraftAgent`.

The classifier is rule-based. Its knowledge patterns include phrases such as `what is`, `what does`, `explain`, `define`, `meaning of`, `how does`, and `difference between`. A question containing architecture wording but also the word `search` can be classified as a property search if it does not match one of the knowledge patterns. This limitation was observed during RAG validation.

## 5. Session and conversational memory

The runner accepts a query and a user ID. The property-search agent stores the latest results under that ID in the Week 4 session-memory file. The recommendation agent reads the same ID and therefore requires a stable user or conversation identifier across messages.

The session memory is local JSON state, not a database conversation store. It is used for recommendation continuity and may persist listing results between runner invocations. The OpenClaw integration must map the WhatsApp/OpenClaw conversation to a stable user ID without exposing phone numbers in user-facing logs.

## 6. Runner and OpenClaw integration

The actual entry point is:

```bash
node --experimental-strip-types Week9/runOrchestrator.ts "<user request>" "<user ID>"
```

`Week9/runOrchestrator.ts` reads the request from `process.argv[2]` and the user ID from `process.argv[3]`. If no user ID is supplied, it uses `openclaw-user`. It constructs the real registry from `agentImplementations.ts`, awaits `orchestrate()`, and prints the response to stdout. Errors are printed to stderr and set a nonzero process exit code.

The intended OpenClaw skill invocation documented in `Week9/idx-exchange-orchestrator/SKILL.md` is:

```bash
node --experimental-strip-types {baseDir}/../runOrchestrator.ts "<user request>" "<user ID>"
```

The existing runner uses `process.cwd()` when launching the Python recommendation and RAG scripts. A production skill must invoke it from the IDX Exchange project directory or provide an equivalent deterministic working-directory boundary. The skill should also impose timeouts, limit output size, and sanitize technical errors before returning text to WhatsApp.

## 7. WhatsApp architecture

The handbook's Week 10 flow is:

```text
User -> WhatsApp -> OpenClaw Channel -> orchestrate()
     -> specialized agents -> rets_property / california_sold
     -> formatted response -> WhatsApp
```

The handbook expects a message handler to preserve the user ID, show a typing indicator while processing, call `orchestrate(message, userId)`, format the result for WhatsApp, and return a friendly error when orchestration fails.

Current repository evidence is narrower:

- OpenClaw and WhatsApp basic messaging has been validated independently.
- The Week 9 orchestrator and CLI runner exist and have been tested directly for property search and market statistics.
- A project-local Week 9 skill description exists.
- A completed OpenClaw skill that invokes this runner has not yet been implemented and validated end to end.
- WhatsApp transport code has not been modified as part of this integration.
- WhatsApp formatting, delivery, stable-session mapping, and runner invocation through the skill remain integration work.

## 8. Data flow and safety

For a property request, text is parsed into filters, the active-listing query runs, and formatted results are returned. For a market request, a city is required and sold-property statistics are generated. For a recommendation request, the same user ID must identify a previous search. For a knowledge request, the Python RAG process retrieves indexed documentation and generates an answer from that context.

The validated property and market paths performed read-only database operations. The property path does update local session state so recommendations can reuse the latest results. The RAG and recommendation agents execute Python subprocesses with `execFile`, rather than interpolating user input into a shell command. The Python scripts emit errors to stderr and do not send email.

Important limitations remain:

- The CLI runner has no built-in timeout or output-size limit.
- Raw technical errors may contain paths or provider details and must be sanitized for WhatsApp.
- The market agent requires a city.
- RAG answers are limited by the documents and chunks in the existing index.
- Credentials must remain in the environment and must never be placed in prompts, logs, or WhatsApp responses.
- Email drafting is not the same as approved email sending.
- Database writes, destructive actions, and outbound actions require separate validation and approval.

## 9. Handbook deliverables and current implementation status

### Implemented or evidenced

- Week 9 orchestration function and five-agent registry exist.
- Rule-based routing supports search, market, recommendation, knowledge, and mixed intents.
- Mixed intent uses parallel property and market calls through `Promise.all`.
- The CLI runner invokes the real agent implementations.
- Direct property-search validation returned real active listings from MySQL.
- Direct market validation returned real sold-property statistics and monthly trends.
- Direct RAG routing was validated with the Python subprocess, document retrieval, and Gemini generation. The architecture question returned four chunks but no architecture answer because the required architecture material was not yet indexed.
- A six-case Week 9 orchestrator test file exists using mocked agents, including mixed-intent routing.

### Incomplete or still planned

- A completed local OpenClaw skill invoking the runner has not yet been built and independently validated.
- End-to-end WhatsApp-to-orchestrator tests have not been completed.
- WhatsApp-specific formatting and stable conversation-ID mapping remain to be implemented and tested.
- The RAG index currently lacks a dedicated Week 9 architecture source document.
- Recommendation validation through the real Python engine remains pending.
- The handbook's full Week 12 capstone is not complete: the repository still needs an evidenced integrated flow covering both databases, conversational memory, semantic search, comp-validated recommendations, comp-validated price assessments, RAG, WhatsApp, architecture documentation, and the approval-gated email workflow. Week 12 specifically requires comp-validated price assessments, and their implementation is not yet evidenced.
- The Week 12 RAG assistant must cover both indexed documentation and MLS field definitions. Full coverage of both sources is not yet demonstrated.
- A production architecture diagram, final README, live capstone demo, demo recording, written reflection, and safety-guardrail test suite remain handbook deliverables unless separately evidenced.

This document describes the handbook target and the current repository evidence. It does not mark the Week 10 or Week 12 deliverables complete merely because the Week 9 runner exists.
