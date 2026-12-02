import { getSession, updateSession } from "./sessionMemory.ts";
import { searchProperties, type PropertyFilters } from "../Week3/propertyQueries.ts";
import { formatProperties, type PropertyListing } from "../Week3/formatProperties.ts";

export async function searchFromSession(
  userId: string
): Promise<string> {
  const session = getSession(userId);

  const filters: PropertyFilters = {
    city: session.city ?? null,
    maxPrice: session.maxPrice ?? null,
    beds: session.beds ?? null,
    baths: session.baths ?? null,
    type: session.type ?? null,
    pool:
      session.pool === undefined
        ? null
        : session.pool
          ? "Yes"
          : "No",
  };

  const properties = await searchProperties(filters, 1);

  // Save the raw property records for Week9 recommendations.
  updateSession(userId, { lastResults: properties });

  return [
    "Active Property Results",
    "Page: 1",
    "",
    formatProperties(properties as PropertyListing[]),
  ].join("\n");
}
