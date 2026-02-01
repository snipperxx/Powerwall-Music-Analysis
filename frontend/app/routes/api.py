import json
import traceback
import requests
import os

from flask import Blueprint, jsonify, request, current_app, send_from_directory
from rapidfuzz import process, fuzz

from app.database import execute_remote_query
from app.utils import get_genre_metadata, parse_list_string
from app.routes.auth import login_required

from app.config import Config


bp = Blueprint('api', __name__, url_prefix='/api')



ARTIST_CACHE = []

def format_db_response(response_data):
    """Converts remote DB response {'rows': [], 'columns': []} to List[Dict]."""
    if not response_data or 'rows' not in response_data:
        return []
    columns = [c['name'] if isinstance(c, dict) else c for c in response_data.get('columns', [])]
    rows = response_data.get('rows', [])
    if not columns and rows:
        return rows
    return [dict(zip(columns, row)) for row in rows]

def build_sql_value(val):
    """Sanitize and format values for SQL."""
    if val is None: 
        return "NULL"
    if isinstance(val, str):
        safe_val = val.replace("'", "''")
        return f"'{safe_val}'"
    return str(val)

def build_where_clause(where_data):
    """Converts a dictionary or JSON string to a SQL WHERE clause."""
    if not where_data: return ""
    if isinstance(where_data, str):
        try: where_data = json.loads(where_data)
        except: return ""
            
    conditions = []
    for k, v in where_data.items():
        val = build_sql_value(v)
        if k.endswith('_gte'): conditions.append(f"{k[:-4]} >= {val}")
        elif k.endswith('_gt'): conditions.append(f"{k[:-3]} > {val}")
        elif k.endswith('_lte'): conditions.append(f"{k[:-4]} <= {val}")
        elif k.endswith('_lt'): conditions.append(f"{k[:-3]} < {val}")
        elif k.endswith('_neq'): conditions.append(f"{k[:-4]} != {val}")
        elif k.endswith('_like'): conditions.append(f"{k[:-5]} LIKE {val}")
        else: conditions.append(f"{k} = {val}")
            
    return "WHERE " + " AND ".join(conditions) if conditions else ""

# --- CHOROPLETH / VISUALIZATION DATA ---

@bp.route('/choropleth-data')
def api_choropleth_data():
    granularity = request.args.get('granularity', '30')
    genre_map, color_map = get_genre_metadata()
    output_data = []

    try:
        if granularity == '7':
            # WEEKLY DATA
            sql = """
            SELECT year, month, country, total_streams, track_name, artists, artist_genres,
            DATE_TRUNC('week', MAKE_DATE(year, month, 1)) as week_start
            FROM stream_monthly_best ORDER BY year, month, country
            """
            res = execute_remote_query(sql)
            if res and 'rows' in res:
                agg = {}
                for row in res['rows']:
                    try:
                        year, month, country, streams = int(row[0]), int(row[1]), row[2], int(row[3])
                        track_name = row[4]
                        artists_list = parse_list_string(row[5])
                        genres_list = parse_list_string(row[6])
                        date = str(row[7]).split('T')[0] if row[7] else f"{year}-{month:02d}-01"
                        
                        key = (date, country)
                        if key not in agg:
                            agg[key] = {'streams': 0, 'songs': {}, 'artists': {}, 'genres': {}}
                        entry = agg[key]
                        entry['streams'] += streams
                        entry['songs'][track_name] = entry['songs'].get(track_name, 0) + streams
                        for a in artists_list: entry['artists'][a] = entry['artists'].get(a, 0) + streams
                        for g in genres_list:
                            group = genre_map.get(g, 'Miscellaneous')
                            entry['genres'][group] = entry['genres'].get(group, 0) + streams
                    except: continue

                for (date, country), d in agg.items():
                    output_data.append({
                        'date': date, 'country': country, 'streams': d['streams'],
                        'top_song': max(d['songs'], key=d['songs'].get) if d['songs'] else 'N/A',
                        'top_artist': max(d['artists'], key=d['artists'].get) if d['artists'] else 'N/A',
                        'top_genre': max(d['genres'], key=d['genres'].get) if d['genres'] else 'N/A'
                    })

        elif granularity == '30':
            # MONTHLY DATA
            sql = "SELECT year, month, country, total_streams, track_name, artists, artist_genres FROM stream_monthly_best"
            res = execute_remote_query(sql)
            if res and 'rows' in res:
                for row in res['rows']:
                    try:
                        date = f"{int(row[0])}-{int(row[1]):02d}-01"
                        artists_list = parse_list_string(row[5])
                        genres_list = parse_list_string(row[6])
                        top_artist = artists_list[0] if artists_list else 'N/A'
                        raw_genre = genres_list[0] if genres_list else None
                        output_data.append({
                            'date': date, 'country': row[2], 'streams': int(row[3]),
                            'top_song': row[4], 'top_artist': top_artist,
                            'top_genre': genre_map.get(raw_genre, 'Miscellaneous') if raw_genre else 'N/A'
                        })
                    except: continue

        elif granularity == '365':
            # YEARLY DATA
            sql = "SELECT year, country, total_streams, track_name, artists, artist_genres FROM stream_monthly_best ORDER BY year, country"
            res = execute_remote_query(sql)
            if res and 'rows' in res:
                agg = {}
                for row in res['rows']:
                    try:
                        year, country, streams = int(row[0]), row[1], int(row[2])
                        track_name = row[3]
                        artists_list = parse_list_string(row[4])
                        genres_list = parse_list_string(row[5])
                        key = (year, country)
                        if key not in agg:
                            agg[key] = {'streams': 0, 'songs': {}, 'artists': {}, 'genres': {}}
                        entry = agg[key]
                        entry['streams'] += streams
                        entry['songs'][track_name] = entry['songs'].get(track_name, 0) + streams
                        for a in artists_list: entry['artists'][a] = entry['artists'].get(a, 0) + streams
                        for g in genres_list:
                            group = genre_map.get(g, 'Miscellaneous')
                            entry['genres'][group] = entry['genres'].get(group, 0) + streams
                    except: continue
                    
                for (year, country), d in agg.items():
                    output_data.append({
                        'date': f"{year}-01-01", 'country': country, 'streams': d['streams'],
                        'top_song': max(d['songs'], key=d['songs'].get) if d['songs'] else 'N/A',
                        'top_artist': max(d['artists'], key=d['artists'].get) if d['artists'] else 'N/A',
                        'top_genre': max(d['genres'], key=d['genres'].get) if d['genres'] else 'N/A'
                    })

        if 'Miscellaneous' not in color_map:
            color_map['Miscellaneous'] = 'rgb(100, 100, 100)'
            
        return jsonify({'data': output_data, 'colors': color_map})

    except Exception as e:
        current_app.logger.error(f"Choropleth API Error: {str(e)}")
        return jsonify({'error': str(e), 'data': [], 'colors': {}}), 500
    
def load_artist_cache():
    global ARTIST_CACHE
    if not ARTIST_CACHE:
        print("Loading Artist Cache...")
        sql = "SELECT artist_name, artist_id FROM artist_names"
        res = execute_remote_query(sql)
        if res and 'rows' in res:
            ARTIST_CACHE = res['rows'] # List of [name, id]

@bp.route('/search-artist', methods=['GET'])
def search_artist():
    query = request.args.get('q', '').lower()
    if len(query) < 2:
        return jsonify([])
    
    load_artist_cache() # Ensure cache is loaded
    
    # Extract names for RapidFuzz
    choices = [x[0] for x in ARTIST_CACHE]
    
    # Get top 10 matches
    results = process.extract(query, choices, limit=10, scorer=fuzz.WRatio)
    
    response = []
    for match in results:
        name, score, index = match
        if score > 50: # Threshold
            response.append({
                'name': ARTIST_CACHE[index][0],
                'id': ARTIST_CACHE[index][1]
            })
            
    return jsonify(response)

@bp.route('/artist-network/<artist_id>', methods=['GET'])
def get_artist_network(artist_id):
    # 1. Main Artist (Added metrics to SELECT)
    sql_main = f"""
    SELECT artist_id, artist_name, artist_latitude, artist_longitude, artist_location, 
           artist_familiarity, artist_hotttnesss
    FROM artists WHERE artist_id = '{artist_id}'
    """
    res_main = execute_remote_query(sql_main)
    formatted_main = format_db_response(res_main)
    
    if not formatted_main or formatted_main[0]['artist_latitude'] is None:
        return jsonify({"error": "Artist not found or no location"}), 404
        
    main_node = formatted_main[0]
    
    # 2. Similar Artists IDs
    sql_sim = f"SELECT similar_id FROM similar_artist WHERE artist_id = '{artist_id}'"
    res_sim = execute_remote_query(sql_sim)
    sim_rows = format_db_response(res_sim)
    
    if not sim_rows:
        return jsonify({"center": main_node, "nodes": [main_node], "edges": []})

    sim_ids = [f"'{r['similar_id']}'" for r in sim_rows]
    sim_ids_str = ",".join(sim_ids)
    
    # 3. Get Details for Similar Artists (Added metrics to SELECT)
    sql_nodes = f"""
    SELECT artist_id, artist_name, artist_latitude, artist_longitude, artist_location,
           artist_familiarity, artist_hotttnesss
    FROM artists 
    WHERE artist_id IN ({sim_ids_str}) 
    AND artist_latitude IS NOT NULL
    """
    res_nodes = execute_remote_query(sql_nodes)
    nodes = format_db_response(res_nodes)
    
    all_nodes = [main_node] + nodes
    
    edges = []
    for node in nodes:
        if node['artist_id'] != main_node['artist_id']:
            edges.append({
                "source": main_node['artist_id'],
                "target": node['artist_id']
            })
        
    return jsonify({
        "center": main_node,
        "nodes": all_nodes,
        "edges": edges
    })

@bp.route('/top-connected-artists', methods=['GET'])
def get_top_connected_artists():
    try:
        # Counts how many 'similar' entries exist for each artist
        # Joins with artists table to get the name
        sql = """
        SELECT a.artist_name, a.artist_id, COUNT(s.similar_id) as connection_count
        FROM artists a
        JOIN similar_artist s ON a.artist_id = s.artist_id
        GROUP BY a.artist_name, a.artist_id
        ORDER BY connection_count DESC
        LIMIT 10
        """
        res = execute_remote_query(sql)
        data = format_db_response(res)
        return jsonify(data)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# --- ADMIN SQL EXECUTE (PROTECTED) ---

@bp.route('/db/execute', methods=['POST'])
@login_required
def api_db_execute():
    data = request.get_json()
    if not data or 'sql' not in data:
        return jsonify({'error': 'No SQL provided'}), 400
    result = execute_remote_query(data['sql'])
    return jsonify(result) if result else (jsonify({'error': 'Query failed'}), 500)

# --- GENERIC V1 API (PUBLIC) ---

@bp.route('/v1/health', methods=['GET'])
def health_check():
    try:
        res = execute_remote_query("SELECT 1")
        status = "healthy" if res else "unhealthy"
        return jsonify({"status": status, "database": "remote"})
    except Exception as e:
        return jsonify({"status": "unhealthy", "error": str(e)}), 500

@bp.route('/v1/tables', methods=['GET'])
def list_tables():
    try:
        res = execute_remote_query("SHOW TABLES")
        data = format_db_response(res)
        return jsonify({"tables": [list(d.values())[0] for d in data], "count": len(data)})
    except Exception as e: return jsonify({"error": str(e)}), 500

@bp.route('/v1/tables/<table_name>/info', methods=['GET'])
def get_table_info(table_name):
    try:
        res = execute_remote_query(f"DESCRIBE {table_name}")
        return jsonify({"table": table_name, "schema": format_db_response(res)})
    except Exception as e: return jsonify({"error": str(e)}), 404

@bp.route('/v1/tables/<table_name>', methods=['POST'])
def create_table(table_name):
    data = request.get_json() or {}
    cols = data.get('columns', {})
    drop = data.get('drop_if_exists', False)
    col_defs = [f"{k} {v}" for k, v in cols.items()]
    sql = []
    if drop: sql.append(f"DROP TABLE IF EXISTS {table_name};")
    sql.append(f"CREATE TABLE {table_name} ({', '.join(col_defs)});")
    try:
        execute_remote_query(" ".join(sql))
        return jsonify({"message": f"Table '{table_name}' created successfully"}), 201
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/tables/<table_name>', methods=['DELETE'])
def drop_table(table_name):
    try:
        execute_remote_query(f"DROP TABLE IF EXISTS {table_name}")
        return jsonify({"message": f"Table '{table_name}' dropped successfully"})
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/<table_name>', methods=['GET'])
def select_data(table_name):
    try:
        cols = request.args.get('columns', '*')
        where = request.args.get('where')
        order = request.args.get('order_by')
        limit = request.args.get('limit')
        offset = request.args.get('offset')
        sql = f"SELECT {cols} FROM {table_name}"
        if where: sql += f" {build_where_clause(where)}"
        if order: sql += f" ORDER BY {order}"
        if limit: sql += f" LIMIT {limit}"
        if offset: sql += f" OFFSET {offset}"
        return jsonify(format_db_response(execute_remote_query(sql)))
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/<table_name>/query', methods=['POST'])
def query_data_endpoint(table_name):
    data = request.get_json() or {}
    cols = data.get('columns')
    cols_str = ",".join(cols) if isinstance(cols, list) else (cols or "*")
    sql = f"SELECT {cols_str} FROM {table_name}"
    if data.get('where'): sql += f" {build_where_clause(data['where'])}"
    if data.get('order_by'): sql += f" ORDER BY {data['order_by']}"
    if data.get('limit'): sql += f" LIMIT {data['limit']}"
    if data.get('offset'): sql += f" OFFSET {data['offset']}"
    try:
        return jsonify(format_db_response(execute_remote_query(sql)))
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/<table_name>/insert', methods=['POST'])
def insert_data(table_name):
    try:
        body = request.get_json() or {}
        data = body.get('data')
        if not data: return jsonify({"error": "No data provided"}), 400
        rows = [data] if isinstance(data, dict) else data
        if not rows: return jsonify({"message": "Empty data"}), 200
        keys = list(rows[0].keys())
        values_list = [f"({', '.join([build_sql_value(r.get(k)) for k in keys])})" for r in rows]
        sql = f"INSERT INTO {table_name} ({', '.join(keys)}) VALUES {', '.join(values_list)}"
        execute_remote_query(sql)
        return jsonify({"message": f"Inserted {len(rows)} row(s)"}), 201
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/<table_name>/update', methods=['PUT'])
def update_data(table_name):
    try:
        body = request.get_json() or {}
        data = body.get('data')
        if not data: return jsonify({"error": "No update data"}), 400
        set_c = [f"{k} = {build_sql_value(v)}" for k, v in data.items()]
        sql = f"UPDATE {table_name} SET {', '.join(set_c)}"
        if body.get('where'): sql += f" {build_where_clause(body['where'])}"
        execute_remote_query(sql)
        return jsonify({"message": f"Updated rows in '{table_name}'"})
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/<table_name>/delete', methods=['DELETE'])
def delete_data_endpoint(table_name):
    try:
        where = (request.get_json() or {}).get('where')
        sql = f"DELETE FROM {table_name}"
        if where: sql += f" {build_where_clause(where)}"
        execute_remote_query(sql)
        return jsonify({"message": f"Deleted rows from '{table_name}'"})
    except Exception as e: return jsonify({"error": str(e)}), 400

@bp.route('/v1/sql/execute', methods=['POST'])
def execute_raw_sql():
    try:
        sql = (request.get_json() or {}).get('sql')
        if not sql: return jsonify({"error": "No SQL provided"}), 400
        formatted = format_db_response(execute_remote_query(sql))
        return jsonify({"results": formatted, "count": len(formatted)})
    except Exception as e: return jsonify({"error": str(e)}), 400

# ---

@bp.route('/songs')
def get_songs():
    """获取所有歌曲数据"""
    # Using absolute path to ensure Flask finds it
    return send_from_directory(Config.DATA_DIR, "songs.json")

@bp.route('/genres')
def get_genres():
    """获取所有 genre 及其颜色"""
    genres_path = Config.DATA_DIR / "genres.json"
    
    if not genres_path.exists():
        return jsonify({
            'Rock': '#E07A5F', 'Electronic': '#00D4FF', 'Pop': '#FF6B9D',
            'Hip-Hop': '#9B5DE5', 'Jazz': '#6A0572', 'Classical': '#F4D35E',
            'R&B': '#FF8C42', 'Country': '#8CB369', 'Metal': '#4A5568',
            'Folk': '#C9ADA7', 'Reggae': '#57CC99', 'Blues': '#577590',
            'Latin': '#F94144', 'Punk': '#CAFFBF', 'Soul': '#FFB703',
        })
    return send_from_directory(Config.DATA_DIR, "genres.json")

@bp.route('/centroids')
def get_centroids():
    """获取质心轨迹数据"""
    return send_from_directory(Config.DATA_DIR, "centroids.json")

@bp.route('/stats')
def get_stats():
    """获取统计信息"""
    songs_path = Config.DATA_DIR / "songs.json"
    if not songs_path.exists():
        return jsonify({"total_songs": 0, "genre_counts": {}, "year_range": [0, 0]})

    with open(songs_path, 'r', encoding='utf-8') as f:
        songs = json.load(f)

    genre_counts = {}
    year_range = [9999, 0]

    for song in songs:
        g = song.get('predicted_genre', 'Unknown')
        genre_counts[g] = genre_counts.get(g, 0) + 1
        year = song.get('year', 0)
        if year > 0:
            year_range[0] = min(year_range[0], year)
            year_range[1] = max(year_range[1], year)

    return jsonify({
        'total_songs': len(songs),
        'genre_counts': genre_counts,
        'year_range': year_range if year_range[0] < 9999 else [0, 0]
    })


# --- BACKEND PROXY (Fixes CORS/Mixed Content in Production) ---
# This forwards requests from Frontend (Port 3000) -> Backend (Port 8000)
# Browser -> Frontend /api/search -> Backend /api/search

BACKEND_HOST = os.environ.get('BACKEND_URL', 'http://iama-backend:8000')

def proxy_to_backend(path):
    url = f"{BACKEND_HOST}/api/{path}"
    
    # Forward headers (excluding Host to avoid confusion)
    headers = {k: v for k, v in request.headers if k.lower() != 'host'}
    
    try:
        if request.method == 'GET':
            resp = requests.get(url, params=request.args, cookies=request.cookies, headers=headers)
        elif request.method == 'POST':
            # Forward JSON if present, else form data? Usually JSON for this app.
            json_data = request.get_json(silent=True)
            resp = requests.post(url, json=json_data, cookies=request.cookies, headers=headers)
        elif request.method == 'PUT':
            json_data = request.get_json(silent=True)
            resp = requests.put(url, json=json_data, cookies=request.cookies, headers=headers)
        elif request.method == 'DELETE':
            resp = requests.delete(url, cookies=request.cookies, headers=headers)
        else:
            return jsonify({'error': 'Method not supported'}), 405

        # Filter out hop-by-hop headers
        excluded_headers = ['content-encoding', 'content-length', 'transfer-encoding', 'connection']
        headers_out = [(k, v) for k, v in resp.headers.items() if k.lower() not in excluded_headers]

        # Return response with same content, status, and headers (including Set-Cookie)
        return current_app.response_class(
            response=resp.content,
            status=resp.status_code,
            headers=headers_out
        )
    except Exception as e:
        current_app.logger.error(f"Proxy Error to {url}: {str(e)}")
        return jsonify({'error': 'Backend unavailable', 'detail': str(e)}), 502

# Proxy Routes matching Backend Rec API
@bp.route('/search', methods=['GET'])
def proxy_search(): return proxy_to_backend('search')

@bp.route('/history', methods=['GET'])
def proxy_history(): return proxy_to_backend('history')

@bp.route('/history/add', methods=['POST'])
def proxy_history_add(): return proxy_to_backend('history/add')

@bp.route('/clear', methods=['POST'])
def proxy_clear(): return proxy_to_backend('clear')

@bp.route('/predict', methods=['GET'])
def proxy_predict(): return proxy_to_backend('predict')

@bp.route('/compare', methods=['POST'])
def proxy_compare(): return proxy_to_backend('compare')
