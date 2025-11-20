import requests

from flask import current_app, request
from requests.auth import HTTPBasicAuth

from app.config import Config
from app.extensions import sessions



def execute_remote_query(sql_query):
    """Helper to execute SQL on the remote DuckDB instance."""
    if not Config.DB_USER or not Config.DB_PASS:
        return None

    try:
        response = requests.post(
            Config.DB_URL,
            headers={'accept': 'application/json', 'Content-Type': 'application/json'},
            json={'sql': sql_query},
            auth=HTTPBasicAuth(Config.DB_USER, Config.DB_PASS),
            timeout=5
        )
        if response.status_code == 200:
            return response.json()
        else:
            current_app.logger.error(f"DB Error {response.status_code}: {response.text}")
            return None
    except Exception as e:
        current_app.logger.error(f"DB Connection Failed: {e}")
        return None

def log_user_to_db(username, session_id, user_id):
    safe_user = username.replace("'", "''")
    safe_sid = session_id.replace("'", "''")
    ip = request.remote_addr
    user_agent = request.headers.get('User-Agent', '')[:100].replace("'", "''")
    
    sql = f"""
    INSERT INTO users (username, session_id, socket_id, ip_address, user_agent, joined_at)
    VALUES ('{safe_user}', '{safe_sid}', '{user_id}', '{ip}', '{user_agent}', current_timestamp);
    """
    execute_remote_query(sql)

def save_server_stats():
    try:
        active_sessions = len(sessions)
        active_users = sum(len(s['users']) for s in sessions.values())
        sql = f"""
        INSERT INTO server_stats (active_sessions, active_users, recorded_at)
        VALUES ({active_sessions}, {active_users}, current_timestamp);
        """
        execute_remote_query(sql)
    except Exception as e:
        print(f"Failed to save stats: {e}")

def init_db():
    current_app.logger.info("Initializing Database Schema...")
    
    execute_remote_query("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        username VARCHAR,
        session_id VARCHAR,
        socket_id VARCHAR,
        ip_address VARCHAR,
        user_agent VARCHAR,
        joined_at TIMESTAMP
    );
    CREATE SEQUENCE IF NOT EXISTS users_id_seq;
    ALTER TABLE users ALTER COLUMN id SET DEFAULT nextval('users_id_seq');
    """)

    execute_remote_query("""
    CREATE TABLE IF NOT EXISTS server_stats (
        id INTEGER PRIMARY KEY,
        active_sessions INTEGER,
        active_users INTEGER,
        recorded_at TIMESTAMP
    );
    CREATE SEQUENCE IF NOT EXISTS server_stats_id_seq;
    ALTER TABLE server_stats ALTER COLUMN id SET DEFAULT nextval('server_stats_id_seq');
    """)

    execute_remote_query("""
    CREATE TABLE IF NOT EXISTS page_visits (
        id INTEGER PRIMARY KEY,
        path VARCHAR,
        method VARCHAR,
        ip_address VARCHAR,
        user_agent VARCHAR,
        referrer VARCHAR,
        status_code INTEGER,
        visited_at TIMESTAMP
    );
    CREATE SEQUENCE IF NOT EXISTS page_visits_id_seq;
    ALTER TABLE page_visits ALTER COLUMN id SET DEFAULT nextval('page_visits_id_seq');
    """)