import logging
import os
import traceback

from logging.handlers import RotatingFileHandler
from flask import Flask, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from app.config import Config
from app.extensions import socketio
from app.database import execute_remote_query, init_db



def create_app():
    web_app = Flask(__name__)
    web_app.config.from_object(Config)
    
    # Initialize Extensions
    CORS(web_app)
    socketio.init_app(web_app)

    # --- Logging Setup ---
    if not os.path.exists('logs'):
        os.makedirs('logs')

    log_formatter = logging.Formatter('[%(asctime)s] %(levelname)s in %(module)s: %(message)s')
    
    file_handler = RotatingFileHandler('logs/server.log', maxBytes=1_000_000, backupCount=10)
    file_handler.setFormatter(log_formatter)
    file_handler.setLevel(logging.INFO)
    
    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(log_formatter)
    stream_handler.setLevel(logging.INFO)
    
    web_app.logger.addHandler(file_handler)
    web_app.logger.addHandler(stream_handler)
    web_app.logger.setLevel(logging.INFO)
    logging.getLogger('werkzeug').setLevel(logging.INFO)

    # --- Register Blueprints ---
    from app.routes import auth, main, admin, api
    web_app.register_blueprint(auth.bp)
    web_app.register_blueprint(main.bp)
    web_app.register_blueprint(admin.bp)
    web_app.register_blueprint(api.bp)

    # --- Import Sockets ---
    # This line was previously overwriting 'app'. 
    # Now that we use 'web_app', this is safe.
    import app.sockets

    # --- Global Error Handler ---
    @web_app.errorhandler(Exception)
    def handle_exception(e):
        if isinstance(e, HTTPException): return e
        tb = traceback.format_exc()
        web_app.logger.error(f"INTERNAL SERVER ERROR: {str(e)}\n{tb}")
        return "Internal Server Error", 500

    # --- Request Logging ---
    @web_app.after_request
    def log_request_info(response):
        if request.path.startswith('/static') or request.path.startswith('/admin/logs') or request.path == '/favicon.ico':
            return response
        
        if Config.DB_USER:
            path = request.path
            method = request.method
            ip = request.remote_addr
            ua = request.headers.get('User-Agent', '')[:200].replace("'", "''")
            status = response.status_code
            sql = f"""
            INSERT INTO page_visits (path, method, ip_address, user_agent, status_code, visited_at)
            VALUES ('{path}', '{method}', '{ip}', '{ua}', {status}, current_timestamp);
            """
            try: execute_remote_query(sql)
            except: pass
        return response

    # Initialize DB Schema on startup
    with web_app.app_context():
        if Config.DB_USER:
            try: init_db()
            except Exception as e: web_app.logger.warning(f"DB init warning: {e}")

    return web_app