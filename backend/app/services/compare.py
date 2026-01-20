import numpy as np
from scipy.spatial.distance import cdist
from scipy.signal import convolve2d
from sklearn.decomposition import PCA
from sklearn.preprocessing import MinMaxScaler
from app.core.db_client import get_db_client


def fetch_song_data(track_id):
    """
    获取指定 Track ID 的完整特征序列 (通过 HTTP API)
    
    Note: segments_timbre and other_analysis_features use track_id (TRxxx), not song_id!
    """
    db_client = get_db_client()
    
    print(f"[FetchSong] Fetching data for track_id: {track_id}")

    try:
        # 1. 构造 SQL (联表查询)
        # Note: In the database, segments_timbre uses column 'song_id' to store Track IDs (TR...)
        # We assume other_analysis_features does the same.
        timbre_cols = [f't.timbre_{i}' for i in range(12)]
        cols_str = ", ".join(timbre_cols)

        sql = f"""
            SELECT 
                o.segments_start, 
                o.segments_loudness_max,
                {cols_str}
            FROM segments_timbre t
            LEFT JOIN other_analysis_features o 
              ON t.song_id = o.song_id AND t.segment_index = o.segment_index
            WHERE t.song_id = '{track_id}'
            ORDER BY t.segment_index
        """

        # 2. 从这一步开始处理数据
        rows = db_client.execute_query(sql)
        
        print(f"[FetchSong] Query returned {len(rows) if rows else 0} rows for {track_id}")

        if not rows:
            print(f"[FetchSong] ERROR: No segment data found for track_id: {track_id}")
            return None

        # 转换为 Numpy 数组 (Handle NULLs)
        # rows format: [start, loudness, t0...t11]
        processed_rows = []
        for i, r in enumerate(rows):
            start = r[0]
            loudness = r[1]
            timbre = r[2:]
            
            # Fill missing start/loudness
            if start is None: start = i * 0.3  # Approx 300ms per segment
            if loudness is None: loudness = 0.5
            
            # Ensure timbre is not None (shouldn't be if rows exist, but safer)
            timbre = [val if val is not None else 0.0 for val in timbre]
            
            processed_rows.append([start, loudness] + list(timbre))
            
        data = np.array(processed_rows, dtype=float)

        starts = data[:, 0]
        loudness = data[:, 1]
        timbre = data[:, 2:]

        # 计算时长 (Duration)
        durations = np.diff(starts)
        # Fix: append avg duration for the last segment
        avg_dur = np.mean(durations) if len(durations) > 0 else 0.3
        durations = np.append(durations, avg_dur)
        
        # Avoid zero/negative durations (can happen if fallback estimation was used poorly or data errors)
        durations = np.maximum(durations, 0.05) 

        # 归一化响度
        l_min, l_max = np.min(loudness), np.max(loudness)
        if l_max - l_min > 0.01:
             norm_loudness = (loudness - l_min) / (l_max - l_min) * 0.8 + 0.2
        else:
             norm_loudness = np.ones_like(loudness) * 0.5

        print(f"[FetchSong] SUCCESS: Processed {len(starts)} segments for {track_id}")
        
        return {
            "id": track_id,
            "starts": starts,
            "durations": durations,
            "heights": norm_loudness,
            "timbre": timbre,
            "count": len(starts)
        }

    except Exception as e:
        print(f"[FetchSong] EXCEPTION processing {track_id}: {e}")
        import traceback
        traceback.print_exc()
        return None


def find_continuous_matches(sim_mat, length, threshold):
    """
    使用卷积寻找连续对角线匹配 (逻辑复用自你的代码)
    """
    # 构造单位对角矩阵卷积核，用于检测连续 length 长度的相似度
    kernel = np.eye(length) / length
    # valid 模式只返回完全重叠的部分
    conv_res = convolve2d(sim_mat, kernel, mode='valid')

    matches = []
    # 找到所有超过阈值的位置
    ys, xs = np.where(conv_res >= threshold)

    for y, x in zip(ys, xs):
        # 注意：y, x 是卷积结果的坐标，对应的原始矩阵起始坐标就是 y, x
        score = conv_res[y, x]
        matches.append({
            'start_a': int(y),
            'start_b': int(x),
            'length': int(length),
            'score': float(score)
        })

    # 按分数排序
    matches.sort(key=lambda k: k['score'], reverse=True)
    return matches


def process_comparison(id_a, id_b, min_len=1):
    """
    主处理逻辑
    :param min_len: 最小连续段数 (来自前端)
    """
    # 1. 获取数据
    data_a = fetch_song_data(id_a)
    data_b = fetch_song_data(id_b)

    if not data_a or not data_b:
        return {"error": "Song data not found (Check DB or ID)"}

    # 2. 计算颜色 (PCA) - 仅用于前端可视化
    combined_timbre = np.vstack([data_a['timbre'], data_b['timbre']])
    combined_timbre = np.nan_to_num(combined_timbre)

    pca = PCA(n_components=3)
    rgb = pca.fit_transform(combined_timbre)
    scaler = MinMaxScaler(feature_range=(0, 255))
    rgb = scaler.fit_transform(rgb).astype(int)

    len_a = data_a['count']
    colors_a = rgb[:len_a]
    colors_b = rgb[len_a:]

    # 3. 计算相似度矩阵
    feat_a = np.nan_to_num(data_a['timbre'])
    feat_b = np.nan_to_num(data_b['timbre'])
    dist_mat = cdist(feat_a, feat_b, metric='cosine')
    sim_mat = 1 - dist_mat

    # 4. 执行连续匹配算法
    # 使用前端传入的 min_len 作为卷积核大小
    # 阈值设为 0.75 (可根据需要调整)
    raw_matches = find_continuous_matches(sim_mat, length=min_len, threshold=0.75)

    # 取 Top 20，避免前端渲染过多卡顿
    raw_matches = raw_matches[:20]

    # 5. 格式化输出给前端
    matches = []
    for m in raw_matches:
        idx_a = m['start_a']
        idx_b = m['start_b']
        length = m['length']

        matches.append({
            "seg_a": idx_a + 1,  # 显示为 1-based 索引
            "seg_b": idx_b + 1,
            "length": length,
            "score": round(m['score'] * 100, 1),
            "time_a": float(data_a['starts'][idx_a]),
            "time_b": float(data_b['starts'][idx_b])
        })

    def format_track(data, colors):
        segments = []
        for i in range(data['count']):
            segments.append({
                "id": i + 1,
                "start": float(data['starts'][i]),
                "duration": float(data['durations'][i]),
                "height": float(data['heights'][i]),
                "color": f"rgb({colors[i][0]}, {colors[i][1]}, {colors[i][2]})"
            })
        return segments

    return {
        "track_a": format_track(data_a, colors_a),
        "track_b": format_track(data_b, colors_b),
        "matches": matches
    }