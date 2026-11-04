from semantic_search import semantic_search

# Natural-language property search
query = "Single-story family home with a large backyard and four bedrooms"

print("\nSearching for:", query)
print("\nTop 5 matching properties:\n")

results = semantic_search(query, top_n=5)

for rank, result in enumerate(results, start=1):
    print(f"{rank}. Listing ID: {result['listing_id']}")
    print(f"   Similarity Score: {result['similarity_score']}")
    print(f"   Property Type: {result['property_type']}")
    print(f"   City: {result['city']}")
    print(f"   Bedrooms: {result['bedrooms']}")
    print(f"   Bathrooms: {result['bathrooms']}")
    print(f"   Square Feet: {result['square_feet']}")
    print(f"   Price: ${result['price']}")
    print(f"   Description: {result['description'][:200]}")
    print()
