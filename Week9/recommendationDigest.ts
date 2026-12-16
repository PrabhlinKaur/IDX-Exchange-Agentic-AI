import { randomUUID } from "node:crypto";
import { getSession, type UserSession } from "../Week4/sessionMemory.ts";
import { emailDraftAgent } from "./emailDraftAgent.ts";
import { runRecommendationForListing } from "./agentImplementations.ts";
import {
  saveDraft,
  type EmailDraftRecord,
} from "./emailDraftStorage.ts";
import type { EmailDraftResult } from "./agentRegistry.ts";

export interface RecommendationRecord {
  listing_id?: string | number;
  similarity_score?: number | null;
  property_type?: string | null;
  city?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | string | null;
  square_feet?: number | null;
  price?: number | null;
  description?: string | null;
  price_assessment?: {
    comp_price?: number | null;
    avg_price_per_sqft?: number | null;
    comp_count?: number | null;
    delta_pct?: number | null;
    message?: string;
  } | null;
}

type RecommendationRunner = (
  listingId: string | number
) => Promise<string>;
type SessionReader = (userId: string) => UserSession;
type DraftCreator = (content: string) => Promise<EmailDraftResult | string>;

export interface RecommendationDigestDependencies {
  getSession?: SessionReader;
  getRecommendations?: RecommendationRunner;
  createDraft?: DraftCreator;
  now?: () => Date;
}

function formatCurrency(value: number | null | undefined): string {
  return value == null
    ? "Unavailable"
    : `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function formatRecommendation(
  recommendation: RecommendationRecord,
  index: number
): string {
  const assessment = recommendation.price_assessment;
  const hasValidatedAssessment = Boolean(
    assessment &&
      assessment.comp_price != null &&
      assessment.comp_count != null &&
      assessment.comp_count > 0
  );

  const assessmentText = hasValidatedAssessment
    ? [
        `Comparable sales used: ${assessment?.comp_count}`,
        `Validated comparable value: ${formatCurrency(assessment?.comp_price)}`,
        `Average comparable price per sq. ft.: ${formatCurrency(assessment?.avg_price_per_sqft)}`,
        `Difference from list price: ${assessment?.delta_pct ?? "Unavailable"}%`,
      ].join("\n")
    : "Validated comparable-sales price assessment: Unavailable.";

  return [
    `${index}. Listing ID: ${recommendation.listing_id ?? "Unavailable"}`,
    `Location: ${recommendation.city ?? "Unavailable"}`,
    `Price: ${formatCurrency(recommendation.price)}`,
    `Beds: ${recommendation.bedrooms ?? "Unavailable"} | Baths: ${recommendation.bathrooms ?? "Unavailable"} | Sq. Ft.: ${recommendation.square_feet ?? "Unavailable"}`,
    `Property type: ${recommendation.property_type ?? "Unavailable"}`,
    `Similarity score: ${recommendation.similarity_score ?? "Unavailable"}`,
    `Description: ${recommendation.description ?? "Unavailable"}`,
    assessmentText,
  ].join("\n");
}

function parseRecommendations(output: string): RecommendationRecord[] {
  try {
    const parsed: unknown = JSON.parse(output);
    return Array.isArray(parsed) ? (parsed as RecommendationRecord[]) : [];
  } catch {
    return [];
  }
}

export async function createRecommendationDigestDraft(
  userId: string,
  dependencies: RecommendationDigestDependencies = {}
): Promise<EmailDraftRecord> {
  if (!userId || userId === "openclaw-user") {
    throw new Error("A verified user session is required.");
  }

  const session = (dependencies.getSession ?? getSession)(userId);
  const lastResults = session.lastResults ?? [];
  const firstListing = lastResults[0] as { L_ListingID?: string | number } | undefined;
  const getRecommendations =
    dependencies.getRecommendations ?? runRecommendationForListing;

  let recommendations: RecommendationRecord[] = [];
  if (firstListing?.L_ListingID != null) {
    recommendations = parseRecommendations(
      await getRecommendations(firstListing.L_ListingID)
    );
  }

  const body = recommendations.length
    ? [
        `Personalized recommendations based on listing ${firstListing?.L_ListingID}:`,
        "",
        recommendations
          .map((recommendation, index) =>
            formatRecommendation(recommendation, index + 1)
          )
          .join("\n\n"),
      ].join("\n")
    : [
        "Personalized recommendations are currently unavailable.",
        firstListing?.L_ListingID == null
          ? "A previous property search with a valid listing ID is required."
          : "The recommendation engine did not return usable recommendation records.",
        "No listings, similarity scores, comparable sales, or valuation figures were added to this draft.",
      ].join("\n");

  const createDraft = dependencies.createDraft ?? emailDraftAgent;
  const now = dependencies.now ?? (() => new Date());
  const draftResult = await createDraft(
    `Subject: Personalized recommendation digest\n\n${body}`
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
  };

  saveDraft(draft);
  return draft;
}
