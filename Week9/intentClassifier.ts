
export type Intent =
  | "search"
  | "market"
  | "recommend"
  | "knowledge"
  | "mixed";

export function classifyIntent(query: string): Intent {
  const text = query.toLowerCase();

  const hasSearch =
    /\b(find|search|list|homes|houses|properties|property listings)\b/.test(text);

  const hasMarket =
    /\b(market|prices|pricing|trends|appreciation|median|average sale|days on market|comps)\b/.test(text);

  const hasRecommend =
    /\b(recommend|similar properties|similar homes|alternatives)\b/.test(text);

  const hasKnowledge =
    /\b(what is|what does|explain|define|meaning of|how does|difference between)\b/.test(text);

  // A request involving both property search and market analysis.
  if (hasSearch && hasMarket) {
    return "mixed";
  }

  if (hasRecommend) {
    return "recommend";
  }

  if (hasMarket) {
    return "market";
  }

  if (hasKnowledge) {
    return "knowledge";
  }

  if (hasSearch) {
    return "search";
  }

  return "knowledge";
}
