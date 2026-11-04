import os
from pathlib import Path
import mysql.connector
from dotenv import load_dotenv

# Load existing OpenClaw environment variables
env_path = Path.home() / "openclaw" / ".env"
load_dotenv(env_path)

# Read database configuration
db_config = {
    "host": os.getenv("MYSQL_HOST"),
    "user": os.getenv("MYSQL_USER"),
    "password": os.getenv("MYSQL_PASSWORD"),
    "database": os.getenv("MYSQL_DATABASE"),
}

# Validate required settings
for key, value in db_config.items():
    if not value:
        raise ValueError(f"Missing database setting: {key}")


# Create database connection
def get_connection():
    return mysql.connector.connect(**db_config)
