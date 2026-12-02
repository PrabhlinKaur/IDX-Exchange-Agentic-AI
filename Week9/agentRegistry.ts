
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
  ) => Promise<string>;
}
