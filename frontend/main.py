import ast

from flask import Flask, render_template, request, jsonify, session, redirect, url_for, flash
from flask_socketio import SocketIO, emit, join_room, leave_room
from flask_cors import CORS
from werkzeug.exceptions import HTTPException
import random
import string
import requests
from requests.auth import HTTPBasicAuth
import os
from datetime import datetime, timedelta
import sys
from functools import wraps
import traceback
from collections import Counter
import json

import logging 
from logging.handlers import RotatingFileHandler

# --- CONFIGURATION FROM ENV ---
SECRET_KEY = os.environ.get('SECRET_KEY')
DB_URL = os.environ.get('DB_URL')
DB_USER = os.environ.get('DB_USER')
DB_PASS = os.environ.get('DB_PASS')
ADMIN_USER = os.environ.get('ADMIN_USER')
ADMIN_PASS = os.environ.get('ADMIN_PASS')
PORT = int(os.environ.get('PORT'))

app = Flask(__name__)
app.config['SECRET_KEY'] = SECRET_KEY
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=1)
CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*")

# --- LOGGING CONFIGURATION ---
if not os.path.exists('logs'):
    os.makedirs('logs')

log_formatter = logging.Formatter('[%(asctime)s] %(levelname)s in %(module)s: %(message)s')

# File Handler
file_handler = RotatingFileHandler('logs/server.log', maxBytes=1_000_000, backupCount=10)
file_handler.setFormatter(log_formatter)
file_handler.setLevel(logging.INFO)

# Stream Handler (Console/Docker)
stream_handler = logging.StreamHandler()
stream_handler.setFormatter(log_formatter)
stream_handler.setLevel(logging.INFO)

# Root Logger Setup
root_logger = logging.getLogger()
root_logger.setLevel(logging.INFO)
del root_logger.handlers[:] 
root_logger.addHandler(file_handler)
root_logger.addHandler(stream_handler)

logging.getLogger('werkzeug').setLevel(logging.INFO)
app.logger.info('iama server startup - logging system initialized')

# --- GLOBAL ERROR HANDLER ---
@app.errorhandler(Exception)
def handle_exception(e):
    """
    Catches all exceptions, logs the traceback, and returns 500.
    Passes through standard HTTP errors (like 404).
    """
    if isinstance(e, HTTPException):
        return e
        
    # Log the full traceback
    tb = traceback.format_exc()
    app.logger.error(f"INTERNAL SERVER ERROR: {str(e)}\n{tb}")
    return "Internal Server Error", 500

def parse_list_string(s):
    """Robustly parses string representations of lists from the database."""
    if not s:
        return []
    try:
        # Safely evaluate string literal "['a', 'b']" to list ['a', 'b']
        return ast.literal_eval(s)
    except:
        # Fallback cleanup if ast fails
        return [x.strip() for x in s.replace('[','').replace(']','').replace("'",'').replace('"','').split(',') if x.strip()]

def get_genre_metadata():
    """Fetches genre mappings and colors robustly."""
    genre_to_group = {}
    group_colors = {}
    
    # 1. Group Names
    try:
        res_names = execute_remote_query("SELECT * FROM genre_names")
        group_id_map = {}
        if res_names and 'rows' in res_names:
            for row in res_names['rows']:
                # Assume id is index 0, name is index 1
                try: group_id_map[int(row[0])] = row[1]
                except: continue
    except:
        group_id_map = {}

    # 2. Genre Details - SELECT * to avoid column name errors
    try:
        res_details = execute_remote_query("SELECT * FROM genre_details")
        if res_details and 'rows' in res_details:
            for row in res_details['rows']:
                try:
                    # Expecting: genre (0), group_id (1), r (2), g (3), b (4)
                    raw_genre = row[0]
                    gid = int(row[1])
                    # Parse colors regardless of column name
                    r, g, b = row[2], row[3], row[4]
                    
                    group_name = group_id_map.get(gid, 'Miscellaneous')
                    genre_to_group[raw_genre] = group_name
                    
                    if group_name not in group_colors:
                        group_colors[group_name] = f"rgb({r},{g},{b})"
                except:
                    continue
    except Exception as e:
        app.logger.error(f"Genre details fetch failed: {e}")
                
    return genre_to_group, group_colors

# --- AUTHENTICATION ---
def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'logged_in' not in session:
            return redirect(url_for('login', next=request.url))
        return f(*args, **kwargs)
    return decorated_function

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form.get('username')
        password = request.form.get('password')
        
        if username == ADMIN_USER and password == ADMIN_PASS:
            session.permanent = True
            session['logged_in'] = True
            next_page = request.args.get('next')
            app.logger.info(f"Admin login successful: {username}")
            return redirect(next_page or url_for('admin_dashboard'))
        else:
            flash('Invalid credentials')
            app.logger.warning(f"Failed login attempt for user: {username} from {request.remote_addr}")
            
    return render_template('login.html')

@app.route('/logout')
def logout():
    session.pop('logged_in', None)
    return redirect(url_for('login'))

# --- DATABASE HELPER ---
def execute_remote_query(sql_query):
    """Helper to execute SQL on the remote DuckDB instance."""
    if not DB_USER or not DB_PASS:
        # Only log this error once per startup or sparingly to avoid spamming
        return None

    try:
        response = requests.post(
            DB_URL,
            headers={'accept': 'application/json', 'Content-Type': 'application/json'},
            json={'sql': sql_query},
            auth=HTTPBasicAuth(DB_USER, DB_PASS),
            timeout=5
        )
        if response.status_code == 200:
            return response.json()
        else:
            app.logger.error(f"DB Error {response.status_code}: {response.text}")
            return None
    except Exception as e:
        app.logger.error(f"DB Connection Failed: {e}")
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

def init_db():
    app.logger.info("Initializing Database Schema...")
    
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

# In-memory session storage
sessions = {}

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
        app.logger.error(f"Failed to save stats: {e}")

# --- HTTP REQUEST LOGGING ---
@app.after_request
def log_request_info(response):
    if request.path.startswith('/static') or request.path.startswith('/admin/logs') or request.path == '/favicon.ico':
        return response

    path = request.path
    method = request.method
    ip = request.remote_addr
    ua = request.headers.get('User-Agent', '')[:200].replace("'", "''")
    referrer = request.headers.get('Referer', '')[:200].replace("'", "''")
    status = response.status_code

    if DB_USER:
        sql = f"""
        INSERT INTO page_visits (path, method, ip_address, user_agent, referrer, status_code, visited_at)
        VALUES ('{path}', '{method}', '{ip}', '{ua}', '{referrer}', {status}, current_timestamp);
        """
        try:
            execute_remote_query(sql)
        except:
            pass 

    return response

def generate_session_id():
    return ''.join(random.choices(string.digits, k=6))

def cleanup_empty_sessions():
    empty_sessions = [sid for sid, data in sessions.items() if not data['users']]
    for sid in empty_sessions:
        del sessions[sid]

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/feature/<feature_name>')
def feature(feature_name):
    template_map = {
        "genre-classification": "genre-classification.html",
        "trends": "trends.html",
        "choropleth": "choropleth.html",
        "artist-network": "artist-network.html",
        "recommendations": "recommendations.html",
        "pattern-recognition": "pattern-recognition.html"
    }
    template_file = template_map.get(feature_name)
    if template_file:
        return render_template(template_file, page_title=feature_name.replace('-', ' '))
    else:
        return "page not found", 404
    

@app.route('/api/choropleth-data')
def api_choropleth_data():
    granularity = request.args.get('granularity', '30')
    genre_map, color_map = get_genre_metadata()
    output_data = []

    try:
        if granularity == '7':
            # WEEKLY DATA - Group stream_monthly_best by week
            sql = """
            SELECT 
                year, month, country, total_streams, track_name, artists, artist_genres,
                DATE_TRUNC('week', MAKE_DATE(year, month, 1)) as week_start
            FROM stream_monthly_best
            ORDER BY year, month, country
            """
            res = execute_remote_query(sql)
            
            if res and 'rows' in res:
                agg = {}  # (week, country) -> aggregated data
                
                for row in res['rows']:
                    try:
                        year = int(row[0])
                        month = int(row[1])
                        country = row[2]
                        streams = int(row[3])
                        track_name = row[4]
                        artists_list = parse_list_string(row[5])
                        genres_list = parse_list_string(row[6])
                        
                        # Use the week_start date (row[7])
                        date = str(row[7]).split('T')[0] if row[7] else f"{year}-{month:02d}-01"
                        
                        key = (date, country)
                        if key not in agg:
                            agg[key] = {'streams': 0, 'songs': {}, 'artists': {}, 'genres': {}}
                        
                        entry = agg[key]
                        entry['streams'] += streams
                        entry['songs'][track_name] = entry['songs'].get(track_name, 0) + streams
                        
                        for a in artists_list: 
                            entry['artists'][a] = entry['artists'].get(a, 0) + streams
                        
                        for g in genres_list:
                            group = genre_map.get(g, 'Miscellaneous')
                            entry['genres'][group] = entry['genres'].get(group, 0) + streams
                    except Exception as e:
                        app.logger.error(f"Weekly row parse error: {e}")
                        continue

                # Convert aggregation to list
                for (date, country), d in agg.items():
                    top_song = max(d['songs'], key=d['songs'].get) if d['songs'] else 'N/A'
                    top_artist = max(d['artists'], key=d['artists'].get) if d['artists'] else 'N/A'
                    top_genre = max(d['genres'], key=d['genres'].get) if d['genres'] else 'N/A'
                    
                    output_data.append({
                        'date': date,
                        'country': country,
                        'streams': d['streams'],
                        'top_song': top_song,
                        'top_artist': top_artist,
                        'top_genre': top_genre
                    })

        elif granularity == '30':
            # MONTHLY DATA
            sql = "SELECT year, month, country, total_streams, track_name, artists, artist_genres FROM stream_monthly_best"
            res = execute_remote_query(sql)
            
            if res and 'rows' in res:
                for row in res['rows']:
                    try:
                        year = int(row[0])
                        month = int(row[1])
                        date = f"{year}-{month:02d}-01"
                        country = row[2]
                        streams = int(row[3])
                        track_name = row[4]
                        artists_list = parse_list_string(row[5])
                        genres_list = parse_list_string(row[6])

                        top_artist = artists_list[0] if artists_list else 'N/A'
                        raw_genre = genres_list[0] if genres_list else None
                        top_genre = genre_map.get(raw_genre, 'Miscellaneous') if raw_genre else 'N/A'

                        output_data.append({
                            'date': date,
                            'country': country,
                            'streams': streams,
                            'top_song': track_name,
                            'top_artist': top_artist,
                            'top_genre': top_genre
                        })
                    except Exception as e:
                        app.logger.error(f"Monthly row parse error: {e}")
                        continue

        elif granularity == '365':
            # YEARLY DATA - Aggregate all months by year
            sql = """
            SELECT year, country, total_streams, track_name, artists, artist_genres
            FROM stream_monthly_best
            ORDER BY year, country
            """
            res = execute_remote_query(sql)
            
            if res and 'rows' in res:
                agg = {}  # (year, country) -> aggregated data
                
                for row in res['rows']:
                    try:
                        year = int(row[0])
                        country = row[1]
                        streams = int(row[2])
                        track_name = row[3]
                        artists_list = parse_list_string(row[4])
                        genres_list = parse_list_string(row[5])

                        key = (year, country)
                        if key not in agg:
                            agg[key] = {'streams': 0, 'songs': {}, 'artists': {}, 'genres': {}}
                        
                        entry = agg[key]
                        entry['streams'] += streams
                        entry['songs'][track_name] = entry['songs'].get(track_name, 0) + streams
                        
                        for a in artists_list: 
                            entry['artists'][a] = entry['artists'].get(a, 0) + streams
                        
                        for g in genres_list:
                            group = genre_map.get(g, 'Miscellaneous')
                            entry['genres'][group] = entry['genres'].get(group, 0) + streams
                    except Exception as e:
                        app.logger.error(f"Yearly row parse error: {e}")
                        continue

                # Convert to list
                for (year, country), d in agg.items():
                    top_song = max(d['songs'], key=d['songs'].get) if d['songs'] else 'N/A'
                    top_artist = max(d['artists'], key=d['artists'].get) if d['artists'] else 'N/A'
                    top_genre = max(d['genres'], key=d['genres'].get) if d['genres'] else 'N/A'
                    
                    output_data.append({
                        'date': f"{year}-01-01",
                        'country': country,
                        'streams': d['streams'],
                        'top_song': top_song,
                        'top_artist': top_artist,
                        'top_genre': top_genre
                    })

        # Add fallback colors for missing groups
        if 'Miscellaneous' not in color_map:
            color_map['Miscellaneous'] = 'rgb(100, 100, 100)'

        app.logger.info(f"Choropleth API: granularity={granularity}, returned {len(output_data)} rows")
        
        return jsonify({
            'data': output_data,
            'colors': color_map
        })

    except Exception as e:
        app.logger.error(f"Choropleth API Error: {str(e)}\n{traceback.format_exc()}")
        return jsonify({'error': str(e), 'data': [], 'colors': {}}), 500

# --- ADMIN ROUTES ---

@app.route('/admin')
@login_required
def admin_dashboard():
    active_sessions = len(sessions)
    active_users = sum(len(s['users']) for s in sessions.values())
    
    system_info = {
        'python_version': sys.version.split()[0],
        'server_time': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        'platform': sys.platform,
        'db_connected': bool(DB_USER and DB_PASS)
    }

    db_stats = {
        'status': 'Offline',
        'total_visits': 0,
        'today_visits': 0,
        'top_pages': []
    }

    if DB_USER:
        try:
            res_total = execute_remote_query("SELECT COUNT(*) FROM page_visits")
            if res_total and 'rows' in res_total:
                db_stats['total_visits'] = res_total['rows'][0][0]
                db_stats['status'] = 'Online'

            res_today = execute_remote_query("SELECT COUNT(*) FROM page_visits WHERE visited_at >= current_date")
            if res_today and 'rows' in res_today:
                db_stats['today_visits'] = res_today['rows'][0][0]
            
            sql_top = """
                SELECT path, COUNT(*) as count 
                FROM page_visits 
                GROUP BY path 
                ORDER BY count DESC 
                LIMIT 5
            """
            res_top = execute_remote_query(sql_top)
            if res_top and 'rows' in res_top:
                db_stats['top_pages'] = res_top['rows']

        except Exception as e:
            app.logger.error(f"Dashboard DB Stats failed: {e}")

    return render_template('admin-dashboard.html', 
                         stats={'sessions': active_sessions, 'users': active_users},
                         db_stats=db_stats,
                         system=system_info)

@app.route('/admin/database')
@login_required
def admin_database():
    return render_template('admin-db.html')

@app.route('/api/db/execute', methods=['POST'])
@login_required
def api_db_execute():
    data = request.get_json()
    if not data or 'sql' not in data:
        return jsonify({'error': 'No SQL provided'}), 400

    result = execute_remote_query(data['sql'])
    if result:
        return jsonify(result)
    else:
        return jsonify({'error': 'Query failed'}), 500

@app.route('/admin/logs')
@login_required
def admin_logs():
    log_content = ""
    try:
        with open('logs/server.log', 'r') as f:
            lines = f.readlines()
            log_content = "".join(lines[-200:])
    except FileNotFoundError:
        log_content = "No log file found."
    
    return render_template('admin-logs.html', log_content=log_content)

@app.route('/admin/logs/clear', methods=['POST'])
@login_required
def admin_logs_clear():
    open('logs/server.log', 'w').close()
    app.logger.info('Logs cleared by admin')
    return jsonify({'status': 'success'})

@app.route('/admin/config', methods=['GET', 'POST'])
@login_required
def admin_config():
    if request.method == 'POST':
        key = request.form.get('key')
        value = request.form.get('value')
        if key and value:
            os.environ[key] = value
            with open('.env', 'a') as f:
                f.write(f"\n{key}={value}")
            app.logger.info(f"Config updated: {key}")
            return jsonify({'status': 'success', 'key': key, 'value': value})
        return jsonify({'error': 'Invalid data'}), 400

    safe_env = {k: v for k, v in os.environ.items() if 'SECRET' not in k and 'KEY' not in k}
    if DB_PASS:
        safe_env['DB_PASS'] = '******'
    
    return render_template('admin-config.html', env=safe_env)

# --- Socket.IO Events ---

@socketio.on('create_session')
def handle_create_session(data):
    username = data.get('username', 'Anonymous')[:30]
    session_id = generate_session_id()
    while session_id in sessions:
        session_id = generate_session_id()
    
    user_id = request.sid
    sessions[session_id] = {
        'creator': user_id,
        'users': {
            user_id: { 'username': username, 'cursor': {'x': 0, 'y': 0}, 'hover': None }
        },
        'created_at': datetime.now(),
        'current_state': { 'date_index': 0, 'display_mode': 'streams' }
    }
    
    log_user_to_db(username, session_id, user_id)
    save_server_stats()
    
    join_room(session_id)
    emit('session_created', {
        'session_id': session_id,
        'user_id': user_id,
        'username': username,
        'is_creator': True
    })

@socketio.on('join_session')
def handle_join_session(data):
    session_id = data.get('session_id')
    username = data.get('username', 'Anonymous')[:30]
    
    if session_id not in sessions:
        emit('join_error', {'error': 'Session not found'})
        return
    
    session = sessions[session_id]
    if len(session['users']) >= 10:
        emit('join_error', {'error': 'Session is full'})
        return
    
    user_id = request.sid
    session['users'][user_id] = { 'username': username, 'cursor': {'x': 0, 'y': 0}, 'hover': None }
    
    log_user_to_db(username, session_id, user_id)
    save_server_stats()
    
    join_room(session_id)
    
    emit('session_joined', {
        'session_id': session_id,
        'user_id': user_id,
        'username': username,
        'is_creator': user_id == session['creator'],
        'users': {uid: {'username': u['username']} for uid, u in session['users'].items()},
        'current_state': session['current_state']
    })
    
    emit('user_joined', {'user_id': user_id, 'username': username}, room=session_id, skip_sid=user_id)

@socketio.on('cursor_move')
def handle_cursor_move(data):
    session_id = data.get('session_id')
    if session_id in sessions:
        emit('cursor_update', {
            'user_id': request.sid,
            'username': sessions[session_id]['users'].get(request.sid, {}).get('username', 'Anon'),
            'x': data['x'],
            'y': data['y'],
            'hover': data.get('hover')
        }, room=session_id, skip_sid=request.sid)

@socketio.on('control_change')
def handle_control_change(data):
    session_id = data.get('session_id')
    if session_id in sessions:
        session = sessions[session_id]
        if request.sid == session['creator']:
            if 'date_index' in data: session['current_state']['date_index'] = data['date_index']
            if 'display_mode' in data: session['current_state']['display_mode'] = data['display_mode']
            emit('control_sync', data, room=session_id, skip_sid=request.sid)

@socketio.on('chat_message')
def handle_chat_message(data):
    session_id = data.get('session_id')
    if session_id in sessions:
        emit('chat_message', {
            'user_id': request.sid,
            'username': sessions[session_id]['users'].get(request.sid, {}).get('username', 'Anon'),
            'message': data.get('message', '')[:500],
            'timestamp': datetime.now().strftime('%H:%M')
        }, room=session_id)

@socketio.on('disconnect')
def handle_disconnect():
    user_id = request.sid
    stats_changed = False 
    
    for sid, session in list(sessions.items()):
        if user_id in session['users']:
            username = session['users'][user_id]['username']
            del session['users'][user_id]
            emit('user_left', {'user_id': user_id, 'username': username}, room=sid)
            leave_room(sid)
            stats_changed = True 
            
    cleanup_empty_sessions()
    
    if stats_changed:
        save_server_stats()

# --- API V1 HELPERS ---

def format_db_response(response_data):
    """Converts remote DB response {'rows': [], 'columns': []} to List[Dict]."""
    if not response_data or 'rows' not in response_data:
        return []
    
    # If remote DB returns columns metadata, use it. 
    # Note: Adjust 'columns' key based on your actual DuckDB server response structure
    columns = [c['name'] if isinstance(c, dict) else c for c in response_data.get('columns', [])]
    rows = response_data.get('rows', [])
    
    if not columns and rows:
        # Fallback if no columns returned: use index
        return rows
        
    return [dict(zip(columns, row)) for row in rows]

def build_sql_value(val):
    """Sanitize and format values for SQL."""
    if val is None:
        return "NULL"
    if isinstance(val, str):
        # Basic escape for single quotes
        safe_str = val.replace("'", "''")
        return f"'{safe_str}'"
    return str(val)

def build_where_clause(where_data):
    """Converts a dictionary or JSON string to a SQL WHERE clause."""
    if not where_data:
        return ""
    
    if isinstance(where_data, str):
        try:
            where_data = json.loads(where_data)
        except:
            return "" # Fail safe
            
    conditions = []
    for k, v in where_data.items():
        # Handle basic operators based on suffix (e.g., year_gte -> year >=)
        if k.endswith('_gte'):
            col = k[:-4]
            conditions.append(f"{col} >= {build_sql_value(v)}")
        elif k.endswith('_gt'):
            col = k[:-3]
            conditions.append(f"{col} > {build_sql_value(v)}")
        elif k.endswith('_lte'):
            col = k[:-4]
            conditions.append(f"{col} <= {build_sql_value(v)}")
        elif k.endswith('_lt'):
            col = k[:-3]
            conditions.append(f"{col} < {build_sql_value(v)}")
        elif k.endswith('_neq'):
            col = k[:-4]
            conditions.append(f"{col} != {build_sql_value(v)}")
        elif k.endswith('_like'):
            col = k[:-5]
            conditions.append(f"{col} LIKE {build_sql_value(v)}")
        else:
            conditions.append(f"{k} = {build_sql_value(v)}")
            
    return "WHERE " + " AND ".join(conditions) if conditions else ""

# --- API V1 ENDPOINTS ---

@app.route('/api/v1/health', methods=['GET'])
def health_check():
    try:
        # fast query to check connection
        res = execute_remote_query("SELECT 1")
        status = "healthy" if res else "unhealthy"
        return jsonify({"status": status, "database": "remote"})
    except Exception as e:
        return jsonify({"status": "unhealthy", "error": str(e)}), 500

@app.route('/api/v1/tables', methods=['GET'])
def list_tables():
    try:
        # DuckDB specific command
        res = execute_remote_query("SHOW TABLES")
        data = format_db_response(res)
        return jsonify({"tables": [list(d.values())[0] for d in data], "count": len(data)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/v1/tables/<table_name>/info', methods=['GET'])
def get_table_info(table_name):
    try:
        res = execute_remote_query(f"DESCRIBE {table_name}")
        return jsonify({"table": table_name, "schema": format_db_response(res)})
    except Exception as e:
        return jsonify({"error": str(e)}), 404

@app.route('/api/v1/tables/<table_name>', methods=['POST'])
def create_table(table_name):
    # Expects JSON: { "columns": {"id": "INTEGER", "name": "VARCHAR"}, "drop_if_exists": true }
    data = request.get_json() or {}
    cols = data.get('columns', {})
    drop = data.get('drop_if_exists', False)
    
    col_defs = [f"{k} {v}" for k, v in cols.items()]
    col_str = ", ".join(col_defs)
    
    sql = []
    if drop:
        sql.append(f"DROP TABLE IF EXISTS {table_name};")
    sql.append(f"CREATE TABLE {table_name} ({col_str});")
    
    try:
        execute_remote_query(" ".join(sql))
        return jsonify({"message": f"Table '{table_name}' created successfully"}), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/tables/<table_name>', methods=['DELETE'])
def drop_table(table_name):
    try:
        execute_remote_query(f"DROP TABLE IF EXISTS {table_name}")
        return jsonify({"message": f"Table '{table_name}' dropped successfully"})
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/<table_name>', methods=['GET'])
def select_data(table_name):
    try:
        columns = request.args.get('columns', '*')
        where_str = request.args.get('where')
        order_by = request.args.get('order_by')
        limit = request.args.get('limit')
        offset = request.args.get('offset')
        
        sql = f"SELECT {columns} FROM {table_name}"
        
        if where_str:
            sql += f" {build_where_clause(where_str)}"
            
        if order_by:
            sql += f" ORDER BY {order_by}"
            
        if limit:
            sql += f" LIMIT {limit}"
            
        if offset:
            sql += f" OFFSET {offset}"
            
        res = execute_remote_query(sql)
        return jsonify(format_db_response(res))
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/<table_name>/query', methods=['POST'])
def query_data_endpoint(table_name):
    # Complex query via POST
    data = request.get_json() or {}
    cols = data.get('columns')
    cols_str = ",".join(cols) if isinstance(cols, list) else (cols or "*")
    
    sql = f"SELECT {cols_str} FROM {table_name}"
    
    where = data.get('where')
    if where:
        sql += f" {build_where_clause(where)}"
        
    order_by = data.get('order_by')
    if order_by:
        sql += f" ORDER BY {order_by}"
        
    limit = data.get('limit')
    if limit:
        sql += f" LIMIT {limit}"
        
    offset = data.get('offset')
    if offset:
        sql += f" OFFSET {offset}"
        
    try:
        res = execute_remote_query(sql)
        return jsonify(format_db_response(res))
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/<table_name>/insert', methods=['POST'])
def insert_data(table_name):
    try:
        body = request.get_json() or {}
        data = body.get('data')
        
        if not data:
            return jsonify({"error": "No data provided"}), 400
            
        # Normalize to list
        rows = [data] if isinstance(data, dict) else data
        if not rows:
            return jsonify({"message": "Empty data"}), 200
            
        keys = list(rows[0].keys())
        columns_str = ", ".join(keys)
        
        values_list = []
        for row in rows:
            vals = [build_sql_value(row.get(k)) for k in keys]
            values_list.append(f"({', '.join(vals)})")
            
        values_str = ", ".join(values_list)
        
        sql = f"INSERT INTO {table_name} ({columns_str}) VALUES {values_str}"
        execute_remote_query(sql)
        
        return jsonify({"message": f"Inserted {len(rows)} row(s) into '{table_name}'"}), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/<table_name>/update', methods=['PUT'])
def update_data(table_name):
    try:
        body = request.get_json() or {}
        data = body.get('data')
        where = body.get('where')
        
        if not data:
            return jsonify({"error": "No update data provided"}), 400
            
        set_clauses = [f"{k} = {build_sql_value(v)}" for k, v in data.items()]
        sql = f"UPDATE {table_name} SET {', '.join(set_clauses)}"
        
        if where:
            sql += f" {build_where_clause(where)}"
            
        execute_remote_query(sql)
        return jsonify({"message": f"Updated rows in '{table_name}'"})
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/<table_name>/delete', methods=['DELETE'])
def delete_data_endpoint(table_name):
    try:
        body = request.get_json() or {}
        where = body.get('where')
        
        sql = f"DELETE FROM {table_name}"
        if where:
            sql += f" {build_where_clause(where)}"
            
        execute_remote_query(sql)
        return jsonify({"message": f"Deleted rows from '{table_name}'"})
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/api/v1/sql/execute', methods=['POST'])
def execute_raw_sql():
    try:
        body = request.get_json() or {}
        sql = body.get('sql')
        
        if not sql:
            return jsonify({"error": "No SQL provided"}), 400
            
        res = execute_remote_query(sql)
        formatted = format_db_response(res)
        return jsonify({"results": formatted, "count": len(formatted)})
    except Exception as e:
        return jsonify({"error": str(e)}), 400

if __name__ == '__main__':
    if DB_USER:
        try:
            init_db()
        except Exception as e:
            app.logger.warning(f"DB init failed on startup: {e}")
    socketio.run(app, host='0.0.0.0', port=PORT, debug=True)