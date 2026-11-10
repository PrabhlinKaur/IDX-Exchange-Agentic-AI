from recommendation_engine import recommend_properties


test_listing_id = "1118422731"

results = recommend_properties(test_listing_id)

print("\nTOP 5 PROPERTY RECOMMENDATIONS")
print("=" * 60)

for index, property in enumerate(results, start=1):
    print(f"\nRecommendation #{index}")
    print(f"Listing ID: {property['listing_id']}")
    print(f"Similarity Score: {property['similarity_score']}")
    print(f"City: {property['city']}")
    print(f"Price: ${property['price']:,}")
    print(f"Bedrooms: {property['bedrooms']}")
    print(f"Square Feet: {property['square_feet']}")
    print("Price Assessment:", property["price_assessment"])
