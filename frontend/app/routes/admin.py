import os, sys

from datetime import datetime
from flask import Blueprint, render_template, jsonify, request, current_app

from app.routes.auth import login_required
from app.extensions import sessions
from app.database import execute_remote_query
from app.config import Config



bp = Blueprint('admin', __name__, url_prefix='/admin')



@bp.route('/')
@login_required
def admin_dashboard():
    active_sessions = len(sessions)
    active_users = sum(len(s['users']) for s in sessions.values())
    
    system_info = {
        'python_version': sys.version.split()[0],
        'server_time': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        'platform': sys.platform,
        'db_connected': bool(Config.DB_USER and Config.DB_PASS)
    }

    db_stats = {'status': 'Offline', 'total_visits': 0, 'today_visits': 0, 'top_pages': []}
    if Config.DB_USER:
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
            current_app.logger.error(f"Dashboard DB Stats failed: {e}")

    return render_template('admin-dashboard.html', 
                         stats={'sessions': active_sessions, 'users': active_users},
                         db_stats=db_stats, system=system_info)

@bp.route('/logs')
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

@bp.route('/database')
@login_required
def admin_database():
    return render_template('admin-db.html')

@bp.route('/logs/clear', methods=['POST'])
@login_required
def admin_logs_clear():
    open('logs/server.log', 'w').close()
    bp.logger.info('Logs cleared by admin')
    return jsonify({'status': 'success'})

@bp.route('/config', methods=['GET', 'POST'])
@login_required
def admin_config():
    if request.method == 'POST':
        key = request.form.get('key')
        value = request.form.get('value')
        if key and value:
            os.environ[key] = value
            with open('.env', 'a') as f:
                f.write(f"\n{key}={value}")
            bp.logger.info(f"Config updated: {key}")
            return jsonify({'status': 'success', 'key': key, 'value': value})
        return jsonify({'error': 'Invalid data'}), 400

    safe_env = {k: v for k, v in os.environ.items() if 'SECRET' not in k and 'KEY' not in k}
    if Config.DB_PASS:
        safe_env['DB_PASS'] = '******'
    
    return render_template('admin-config.html', env=safe_env)

@bp.route('/api-docs')
@login_required
def admin_api_docs():
    tables = []
    try:
        # Fetch real table names to make examples useful
        res = execute_remote_query("SHOW TABLES")
        if res and 'rows' in res:
            # Flatten list: [['users'], ['stats']] -> ['users', 'stats']
            tables = [row[0] for row in res['rows']]
    except Exception as e:
        current_app.logger.error(f"Failed to fetch tables for docs: {e}")

    return render_template('admin-api.html', tables=tables)