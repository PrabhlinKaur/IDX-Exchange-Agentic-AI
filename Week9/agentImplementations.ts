import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const RECOMMENDATION_FALLBACK =
  "I couldn't generate similar-property recommendations because the required property data or embedding is unavailable. You can still search for properties or try recommendations again later.";

type RecommendationRunner = (
  file: string,
  args: string[],
  options: { cwd: string }
) => Promise<{ stdout: string; stderr?: string }>;

export interface RecommendationDiagnosticEvent {
  stage: string;
  status: string;
  exception_type?: string | null;
  category?: string | null;
  exit_code?: number | null;
  diagnostics_enabled?: boolean;
  embedding_present?: boolean;
  candidate_count?: number;
  recommendation_count?: number;
  validated_count?: number;
  embedding_dimension?: number;
}

type RecommendationDiagnosticLogger = (
  event: RecommendationDiagnosticEvent
) => void;

function emitRecommendationDiagnostics(
  text: string | undefined,
  logger: RecommendationDiagnosticLogger
): void {
  for (const line of (text ?? "").split("\n")) {
    try {
      const event = JSON.parse(line) as RecommendationDiagnosticEvent;
      if (event && typeof event.stage === "string") {
        logger(event);
      }
    } catch {
      // Ignore non-diagnostic stderr lines without exposing them.
    }
  }
}

function defaultRecommendationDiagnosticLogger(
  event: RecommendationDiagnosticEvent
): void {
  if (process.env.IDX_RECOMMENDATION_DIAGNOSTICS === "1") {
    console.error(`[idx-recommendation-diagnostic] ${JSON.stringify(event)}`);
  }
}

import { parsePropertyQuery } from "../Week2/property-search/scripts/propertySearch.ts";
import { searchProperties } from "../Week3/propertyQueries.ts";
import { formatProperties, type PropertyListing } from "../Week3/formatProperties.ts";
import { generateMarketReport } from "../Week5/marketStatisticsAgent.ts";
import { emailDraftAgent } from "./emailDraftAgent.ts";
import { getSession, updateSession } from "../Week4/sessionMemory.ts";

export async function propertySearchAgent(
  query: string,
  userId: string
): Promise<string> {
  const filters = await parsePropertyQuery(query);
  const properties = await searchProperties(filters, 1);
  updateSession(userId, { lastResults: properties });

  return formatProperties(properties as PropertyListing[]);
}

export async function marketStatsAgent(
  query: string
): Promise<string> {
  const cityMatch = query.match(/\bin\s+([a-z\s]+?)(?=\s+(?:and|but|while)\b|[?.!,]|$)/i);
  const city = cityMatch?.[1]?.trim();

  if (!city) {
    return "Please specify a city for the market statistics report.";
  }

  return generateMarketReport(city);
}


export async function runRecommendationForListing(
  listingId: string | number,
  runner: RecommendationRunner = execFileAsync,
  diagnosticLogger: RecommendationDiagnosticLogger = defaultRecommendationDiagnosticLogger
): Promise<string> {
  try {
    const { stdout, stderr } = await runner(
      "Week6/.venv312/bin/python",
      ["Week9/runRecommendation.py", String(listingId)],
      { cwd: process.cwd() }
    );

    emitRecommendationDiagnostics(stderr, diagnosticLogger);

    const recommendations = JSON.parse(stdout);

    if (recommendations.length === 0) {
      return "No similar properties were found.";
    }

    return JSON.stringify(recommendations, null, 2);
  } catch (error) {
    const childError = error as NodeJS.ErrnoException & { stderr?: string };
    emitRecommendationDiagnostics(childError.stderr, diagnosticLogger);
    if (childError.code !== undefined) {
      diagnosticLogger({
        stage: "recommendation_subprocess_transport",
        status: "failure",
        exception_type: "ChildProcessError",
        category: "subprocess",
        exit_code: typeof childError.code === "number" ? childError.code : null,
      });
    }
    return RECOMMENDATION_FALLBACK;
  }
}

export async function recommendationAgent(userId: string): Promise<string> {
  const session = getSession(userId);
  const lastResults = session.lastResults ?? [];

  if (lastResults.length === 0) {
    return "Please search for properties first so I can recommend similar listings.";
  }

  const firstProperty = lastResults[0] as {
    L_ListingID?: string | number;
  };

  if (!firstProperty?.L_ListingID) {
    return "The previous search did not contain a valid listing ID.";
  }

  return runRecommendationForListing(firstProperty.L_ListingID);
}



export async function ragAgent(
  query: string
): Promise<string> {
  const { stdout } = await execFileAsync(
    "Week6/.venv312/bin/python",
    ["Week9/runRag.py", query],
    { cwd: process.cwd() }
  );

  const result = JSON.parse(stdout);

    return [
    `Knowledge results for: ${result.question}`,
    `Retrieved chunks: ${result.retrieved_chunks}`,
    "",
    "Answer:",
    result.answer,
  ].join("\n");
}

export { emailDraftAgent };
