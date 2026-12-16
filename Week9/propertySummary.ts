import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getSession, type UserSession } from "../Week4/sessionMemory.ts";
import { emailDraftAgent } from "./emailDraftAgent.ts";
import {
  saveDraft,
  type EmailDraftRecord,
} from "./emailDraftStorage.ts";
import type { EmailDraftResult } from "./agentRegistry.ts";

const execFileAsync = promisify(execFile);

export interface SelectedProperty {
  L_ListingID: string | number;
  L_Address?: string | null;
  L_City?: string | null;
  L_SystemPrice?: number | null;
  bedrooms?: number | null;
  bathrooms?: string | number | null;
  squareFeet?: number | null;
  propertyType?: string | null;
  photoCount?: number | null;
}

export interface ValidatedPriceAssessment {
  comp_price?: number | null;
  avg_price_per_sqft?: number | null;
  list_price?: number | null;
  comp_count?: number | null;
  delta_pct?: number | null;
  message?: string;
}

type SessionReader = (userId: string) => UserSession;
type AssessmentRunner = (
  property: SelectedProperty
) => Promise<ValidatedPriceAssessment | null>;
type DraftCreator = (content: string) => Promise<EmailDraftResult | string>;

export interface PropertySummaryDependencies {
  getSession?: SessionReader;
  validatePrice?: AssessmentRunner;
  createDraft?: DraftCreator;
  now?: () => Date;
}

async function runValidatedPriceAssessment(
  property: SelectedProperty
): Promise<ValidatedPriceAssessment | null> {
  if (
    !property.L_City ||
    property.squareFeet == null ||
    property.squareFeet <= 0 ||
    property.L_SystemPrice == null ||
    property.L_SystemPrice <= 0 ||
    !property.propertyType
  ) {
    return null;
  }

  try {
    const { stdout } = await execFileAsync(
      "Week6/.venv312/bin/python",
      [
        "Week9/runCompValidation.py",
        String(property.L_City),
        String(property.squareFeet),
        String(property.L_SystemPrice),
        String(property.propertyType),
      ],
      { cwd: process.cwd() }
    );
    return JSON.parse(stdout) as ValidatedPriceAssessment;
  } catch {
    return null;
  }
}

function formatValue(value: string | number | null | undefined): string {
  return value == null || value === "" ? "Unavailable" : String(value);
}

function formatCurrency(value: number | null | undefined): string {
  return value == null
    ? "Unavailable"
    : `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function formatPropertySummary(
  property: SelectedProperty,
  assessment: ValidatedPriceAssessment | null
): string {
  const photoLine = property.photoCount == null
    ? "Photo references: Unavailable; no photo URLs are present in the selected listing data."
    : `Photo references: ${property.photoCount} photo(s) are reported; photo URLs are not present and no photos are attached.`;

  const assessmentLine = assessment?.comp_price != null && assessment.comp_count
    ? [
        "Validated comparable-property price assessment:",
        `Comparable sales used: ${assessment.comp_count}`,
        `Estimated comparable value: ${formatCurrency(assessment.comp_price)}`,
        `Average comparable price per sq. ft.: ${formatCurrency(assessment.avg_price_per_sqft)}`,
        `Difference from list price: ${formatValue(assessment.delta_pct)}%`,
      ].join("\n")
    : `Validated comparable-property price assessment: Unavailable${assessment?.message ? ` — ${assessment.message}` : "."}`;

  return [
    `Listing ID: ${formatValue(property.L_ListingID)}`,
    `Address: ${formatValue(property.L_Address)}, ${formatValue(property.L_City)}`,
    `Listing price: ${formatCurrency(property.L_SystemPrice)}`,
    `Beds: ${formatValue(property.bedrooms)} | Baths: ${formatValue(property.bathrooms)} | Sq. Ft.: ${formatValue(property.squareFeet)}`,
    `Property type: ${formatValue(property.propertyType)}`,
    photoLine,
    "",
    assessmentLine,
  ].join("\n");
}

export async function createPropertySummaryDraft(
  userId: string,
  listingId: string,
  dependencies: PropertySummaryDependencies = {}
): Promise<EmailDraftRecord> {
  if (!userId || userId === "openclaw-user") {
    throw new Error("A verified user session is required.");
  }

  const session = (dependencies.getSession ?? getSession)(userId);
  const property = (session.lastResults ?? []).find(
    (candidate) =>
      String((candidate as SelectedProperty).L_ListingID) === listingId
  ) as SelectedProperty | undefined;

  if (!property) {
    throw new Error("The selected property is not available in the user's search results.");
  }

  const validatePrice = dependencies.validatePrice ?? runValidatedPriceAssessment;
  const assessment = await validatePrice(property);
  const createDraft = dependencies.createDraft ?? emailDraftAgent;
  const now = dependencies.now ?? (() => new Date());
  const draftResult = await createDraft(
    `Subject: Property summary — ${listingId}\n\n${formatPropertySummary(property, assessment)}`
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
