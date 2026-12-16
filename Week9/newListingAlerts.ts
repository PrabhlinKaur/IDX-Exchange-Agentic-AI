import { randomUUID } from "node:crypto";
import {
  findNewListings,
  type PropertyFilters,
} from "../Week3/propertyQueries.ts";
import { getSession, type UserSession } from "../Week4/sessionMemory.ts";
import { emailDraftAgent } from "./emailDraftAgent.ts";
import {
  saveDraftIfAbsent,
  type EmailDraftRecord,
} from "./emailDraftStorage.ts";
import type { EmailDraftResult } from "./agentRegistry.ts";

export interface NewListingAlertListing {
  L_ListingID: string | number;
  L_Address?: string | null;
  L_City?: string | null;
  L_SystemPrice?: number | null;
  bedrooms?: number | null;
  bathrooms?: string | number | null;
  squareFeet?: number | null;
  propertyType?: string | null;
  photoCount?: number | null;
  listingDate?: string | null;
}

type ListingFinder = (
  filters: PropertyFilters,
  since: Date,
  pageSize?: number
) => Promise<NewListingAlertListing[]>;

type DraftCreator = (content: string) => Promise<EmailDraftResult | string>;

export interface NewListingAlertDependencies {
  findListings?: ListingFinder;
  createDraft?: DraftCreator;
  getSession?: (userId: string) => UserSession;
  now?: () => Date;
}

function getSavedSearchFilters(session: UserSession): PropertyFilters {
  return {
    city: session.city,
    maxPrice: session.maxPrice,
    beds: session.beds,
    baths: session.baths,
    type: session.type,
    pool: session.pool === undefined ? null : session.pool ? "True" : null,
  };
}

function formatListing(listing: NewListingAlertListing): string {
  return [
    `Address: ${listing.L_Address ?? "Address unavailable"}, ${listing.L_City ?? "City unavailable"}`,
    `Price: ${listing.L_SystemPrice == null ? "Price unavailable" : `$${listing.L_SystemPrice.toLocaleString("en-US")}`}`,
    `Beds: ${listing.bedrooms ?? "N/A"} | Baths: ${listing.bathrooms ?? "N/A"} | Sq Ft: ${listing.squareFeet ?? "N/A"}`,
    `Type: ${listing.propertyType ?? "N/A"} | Photos: ${listing.photoCount ?? "N/A"}`,
    `Listing date: ${listing.listingDate ?? "Unavailable"}`,
  ].join("\n");
}

export async function createNewListingAlertDrafts(
  userId: string,
  since: Date,
  dependencies: NewListingAlertDependencies = {}
): Promise<EmailDraftRecord[]> {
  if (!userId || userId === "openclaw-user") {
    throw new Error("A verified user session is required.");
  }

  if (Number.isNaN(since.getTime())) {
    throw new Error("A valid start date is required.");
  }

  const sessionReader = dependencies.getSession ?? getSession;
  const filters = getSavedSearchFilters(sessionReader(userId));
  const findListings = dependencies.findListings ?? findNewListings;
  const createDraft = dependencies.createDraft ?? emailDraftAgent;
  const now = dependencies.now ?? (() => new Date());
  const listings = await findListings(filters, since, 50);
  const createdDrafts: EmailDraftRecord[] = [];

  for (const listing of listings) {
    const alertKey = `new-listing:${userId}:${String(listing.L_ListingID)}`;
    const draftResult = await createDraft(
      `Subject: New listing alert\n\nA new property matches your saved search:\n\n${formatListing(listing)}`
    );

    if (typeof draftResult === "string") {
      throw new Error("The email draft agent did not return a structured draft.");
    }

    const draft: EmailDraftRecord = {
      ...draftResult,
      draftId: draftResult.draftId || randomUUID(),
      userId,
      recipient: null,
      status: "pending_approval",
      createdAt: now().toISOString(),
      alertKey,
    };

    if (saveDraftIfAbsent(draft)) {
      createdDrafts.push(draft);
    }
  }

  return createdDrafts;
}
