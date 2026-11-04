import os
from dotenv import load_dotenv
from google import genai

# Load API key from .env
load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise ValueError("Gemini API key not found!")

# Connect to Gemini
client = genai.Client(api_key=api_key)

# Sample property description
property_description = """
Beautiful craftsman home with mountain views,
spacious backyard, hardwood floors, and a
quiet neighborhood.
"""

# Generate embedding
response = client.models.embed_content(
    model="gemini-embedding-001", contents=property_description
)

embedding = response.embeddings[0].values

print("Gemini embedding generated successfully!")
print("Embedding dimensions:", len(embedding))
print("First 5 values:", embedding[:5])
