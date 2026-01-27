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
def get_history():
    # 从 Session 中获取历史 ID 列表
    history_ids = session.get('temp_history', [])

    # 转换为详细信息
    results = rec_service.get_history_details(history_ids)
    return jsonify(results)


# === 3. 添加到历史 ===
@bp.route('/api/history/add', methods=['POST'])
def add_to_history():
    data = request.get_json()
    song_id = data.get('song_id')

    if song_id:
        current = session.get('temp_history', [])
        # 避免重复并保持顺序 (最近的在最后)
        if song_id in current:
            current.remove(song_id)
        current.append(song_id)

        # 限制历史长度 (例如最近 50 首)
        if len(current) > 50:
            current = current[-50:]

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


# === 6. 音乐片段对比 (Core) ===
@bp.route('/api/compare', methods=['POST'])
def api_compare_songs():
    try:
        data = request.get_json()
        id_a = data.get('id_a', '').strip()
        id_b = data.get('id_b', '').strip()

        # 🔥 获取匹配长度参数，默认为 4
        try:
            match_len = int(data.get('match_len', 4))
            if match_len < 1: match_len = 1
            if match_len > 20: match_len = 20  # 限制最大长度防止性能问题
        except:
            match_len = 4

        print(f"[Compare] Request received: id_a={id_a}, id_b={id_b}, match_len={match_len}")

        if not id_a or not id_b:
            print(f"[Compare] ERROR: Missing IDs")
            return jsonify({"error": "Missing Track IDs"}), 400

        print(f"[Compare] Processing comparison...")

        # 🔥 将 match_len 传给 process_comparison
        # 假设 process_comparison 已经在 compare.py 中更新以接收此参数
        result = process_comparison(id_a, id_b, match_len=match_len)

        if "error" in result:
            print(f"[Compare] ERROR: {result['error']}")
            return jsonify(result), 404

        return jsonify(result)

    except Exception as e:
        print(f"[Compare] EXCEPTION: {e}")
        return jsonify({"error": str(e)}), 500