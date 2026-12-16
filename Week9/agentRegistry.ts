
export interface EmailDraftResult {
  kind: "email_draft";
  status: "pending_approval";
  draftId: string;
  subject: string;
  body: string;
}

export type OrchestratorResult = string | EmailDraftResult;

export interface AgentRegistry {
  propertySearchAgent: (
    query: string,
    userId: string
  ) => Promise<string>;

  marketStatsAgent: (
    query: string
  ) => Promise<string>;

  recommendationAgent: (
    userId: string
  ) => Promise<string>;

  ragAgent: (
    query: string
  ) => Promise<string>;

  emailDraftAgent: (
    content: string
  ) => Promise<OrchestratorResult>;
}
