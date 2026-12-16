# Real Estate Data Analyst Primer — Partial Reconstruction

> This is a partial reconstruction from historical indexed chunks, not the original standalone document. Missing sections are not recreated here.

## 3. List Price vs. Close Price: Why the Difference Matters

This distinction is one of the most important concepts for a real estate data analyst to internalize.

| Field Name | Example Value | What It Means |
| --- | --- | --- |
| `ListPrice` | What the seller wants | Marketing price; reflects seller expectations and agent strategy |
| `ClosePrice` | What the market will pay | The true transaction value; use this for price trend analysis |

The ratio of ClosePrice to ListPrice — often called the sale-to-list ratio — is a key market health indicator. A ratio above 1.0 (close > list) signals a competitive seller's market. This typically occurs when multiple buyers submit competing offers simultaneously, driving the final price above asking. In a bidding war, buyers may also waive contingencies to make their offer more attractive — a detail not captured in the price fields but visible in days-on-market patterns. A ratio below 1.0 signals buyer leverage or an overpriced listing.

### Example Calculation

```text
ListPrice: $875,000 | ClosePrice: $901,000
Sale-to-List Ratio: $901,000 ÷ $875,000 = 1.030 → sold 3% over asking
```

Aggregate this metric across ZIP codes and time periods and you have a powerful proxy for local market momentum.

## 8. Days on Market (DOM)

Days on Market is one of the most widely used metrics in real estate analytics. It measures how long a property has been listed before going under contract or selling. It is a direct indicator of demand — low DOM signals a hot market, high DOM signals soft demand or an overpriced listing.

### How It Is Calculated

DOM is typically calculated as the number of calendar days between the ListingContractDate and either the date the status changed to Pending or the CloseDate, depending on the platform. Some MLS systems also track Cumulative Days on Market (CDOM), which adds together DOM across multiple listing periods for the same property — useful for spotting properties that have been relisted after expiring or falling out of contract.

| Field Name | Example Value | What It Means |
| --- | --- | --- |
| DOM | Days on Market | Days from listing date to Pending or Close for a single listing period |
| CDOM | Cumulative Days on Market | Total days across all listing periods for the same property; resets only on ownership change |

### How to Interpret DOM

- **Very Low: 1–7 days:** Extremely competitive — likely received multiple offers quickly
- **Low: 8–30 days:** Healthy demand — normal for most active markets
- **Average: 31–60 days:** Moderate — may reflect seasonal slowdown or slight overpricing
- **High: 60+ days:** Weak demand — property may be overpriced, have condition issues, or face low buyer interest
