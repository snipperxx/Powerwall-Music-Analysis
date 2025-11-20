import os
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