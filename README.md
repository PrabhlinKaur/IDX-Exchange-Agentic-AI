# IDX Exchange

IDX Exchange is an AI-powered real-estate assistant built for the AI Agentic Engineer Internship capstone. It combines natural-language MLS search, market analytics, semantic retrieval, recommendations, RAG, multi-agent orchestration, WhatsApp routing, and approval-gated email workflows.

The target user flow is:

```text
User → WhatsApp/OpenClaw → IDX orchestrator → specialized agents
     → rets_property / california_sold → formatted response → user
```

The repository contains working local and mocked paths, but several live integrations remain environment-dependent. This README distinguishes implemented behavior from functionality that has not been verified against live services.

## Objectives

- Search active and sold MLS data with natural-language requests.
- Preserve conversational search context for follow-up questions.
- Provide market statistics and monthly trends from historical sales.
- Support semantic search and similar-property recommendations.
- Answer real-estate questions using indexed project knowledge.
- Route requests through specialized agents.
- Create reviewable email drafts without autonomous sending.
- Provide a WhatsApp/OpenClaw entry point for the assistant.

## Architecture and technology

The application is organized as weekly internship deliverables:

```text
OpenClaw skill / CLI
        ↓
Week9 orchestrator and intent classifier
        ↓
property search | market stats | recommendations | RAG | email drafts
        ↓
rets_property       california_sold       document index
        ↓
formatted response, pending email draft, or safe fallback
```

Technology used:

- TypeScript and Node.js for parsing, database access, orchestration, and email workflow logic.
- Python 3.12 for embeddings, semantic search, recommendations, RAG subprocesses, and comparable-sales validation.
- MySQL for MLS data.
- Gemini embedding APIs for document/listing embeddings when configured.
- Nodemailer for isolated SMTP delivery after approval and explicit confirmation.
- OpenClaw skills for model-agent and WhatsApp integration.

## MLS databases

### `rets_property`

The active-listings table. It supports property search, new-listing alerts, property summaries, semantic-search result details, and candidate listings for recommendations. Common fields include listing ID, city, property type, bedrooms, bathrooms, square feet, price, remarks, and status.

### `california_sold`

The historical-sales table. It supports market statistics, monthly trends, comparable-sales validation, and market-report drafts. The tables have distinct roles: `rets_property` represents active inventory, while `california_sold` represents completed transactions and comparison data.

Database access in the main TypeScript paths uses parameterized SQL. No database writes are part of the normal search, analytics, recommendation, or draft-preview flows.

## Weekly implementation map

| Week | Component | Repository evidence and status |
|---|---|---|
| 0 | Internship setup and project orientation | Handbook phase; no separate executable Week 0 module is required in this repository. |
| 1 | Project foundation and architecture | `Week1/IDXExchange_Week1_Deliverable.docx` and `Week1/Workflow Architecture.png`. |
| 2 | Natural-language property-query parsing | `Week2/property-search/scripts/propertySearch.ts`; parser fixture passes locally. |
| 3 | MLS database access and search | `Week3/propertyQueries.ts`, `soldPropertyQueries.ts`, `unifiedPropertySearch.ts`, and `runMLS.ts`. Live database access is environment-dependent. |
| 4 | Conversational memory and refinement | `Week4/sessionMemory.ts`, `conversationAgent.ts`, `handleConversation.ts`, and refinement/search modules. |
| 5 | Market analytics | `Week5/marketStatistics.ts`, `monthlyMarketTrends.ts`, and formatting helpers use `california_sold`. |
| 6 | Listing embeddings and semantic search | `Week6/build_listing_embeddings.py`, `listing_embeddings.json`, and `semantic_search.py`. |
| 7 | Hybrid recommendations and comp validation | `Week7/recommendation_engine.py`, `similarity_scoring.py`, and `comparable_sales.py`; strict vector validation and offline diagnostics pass. Live recommendation generation is currently blocked by MySQL accessibility. |
| 8 | Document RAG | `Week8` loader, chunker, index, retriever, answer builder, and source documents. The index was previously verified with 45 chunks and four sources. |
| 9 | Multi-agent orchestration | `Week9/intentClassifier.ts`, `agentRegistry.ts`, `agentImplementations.ts`, `orchestrator.ts`, and runner scripts. |
| 10 | WhatsApp/OpenClaw communication layer | `Week9/idx-exchange-orchestrator/SKILL.md` and `Week10/liveDemo.ts`. The target architecture is documented; current live WhatsApp behavior is not re-verified in this repository audit. |
| 11 | Email agents and safety guardrails | New-listing, weekly-market, property-summary, and recommendation-digest draft workflows; storage, approval, confirmation, SMTP isolation, and mocked delivery tests are implemented. Live SMTP delivery is not verified here. |
| 12 | Capstone integration | The repository combines the preceding components, but full live capstone acceptance remains incomplete because recommendation, RAG, WhatsApp, SMTP, and some final deliverables remain unverified. |

## Setup

Use Python 3.12 and the existing Week 6 virtual environment where available. Install the dependencies declared by the project manifests rather than committing credentials or local environment files.

Required configuration names are:

```text
MYSQL_HOST
MYSQL_USER
MYSQL_PASSWORD
MYSQL_DATABASE
GEMINI_API_KEY
```

Email delivery, when explicitly enabled and approved, uses:

```text
EMAIL_HOST
EMAIL_PORT
EMAIL_USER
EMAIL_PASSWORD
EMAIL_FROM
```

Do not place real values in source code, commits, logs, or this README. Local `.env` files are ignored by Git. Email draft tests can use `IDX_EMAIL_DRAFTS_FILE` to point to an isolated temporary JSON file. Recommendation diagnostics are opt-in through `IDX_RECOMMENDATION_DIAGNOSTICS=1` and must not be enabled in shared logs unless sanitized.

## Running the application

From the repository root, the Week 9 CLI entry point is:

```bash
node --experimental-strip-types Week9/runOrchestrator.ts "What are the current market trends in Irvine?" "local-demo-user"
```

The runner accepts:

```text
runOrchestrator.ts "<query>" "<userId>"
```

For OpenClaw, use the installed `idx-exchange-orchestrator` skill. The skill passes the raw query and user ID through `exec.env` as `IDX_EXCHANGE_QUERY` and `IDX_EXCHANGE_USER_ID`, sets the IDX Exchange project as the working directory, and invokes the runner without interpolating user text into shell source.

The Week 9 orchestrator recognizes search, market, recommendation, knowledge/RAG, mixed, and email-related requests. Recommendations require a previous property search for the same user ID.

## Key features

### Property search

Natural-language filters are parsed and passed to parameterized searches over `rets_property`. Results are formatted for text or later WhatsApp presentation.

### Conversational memory

`Week4/sessionMemory.ts` stores per-user search context locally. Follow-up and recommendation flows use the same user/session identifier.

### Market analytics

`Week5` computes aggregate prices, DOM, price-per-square-foot, list-to-close metrics, and monthly trends from `california_sold`.

### Semantic search

`Week6` creates 768-dimensional listing/query embeddings and ranks active properties by cosine similarity. Existing vectors are stored locally in `Week6/listing_embeddings.json`; the file is not modified by the recommendation fallback path.

### Recommendations

`Week7/recommendation_engine.py` combines structured similarity and embedding similarity, then applies comparable-sales validation. Stored and generated vectors must be exactly 768 finite numeric values. No fabricated or random fallback embeddings are used.

### RAG

`Week8` loads Markdown/text sources, chunks documents into 600-character chunks with 100-character overlap, creates embeddings, and retrieves relevant chunks. `Week9/runRag.py` provides the orchestrator subprocess entry point.

### Multi-agent orchestration

`Week9/orchestrator.ts` routes requests through the registry in `Week9/agentRegistry.ts`. The specialized paths are property search, market statistics, recommendations, RAG knowledge retrieval, and email drafting. Mixed requests can combine search and market work.

### WhatsApp/OpenClaw

The intended Week 10 path is:

```text
WhatsApp → OpenClaw channel → idx-exchange-orchestrator skill
         → runOrchestrator.ts → specialized agents → formatted response
```

The project skill documents this route. Live WhatsApp delivery and current Gateway behavior must be verified in the deployment environment rather than inferred from local source code.

### Email approval workflow

Week 11 email workflows create drafts only:

1. Create a pending draft.
2. View the draft and set a recipient explicitly.
3. Approve or reject the draft.
4. Request sending, which creates a short-lived confirmation request.
5. Confirm sending explicitly.

Only the final confirmation can claim a draft for sending. SMTP delivery is isolated in `Week9/emailSender.ts`. Approved drafts are not automatically sent, and delivery is only marked successful when the sender reports success. Draft storage records status, timestamps, message ID when available, and accepted-recipient count.

## Tests

The repository contains focused local/mock tests. Representative commands are:

```bash
# TypeScript orchestration and email safety tests
node --experimental-strip-types Week9/test_orchestrator.ts
node --experimental-strip-types Week9/test_emailDraftStorage.ts
node --experimental-strip-types Week9/test_emailSender.ts
node --experimental-strip-types Week9/test_newListingAlerts.ts
node --experimental-strip-types Week9/test_weeklyMarketReport.ts
node --experimental-strip-types Week9/test_propertySummary.ts
node --experimental-strip-types Week9/test_recommendationDigest.ts
node --experimental-strip-types Week9/test_recommendation_subprocess_boundary.ts

# Python local/mock tests
Week6/.venv312/bin/python Week8/test_document_chunker.py
Week6/.venv312/bin/python Week7/test_recommendation_engine_mock.py
Week6/.venv312/bin/python Week7/test_recommendation_diagnostics.py
Week6/.venv312/bin/python Week9/test_recommendation_runner_diagnostics.py
```

Verified local results include passing Week 7 recommendation mock/diagnostic tests, Week 9 orchestration and email workflow tests, subprocess-boundary tests, and Week 8 chunking tests. Tests that require live MySQL, Gemini, SMTP, or WhatsApp are not represented as passing local tests.

## Safety controls

- User-controlled SQL values are passed through parameters in the audited search/report paths.
- Email drafts are ownership-checked and stored with atomic writes.
- Recipient assignment, approval, and send confirmation are separate actions.
- Confirmation is short-lived and single-use.
- Rejected, sending, and sent drafts cannot be claimed again.
- No credentials, API keys, email bodies, or personal phone numbers should be printed in diagnostics.
- Recommendation vectors are rejected unless they contain exactly 768 finite numeric values.
- Tests use isolated temporary draft storage and mocked SMTP transports.
- The Week 10 demo uses temporary draft storage and explicitly states that no email is sent.

## Known limitations and current verification status

- **Live recommendations: BLOCKED.** The controlled run for listing `1113056806` failed before Gemini during target listing lookup because the configured MySQL server could not be reached (`DatabaseError`, MySQL code 2003). The listing was not verified and no real recommendation or comp validation was returned.
- **Live MySQL analytics/search: UNVERIFIED in the current audit.** The code and local tests exist, but current server accessibility prevents claiming live results.
- **Live Gemini/RAG: UNVERIFIED.** The RAG pipeline requires network/API access and was not claimed as a successful live answer.
- **Live SMTP: UNVERIFIED.** Email sender tests use mocked transports; no real email was sent for this README.
- **Live WhatsApp: UNVERIFIED in this repository audit.** The OpenClaw skill and intended route are documented, but Gateway/channel behavior must be tested in the running deployment.
- **Capstone documentation:** the Week 1 diagram exists, but a current full architecture diagram, schema annotation document, backup demo recording, and written reflection are still separate completion items.
- Some older Week 4/5 tests use extensionless TypeScript imports that do not run under the available native Node command. Existing broad TypeScript checks also report module/type configuration issues.
- A universal 50-record maximum across every user-facing query path still needs an explicit shared guard and regression test.

## Demo instructions

For a safe local demonstration of the implemented workflow:

```bash
node --experimental-strip-types Week10/liveDemo.ts
```

The demo attempts, in order:

1. A property search for three-bedroom Irvine homes under one million dollars.
2. Irvine market analytics.
3. A market-statistics email draft preview using temporary draft storage.
4. An optional recommendation step only when `DEMO_INCLUDE_RECOMMENDATIONS=1`; this step must be labeled blocked if MySQL or Gemini is unavailable.

The demo does not send email and does not modify the production draft file. For WhatsApp/OpenClaw demonstration, use the installed `idx-exchange-orchestrator` skill and test one message at a time. Do not claim recommendation success, SMTP delivery, or WhatsApp receipt without direct evidence from the running environment.

## Further documentation

- `IDX_EXCHANGE_FULL_AUDIT_REPORT.md` — repository audit, evidence, limitations, and prioritized work.
- `Week10/Week10_Test_Report.md` — recorded Week 10 integration results and known recommendation limitation.
- `Week9/idx-exchange-orchestrator/SKILL.md` — OpenClaw invocation and email-draft behavior.
- `Week1/Workflow Architecture.png` — original architecture diagram.
- `AI_Agentic_Engineer_Intern_Handbook_2026_v2.pdf` — internship requirements and capstone acceptance criteria.
