# Week 7 – Recommendation Engine

## Objective
Develop a recommendation engine that identifies the top five similar active property listings and validates their asking prices using historical California sold-property data.

## 1. Hybrid Similarity Scoring

Implemented a hybrid scoring system combining:

- Structured property similarity: 60%
- Semantic embedding similarity: 40%

Structured scoring considers:
- Listing price difference
- Number of bedrooms
- City match
- Square-footage difference

Semantic similarity uses the property embeddings generated during Week 6.

## 2. Comparable-Sales Price Validation

Implemented comparable-sales analysis using the `california_sold` MySQL table.

Filters include:
- Matching city
- Matching property subtype
- Living area within 80%–120% of the recommended property's square footage
- Sales from the previous six months
- Positive closing prices

Calculated:
- Average sold price per square foot
- Estimated comparable property price
- Number of comparable sales
- Percentage difference between asking price and estimated value

## 3. Recommendation Engine

Created the following Python files:

- `db_connection.py` – MySQL connection.
- `similarity_scoring.py` – Hybrid similarity scoring.
- `comparable_sales.py` – Comparable-sales price validation.
- `recommendation_engine.py` – Generates and ranks recommendations.
- `test_recommendation_engine.py` – Tests the recommendation engine.
- `week7_test_results.txt` – Records test results.

## 4. Testing

Test listing:
- Listing ID: 1118422731
- City: Beverly Hills
- Asking price: $3,950,000
- Status: Active

Successfully generated five active property recommendations.

### Final Test Results

| Listing ID | Similarity Score | City | Comparable Sales | Price Difference |
|---|---:|---|---:|---:|
| 1112903768 | 75.12 | Beverly Hills | 28 | +20.8% |
| 1076682487 | 67.27 | Monte Sereno | 6 | +18.8% |
| 1075544486 | 65.92 | Beverly Hills | 11 | +162.6% |
| 1107068250 | 65.34 | Los Angeles | 278 | +10.7% |
| 1096979054 | 57.71 | Big Bear City | 4 | -34.8% |

## 5. Observations

- Successfully generated and ranked five recommendations.
- Hybrid similarity scoring executed successfully.
- Comparable-sales validation returned results for all five recommendations.
- Property subtype filtering improved comparable-sales selection.
- Some properties showed substantial differences between asking prices and estimated comparable values.

## 6. Limitations

- Recommendations are based on the 650 saved property embeddings from Week 6, not the entire active listing inventory.
- Comparable-sales estimates use city, property subtype, square footage, and sale date.
- The current scoring function does not handle every possible missing or inconsistent property field.
- Comparable-sales estimates are indicative and should not be treated as formal appraisals.

## 7. Week 7 Outcome

Successfully implemented and tested a hybrid property recommendation engine with comparable-sales price validation using MySQL historical sold-property data.
