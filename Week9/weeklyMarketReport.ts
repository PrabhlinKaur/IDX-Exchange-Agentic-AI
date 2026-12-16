import { randomUUID } from "node:crypto";
import { generateMarketReport } from "../Week5/marketStatisticsAgent.ts";
import { emailDraftAgent } from "./emailDraftAgent.ts";
import {
  saveDraft,
  type EmailDraftRecord,
} from "./emailDraftStorage.ts";
import type { EmailDraftResult } from "./agentRegistry.ts";

type MarketReportGenerator = (city: string) => Promise<string>;
type DraftCreator = (content: string) => Promise<EmailDraftResult | string>;

export interface WeeklyMarketReportDependencies {
  generateReport?: MarketReportGenerator;
  createDraft?: DraftCreator;
  now?: () => Date;
}

export async function createWeeklyMarketReportDraft(
  userId: string,
  city: string,
  dependencies: WeeklyMarketReportDependencies = {}
): Promise<EmailDraftRecord> {
  if (!userId || userId === "openclaw-user") {
    throw new Error("A verified user session is required.");
  }

  const normalizedCity = city.trim();
  if (!normalizedCity || normalizedCity.toLowerCase() === "california") {
    throw new Error("Please specify a California city.");
  }

  const generateReport = dependencies.generateReport ?? generateMarketReport;
  const createDraft = dependencies.createDraft ?? emailDraftAgent;
  const now = dependencies.now ?? (() => new Date());
  const report = await generateReport(normalizedCity);
  const draftResult = await createDraft(
    `Subject: Weekly market report — ${normalizedCity}\n\n${report}`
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
