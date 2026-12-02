import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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


export async function recommendationAgent(
  userId: string
): Promise<string> {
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

  const { stdout } = await execFileAsync(
    "Week6/.venv312/bin/python",
    [
      "Week9/runRecommendation.py",
      String(firstProperty.L_ListingID),
    ],
    { cwd: process.cwd() }
  );

  const recommendations = JSON.parse(stdout);

  if (recommendations.length === 0) {
    return "No similar properties were found.";
  }

  return JSON.stringify(recommendations, null, 2);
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
