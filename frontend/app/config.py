import os
from pathlib import Path
from datetime import timedelta



class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY')
    DB_URL = os.environ.get('DB_URL')
    DB_USER = os.environ.get('DB_USER')
    DB_PASS = os.environ.get('DB_PASS')
    ADMIN_USER = os.environ.get('ADMIN_USER')
    ADMIN_PASS = os.environ.get('ADMIN_PASS')
    PORT = int(os.environ.get('PORT', 5000))
    PERMANENT_SESSION_LIFETIME = timedelta(days=1)
    BASE_DIR = Path(__file__).parent
    DATA_DIR = BASE_DIR / "static" / "data"
    FRONTEND_DIR = BASE_DIR / "static"

print("CONFIG BASE_DIR: ", Config.BASE_DIR)
print("CONFIG DATA_DIR: ", Config.DATA_DIR)
print("CONFIG FRONTEND_DIR: ", Config.FRONTEND_DIR)