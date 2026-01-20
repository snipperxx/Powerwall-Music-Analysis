# app/api/rec.py
from flask import Blueprint, request, jsonify, session
from app.crud import music as music_crud
from app.services.RecService import rec_service
from app.services.compare import process_comparison

bp = Blueprint('reco', __name__)

# 推荐引擎将在首次使用时自动初始化 (Lazy Loading)
# 这样可以避免启动时因数据库问题导致整个服务无法启动


# === 1. 搜索接口 ===
@bp.route('/api/search')
def search():
    mode = request.args.get('mode', 'song')
    query = request.args.get('query', '')
    page = int(request.args.get('page', 1))

    # 调用 music.py 去查 unique_tracks 表
    results = music_crud.search_songs_paged(mode, query, page=page, limit=50)
    return jsonify(results)


# === 1.5. 获取示例歌曲 ===
@bp.route('/api/examples')
def examples():
    """
    返回示例歌曲列表，用于页面加载时显示
    这些歌曲都有 segment 数据，可以直接用于比较
    """
    limit = int(request.args.get('limit', 20))
    results = music_crud.get_example_songs(limit=limit)
    return jsonify(results)


# === 2. 获取当前历史 (Session) ===
@bp.route('/api/history')
def history():
    temp_ids = session.get('temp_history', [])
    # 这一步依赖 music.py 的 get_titles_by_ids，必须修复 music.py 才能显示名字
    data = rec_service.get_history_details(temp_ids)
    return jsonify(data)


# === 3. 添加歌曲 ===
@bp.route('/api/save', methods=['POST'])
def save():
    data = request.get_json()  # 兼容性写法
    if not data: return jsonify({'status': 'error', 'msg': 'No data'})

    song_id = data.get('song_id')
    if not song_id: return jsonify({'status': 'error'})

    if 'temp_history' not in session: session['temp_history'] = []
    current = session['temp_history']

    if song_id not in current:
        current.append(song_id)
        session['temp_history'] = current
        session.modified = True

    return jsonify({'status': 'success'})


# === 4. 生成推荐 ===
@bp.route('/api/predict')
def predict():
    user_history = session.get('temp_history', [])
    results = rec_service.predict(user_history)
    return jsonify(results)


# === 5. 清空历史 ===
@bp.route('/api/clear', methods=['POST'])
def clear():
    session.pop('temp_history', None)
    return jsonify({'status': 'success'})


@bp.route('/api/compare', methods=['POST'])
def api_compare_songs():
    try:
        data = request.get_json()
        id_a = data.get('id_a', '').strip()
        id_b = data.get('id_b', '').strip()

        print(f"[Compare] Request received: id_a={id_a}, id_b={id_b}")

        if not id_a or not id_b:
            print(f"[Compare] ERROR: Missing IDs")
            return jsonify({"error": "Missing Track IDs"}), 400

        print(f"[Compare] Processing comparison...")
        result = process_comparison(id_a, id_b)

        if "error" in result:
            print(f"[Compare] ERROR: {result['error']}")
            return jsonify(result), 404

        print(f"[Compare] SUCCESS: Found {len(result.get('track_a', []))} segments for track_a, {len(result.get('track_b', []))} for track_b")
        return jsonify(result)
    except Exception as e:
        print(f"[Compare] EXCEPTION: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500