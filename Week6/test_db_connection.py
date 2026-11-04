from db_connection import get_connection

try:
    connection = get_connection()

    if connection.is_connected():
        print("MySQL connection successful!")

        cursor = connection.cursor()
        cursor.execute("SELECT DATABASE()")
        database = cursor.fetchone()

        print("Connected database:", database[0])

        cursor.close()
        connection.close()

except Exception as error:
    print("Database connection failed.")
    print("Error:", error)
