# Week 6 — Embeddings & Vector Search

## Goal

Build a semantic property search system that accepts natural-language descriptions and returns the five most similar active property listings using embedding cosine similarity.

## Technology Used

- Python 3.12
- Google Gemini Embeddings (`gemini-embedding-001`)
- NumPy
- Scikit-learn
- MySQL
- JSON

## Implementation

### 1. Database Connection
Created `db_connection.py` to connect Python to the existing MySQL database and retrieve active property listings.

### 2. Embedding Generation
Created `build_listing_embeddings.py` to:
- Retrieve active listings from `rets_property`.
- Combine property information into descriptive text.
- Generate 768-dimensional Gemini embeddings.
- Save embeddings in `listing_embeddings.json`.
- Merge new batches without duplicating listing IDs.

### 3. Semantic Search
Created `semantic_search.py` to:
- Generate embeddings for natural-language queries.
- Load saved property embeddings.
- Calculate cosine similarity.
- Rank properties by similarity.
- Return the top five matching active listings.
- Retrieve full property details from MySQL.

### 4. Testing

Successfully generated and verified 650 property embeddings.

Dataset verification:
- Total listings: 650
- Unique listings: 650
- Embedding dimensions: 768
- Duplicate listings: 0
- Consistent dimensions: True

Three semantic search tests were completed:

**Test 1:**
Query: Charming family home with mountain views, spacious backyard, and modern features.

Result: Returned five property matches with mountain views and natural surroundings.

**Test 2:**
Query: Modern coastal condo with ocean views and two bedrooms.

Result: Returned condominium listings with two bedrooms and descriptions mentioning oceanfront, beachfront, and coastal views.

**Test 3:**
Query: Single-story family home with a large backyard and four bedrooms.

Result: Returned five four-bedroom single-family property matches, including a single-story home with a spacious backyard.

All three tests successfully returned five results with property details and similarity scores.

## Files Created

- `db_connection.py`
- `build_listing_embeddings.py`
- `semantic_search.py`
- `test_db_connection.py`
- `test_gemini.py`
- `test_semantic_search.py`
- `listing_embeddings.json` (local dataset; excluded from Git)
- `requirements.txt`
- `.env` (excluded from Git)
- `.gitignore`

## Security

The `.gitignore` file excludes:
- API credentials
- Python virtual environments
- Python cache files
- Local listing embeddings

## Deliverable Status

Completed the core semantic property search implementation and tested it using three different natural-language queries.

Note: The current demonstration uses 650 embedded listings rather than the complete active listing inventory.
