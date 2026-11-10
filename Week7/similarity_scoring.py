import numpy as np
from sklearn.metrics.pairwise import cosine_similarity


def calculate_similarity_score(target, candidate, target_emb, candidate_emb):
    """Calculate hybrid property similarity (60% structured, 40% semantic)."""

    score = 0.0

    # 1. Structured similarity (60%)
    price_diff = abs(float(target["L_SystemPrice"]) - float(candidate["L_SystemPrice"]))

    if price_diff < 50000:
        score += 20
    elif price_diff < 150000:
        score += 12
    elif price_diff < 300000:
        score += 5

    if target["L_Keyword2"] == candidate["L_Keyword2"]:
        score += 15

    if target["L_City"] == candidate["L_City"]:
        score += 15

    target_sqft = target["LM_Int2_3"]
    candidate_sqft = candidate["LM_Int2_3"]

    if target_sqft is not None and candidate_sqft is not None:
        sqft_diff = abs(float(target_sqft) - float(candidate_sqft))

        if sqft_diff < 300:
            score += 10
        elif sqft_diff < 700:
            score += 5

    # 2. Semantic similarity (40%)
    semantic_score = cosine_similarity(
        np.array(target_emb).reshape(1, -1), np.array(candidate_emb).reshape(1, -1)
    )[0][0]

    score += semantic_score * 40

    return round(float(score), 2)
