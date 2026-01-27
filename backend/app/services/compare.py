import numpy as np
import random
from scipy.spatial.distance import cdist
from scipy.signal import convolve2d
from sklearn.decomposition import PCA
from sklearn.preprocessing import MinMaxScaler
from app.core.db_client import get_db_client


def get_song_data(track_id):
    """
    获取歌曲特征。
    """
    db = get_db_client()

    # 构造列名
    timbre_cols = ", ".join([f"t.timbre_{i}" for i in range(12)])
    pitch_cols = ", ".join([f"p.pitch_{i}" for i in range(12)])

    # 完整查询
    sql = f"""
        SELECT 
            t.segment_index,
            o.segments_start, 
            o.segments_loudness_max,
            {timbre_cols},
            {pitch_cols}
        FROM segments_timbre t
        LEFT JOIN other_analysis_features o 
            ON t.song_id = o.song_id AND t.segment_index = o.segment_index
        LEFT JOIN segments_pitches p
            ON t.song_id = p.song_id AND t.segment_index = p.segment_index
        WHERE t.song_id = '{track_id}'
        ORDER BY t.segment_index
    """
    return db.execute_query(sql)


def process_comparison(id_a, id_b, match_len=4, threshold=0.75):
    rows_a = get_song_data(id_a)
    rows_b = get_song_data(id_b)

    if not rows_a: return {"error": f"No data for Song A ({id_a})"}
    if not rows_b: return {"error": f"No data for Song B ({id_b})"}

    def parse_rows(rows, label):
        # 1. 提取原始时间戳
        raw_starts = [float(r[1]) if r[1] is not None else 0.0 for r in rows]

        # 2. 验证时间戳有效性
        is_valid_timing = False
        if len(raw_starts) > 1:
            if max(raw_starts) > 0.1 and raw_starts[-1] > raw_starts[0]:
                is_valid_timing = True

        starts = []
        durations = []

        if not is_valid_timing:
            print(f"[DataClean] {label}: ⚠️ Invalid timing. Generating randomized synthetic timestamps.")
            # 合成模式：加入随机扰动，让柱子宽度看起来自然一点
            curr_t = 0.0
            for _ in range(len(rows)):
                # 随机时长 0.28s - 0.32s
                d = random.uniform(0.28, 0.32)
                starts.append(curr_t)
                durations.append(d)
                curr_t += d
        else:
            starts = raw_starts
            # 计算 Duration
            for i in range(len(starts)):
                curr = starts[i]
                if i < len(starts) - 1:
                    nxt = starts[i + 1]
                    dur = nxt - curr
                else:
                    dur = 0.3  # 默认值

                # 修复异常 Duration (<=0)
                if dur <= 0.01: dur = 0.01
                durations.append(dur)

        # 提取响度 (备用高度)
        louds = [float(r[2]) if r[2] is not None else -60.0 for r in rows]
        try:
            l_min, l_max = min(louds), max(louds)
            norm_louds = [(l - l_min) / (l_max - l_min) if l_max > l_min else 0.5 for l in louds]
        except:
            norm_louds = [0.5] * len(louds)

        segments = []
        timbres = []

        for i, r in enumerate(rows):
            # Timbre
            t_vec = [float(x) if x is not None else 0.0 for x in r[3:15]]
            timbres.append(t_vec)

            # Pitch & Height
            p_vec = None
            h_val = 0.5

            if len(r) >= 27:
                raw_p = r[15:27]
                if any(x is not None for x in raw_p):
                    p_vec = [float(x) if x is not None else 0.0 for x in raw_p]
                    h_val = max(p_vec)
                else:
                    h_val = norm_louds[i]
            else:
                h_val = norm_louds[i]

            segments.append({
                "id": r[0],
                "start": starts[i],
                "duration": durations[i],
                "height_val": h_val,
                "pitches": p_vec,
                "color": [0.5, 0.5, 0.5]
            })

        return segments, np.array(timbres)

    segs_a, feats_a = parse_rows(rows_a, "SongA")
    segs_b, feats_b = parse_rows(rows_b, "SongB")

    # 3. PCA 颜色
    if len(feats_a) > 0 and len(feats_b) > 0:
        combined = np.vstack([feats_a, feats_b])
        combined = np.nan_to_num(combined)

        pca = PCA(n_components=3)
        rgb = pca.fit_transform(combined)
        rgb = MinMaxScaler().fit_transform(rgb)

        colors_a = rgb[:len(segs_a)].tolist()
        colors_b = rgb[len(segs_a):].tolist()

        for i, s in enumerate(segs_a): s['color'] = colors_a[i]
        for i, s in enumerate(segs_b): s['color'] = colors_b[i]

    # 4. 匹配
    matches = []
    if len(feats_a) > 0 and len(feats_b) > 0:
        dist = cdist(feats_a, feats_b, metric='cosine')
        sim = 1 - dist

        k_len = int(match_len)
        if k_len < 1: k_len = 1

        kernel = np.eye(k_len) / k_len
        conv = convolve2d(sim, kernel, mode='valid')

        ys, xs = np.where(conv >= threshold)
        for y, x in zip(ys, xs):
            # 获取对应的具体时间，方便前端显示
            t_a = segs_a[int(y)]['start']
            t_b = segs_b[int(x)]['start']

            matches.append({
                "start_a": int(y),
                "start_b": int(x),
                "length": k_len,
                "score": float(conv[y, x]),
                "time_a": t_a,  # 注入时间
                "time_b": t_b
            })

        matches.sort(key=lambda x: x['score'], reverse=True)

    # 限制返回数量，防止前端卡顿，也符合需求
    return {
        "track_a": segs_a,
        "track_b": segs_b,
        "matches": matches[:50]
    }