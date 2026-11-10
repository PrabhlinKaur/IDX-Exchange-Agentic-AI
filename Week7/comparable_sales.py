from db_connection import get_connection


def validate_with_comps(city, sqft, price, property_type):
    """Estimate property value using recent comparable sales."""

    if (
        not city
        or not property_type
        or not sqft
        or sqft <= 0
        or not price
        or price <= 0
    ):
        raise ValueError("City, valid square footage, and price are required.")

    connection = get_connection()
    cursor = connection.cursor(dictionary=True)

    try:
        query = """
            SELECT
                AVG(ClosePrice / NULLIF(LivingArea, 0)) AS avg_ppsf,
                COUNT(*) AS comp_count
            FROM california_sold
            WHERE City = %s
              AND PropertySubType = %s
              AND ClosePrice > 0
              AND LivingArea BETWEEN %s AND %s
              AND LivingArea > 0
              AND CloseDate >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
        """

        cursor.execute(query, (city, property_type, sqft * 0.8, sqft * 1.2))

        result = cursor.fetchone()

        avg_ppsf = result["avg_ppsf"]
        comp_count = result["comp_count"]

        if not avg_ppsf or comp_count == 0:
            return {
                "comp_price": None,
                "avg_price_per_sqft": None,
                "list_price": price,
                "comp_count": comp_count,
                "delta_pct": None,
                "message": "No comparable sales found.",
            }

        comp_price = float(avg_ppsf) * sqft
        delta_pct = ((price - comp_price) / comp_price) * 100

        return {
            "comp_price": round(comp_price),
            "avg_price_per_sqft": round(float(avg_ppsf), 2),
            "list_price": price,
            "comp_count": comp_count,
            "delta_pct": round(delta_pct, 1),
        }

    finally:
        cursor.close()
        connection.close()
