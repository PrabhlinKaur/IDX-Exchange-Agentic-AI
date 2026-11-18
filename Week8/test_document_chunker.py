from document_chunker import chunk_text

# Create sample text longer than 600 characters
sample_text = "Real estate market analysis. " * 30

chunks = chunk_text(sample_text)

print("Total chunks:", len(chunks))
print("First chunk length:", len(chunks[0]))
print("Second chunk length:", len(chunks[1]))

# Verify the 100-character overlap
print("Overlap verified:", chunks[0][-100:] == chunks[1][:100])
