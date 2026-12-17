# IDX Exchange Schema Annotations

This document records the MLS fields used by the current repository implementation. Column types and descriptions marked “Handbook” come from `AI_Agentic_Engineer_Intern_Handbook_2026_v2.pdf`. The repository does not include a database schema dump, so runtime database types were not independently verified.

## Tables and relationship overview

### `rets_property`

Active MLS listings. Used for structured property search, new-listing alerts, selected-property summaries, listing embeddings, semantic search details, and recommendation candidates.

### `california_sold`

Completed sales and comparable transactions. Used for sold-property search, market analytics, monthly trends, and comparable-sales price assessments.

### Relationships

- Primary identifier relationship documented by the handbook: `rets_property.L_ListingID` ↔ `california_sold.ListingKey`.
- The handbook also describes market-level correlation by city, postal code, and coordinates. The current repository’s market and comparable queries use `City`; no current application query was found that joins the tables directly by postal code or coordinates.
- `Week7/comparable_sales.py` does not join to `rets_property`; it receives a selected property’s city, subtype, square footage, and price and filters `california_sold` directly.

## `rets_property` field annotations

| Database table | Exact column | Type | Business meaning | Used by | Current use |
|---|---|---|---|---|---|
| `rets_property` | `L_ListingID` | `VARCHAR` (Handbook) | MLS listing identifier | Week 3 search, Week 4 session memory, Week 6 embeddings, Week 7 recommendations, Week 9 email workflows | Selected listing identity, session context, candidate exclusion, embedding-file key, and draft display. It is the documented join key to `california_sold.ListingKey`. |
| `rets_property` | `L_Address` | `VARCHAR` (Handbook) | Full street address | Week 3 formatting, Week 9 new-listing/property-summary drafts | Displayed in listing cards and email drafts. |
| `rets_property` | `L_City` | `VARCHAR` (Handbook) | Listing city | Week 3 search, Week 5/9 routing, Week 6/7 embedding text and scoring, Week 9 drafts | Exact city filtering, display, structured similarity, and embedding input. |
| `rets_property` | `L_SystemPrice` | `INT` (Handbook) | Current list price | Week 3 search/formatting, Week 6 embeddings, Week 7 scoring, Week 9 drafts | Maximum-price filtering, display, price similarity, comp-assessment input, and embedding text. |
| `rets_property` | `L_Keyword2` | `INT` (Handbook) | Total bedrooms | Week 2 parser/Week 3 search, Week 6 embeddings, Week 7 scoring | Minimum-bedroom filtering, display, structured similarity, and embedding text. |
| `rets_property` | `LM_Dec_3` | `DECIMAL(4,1)` (Handbook) | Total bathrooms, including half baths | Week 3 search/formatting, Week 6 embeddings, Week 7 scoring input, Week 9 summaries | Minimum-bathroom filtering, display, structured similarity input, and embedding text. |
| `rets_property` | `LM_Int2_3` | `INT` (Handbook) | Approximate finished square feet | Week 3 search, Week 6 embeddings, Week 7 scoring, Week 9 comp validation | Minimum-square-foot filtering, display, structured similarity, embedding text, and comparable-sales range input. |
| `rets_property` | `L_Type_` | `VARCHAR` (Handbook) | Property subtype, such as `SingleFamilyResidence` or `Condominium` | Week 3 search, Week 6 embeddings, Week 7 scoring, Week 9 comp validation/drafts | Property-type filtering, display, structured similarity context, embedding text, and subtype match for comps. |
| `rets_property` | `L_Status` | `VARCHAR` (Handbook) | Listing status | Week 3 search, Week 6 embedding/search queries, Week 7 lookup/candidates | Filters rows to `Active`; the recommendation target and candidates must be active. |
| `rets_property` | `L_Remarks` | `MEDIUMTEXT` (Handbook) | Full listing description; handbook says it is full-text indexed | Week 6 embeddings/semantic search, Week 7 recommendations | Included in listing embedding text and returned as candidate description. Current Week 6 builder excludes null/blank remarks. |
| `rets_property` | `YearBuilt` | `INT` (Handbook) | Construction year | Week 6 embedding builder and Week 7 target lookup/text generation | Included in embedding input. It is not currently a user-facing search filter in the Week 3 query. |
| `rets_property` | `ListingContractDate` | Handbook schema lists a `DATE` field; exact source spelling is line-wrapped in the PDF | Listing agreement date | Week 3 `findNewListings`, Week 9 new-listing alerts | Filters listings newer than a supplied date and orders new-listing results. |
| `rets_property` | `PoolPrivateYN` | `VARCHAR` (Handbook) | Private-pool indicator | Handbook search specification; current Week 3 active query does not select it | The current `propertyQueries.ts` implementation does not use this column, although the handbook target architecture specifies pool filtering. |
| `rets_property` | `ViewYN` | `VARCHAR` (Handbook) | Notable-view indicator | Handbook search specification; current Week 3 active query does not select it | The current `propertyQueries.ts` implementation does not use this column, although the handbook target architecture specifies view filtering. |
| `rets_property` | `PhotoCount` | `INT` (Handbook) | Number of listing photos | Week 9 property-summary data model | The Week 9 summary formatter can display a photo count when supplied by session data, but the current Week 3 search query does not select `PhotoCount`; runtime availability is not verified. |

### Active-listing fields documented but not currently verified in application use

The handbook also documents `id`, `L_DisplayId`, `L_Zip`, `L_Class`, `L_Keyword1`, `LMD_MP_Latitude`, `LMD_MP_Longitude`, `L_Photos`, listing-agent fields, office fields, `SubdivisionName`, `AssociationFee`, `AssociationAmenities`, `DaysOnMarket`, `FireplaceYN`, `View`, `LotSizeAcres`, `LotSizeSquareFeet`, `PreviousListPrice`, `StandardStatus`, `CountyOrParish`, `ParcelNumber`, `Cooling`, `Heating`, `ArchitecturalStyle`, and `ModificationTimestamp`. Their database meanings are documented in the handbook, but their use in the current repository’s executable query paths was not verified unless listed above.

## `california_sold` field annotations

| Database table | Exact column | Type | Business meaning | Used by | Current use |
|---|---|---|---|---|---|
| `california_sold` | `ListingKey` | `BIGINT` (Handbook) | Sold-record listing identifier | Week 3 sold search, handbook join model | Returned as the sold listing identifier and documented as the join counterpart to `rets_property.L_ListingID`. |
| `california_sold` | `ClosePrice` | `DOUBLE` (Handbook) | Final sale price | Week 3 sold search, Week 5 analytics/trends, Week 7 comp validation | Price filtering, average/median sale price, price-per-square-foot, sale-to-list calculation, comp price estimation, and display aliasing. |
| `california_sold` | `CloseDate` | `VARCHAR` containing `YYYY-MM-DD` (Handbook) | Transaction close date | Week 3 sold search, Week 5 analytics/trends, Week 7 comps | Date filtering and parsing. Week 5 validates the string format and converts it with `STR_TO_DATE`; Week 7 uses a six-month date condition in the comp query. |
| `california_sold` | `OriginalListPrice` | `DOUBLE` (Handbook) | Original asking price | Handbook sold-comps specification | Not used by the current repository analytics or comp-validation queries; usage is not verified in executable code. |
| `california_sold` | `ListPrice` | `DOUBLE` (Handbook) | List price at contract time | Week 5 market statistics | Used to calculate the average sale-to-list percentage: `ClosePrice / ListPrice * 100`, excluding non-positive list prices. |
| `california_sold` | `DaysOnMarket` | `BIGINT` (Handbook) | Days from listing to contract | Week 5 analytics/trends | Average DOM, excluding negative values. |
| `california_sold` | `PropertyType` | `VARCHAR` (Handbook) | Broad property category | Week 5/7 queries | Market queries and comps restrict results to residential records where specified. |
| `california_sold` | `PropertySubType` | `VARCHAR` (Handbook) | Detailed property subtype | Week 3 sold search and Week 7 comp validation | Sold-search type filtering and exact subtype matching for comparable sales. |
| `california_sold` | `LivingArea` | `DOUBLE` (Handbook) | Finished living area in square feet | Week 3 sold search, Week 5 analytics, Week 7 comps | Square-foot filtering, average PPSF, positive-area guards, and comp range filtering at 80%–120% of the selected property’s size. |
| `california_sold` | `BedroomsTotal` | `DOUBLE` (Handbook) | Number of bedrooms | Week 3 sold search | Minimum-bedroom filtering and result aliasing. |
| `california_sold` | `BathroomsTotalInteger` | `DOUBLE` (Handbook; column name appears line-wrapped in the PDF) | Number of bathrooms | Week 3 sold search | Minimum-bathroom filtering and result aliasing. |
| `california_sold` | `YearBuilt` | `DOUBLE` (Handbook) | Construction year | Handbook sold-comps specification | Selected by the handbook’s reference query, but not used in the current repository’s active analytics calculations. |
| `california_sold` | `City` | `VARCHAR` (Handbook) | Property city | Week 3 sold search, Week 5 analytics/trends, Week 7 comps | Exact city filtering for sold searches, market reports, monthly trends, and comparable-sales validation. |
| `california_sold` | `UnparsedAddress` | `VARCHAR` (Handbook) | Full sold-property address | Week 3 sold search | Returned as the application’s sold-result address alias. |

### Sold-table fields documented but not currently verified in application use

The handbook also documents `LotSizeAcres`, `LotSizeSquareFeet`, `PostalCode`, `Latitude`, and `Longitude`. The handbook identifies postal code and coordinates as possible market-level correlation fields, but the current repository queries reviewed here do not use them. Their runtime values and types beyond the handbook are not independently verified.

## Feature-to-field map

### Property search

Current active-search filters in `Week3/propertyQueries.ts` use:

- `L_Status = 'Active'`
- `L_City`
- `L_SystemPrice`
- `L_Keyword2`
- `LM_Dec_3`
- `LM_Int2_3`
- `L_Type_`

`Week3/findNewListings()` additionally uses `ListingContractDate` and orders by it and `L_ListingID`. The query returns `L_ListingID`, `L_Address`, `L_City`, `L_SystemPrice`, `L_Keyword2`, `LM_Dec_3`, `LM_Int2_3`, and `L_Type_` with application aliases.

### Market analytics

`Week5/marketStatistics.ts` uses `City`, `ClosePrice`, `ListPrice`, `LivingArea`, `DaysOnMarket`, and `CloseDate`. It calculates total sales, average and median close price, average sale-to-list ratio, average PPSF, and average DOM.

`Week5/monthlyMarketTrends.ts` uses `City`, `CloseDate`, and `ClosePrice` to group sales by month over a 12-month window.

### Recommendations and comparable-sales validation

`Week7/recommendation_engine.py` retrieves active target/candidate fields:

- `L_ListingID`, `L_Type_`, `L_City`, `L_Keyword2`, `LM_Dec_3`, `LM_Int2_3`, `YearBuilt`, `L_SystemPrice`, and `L_Remarks`.

Structured scoring uses price, bedrooms, city, and square footage. Semantic scoring uses target and candidate vectors. `Week7/comparable_sales.py` queries `california_sold` by `City`, `PropertySubType`, positive `ClosePrice`, `LivingArea` range, and recent `CloseDate`; it calculates average close price per square foot, comp count, estimated comp price, and delta from the selected price.

### Semantic search and embeddings

`Week6/build_listing_embeddings.py` and `Week7/recommendation_engine.py` build property text from `L_Type_`, `L_City`, `L_Keyword2`, `LM_Dec_3`, `LM_Int2_3`, `YearBuilt`, `L_SystemPrice`, and `L_Remarks`. The saved embedding record is keyed by `L_ListingID`/`listing_id`; the current implementation requires exactly 768 finite numeric values. `Week6/semantic_search.py` uses the stored vector to rank active listing details.

The handbook describes `rets_property.L_Remarks` as the rich description field used for semantic search. The current implementation uses a broader combined property text, including remarks and structured fields.

## Data-quality assumptions and limitations

- `rets_property` recommendation and embedding flows assume required target fields are present and meaningful. The current Week 7 code rejects incomplete embedding input rather than fabricating a vector.
- `L_Status` must identify active records for active search and recommendation target/candidate lookup.
- `california_sold.CloseDate` is stored/handled as a date-formatted string in the current analytics code; malformed dates are excluded by regular-expression and conversion guards.
- Market calculations exclude non-positive prices, invalid dates, negative DOM values, and zero living area where the relevant query applies guards.
- Comparable validation is limited to the same city and property subtype with living area between 80% and 120% of the selected property and a recent six-month window.
- No live schema introspection was performed while creating this document. Runtime data types, nullability, indexes, foreign keys, exact collation, and actual join cardinality are therefore **Not verified**.
- The handbook documents `L_ListingID`/`ListingKey` as a logical join relationship. A database-enforced foreign key was not found in the repository and is **Not verified**.
- Photo URLs are not currently selected by the Week 3 active-listing query. `PhotoCount` may be available in handbook schema data, but actual URL availability in the current runtime result is **Not verified**.
- The full handbook schema contains more fields than the current application uses. This annotation intentionally separates documented schema fields from fields evidenced by current code.

