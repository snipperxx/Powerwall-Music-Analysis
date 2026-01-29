# app/crud/music.py
import gc
import os
import traceback
from app.core.db_client import get_db_client

def search_songs_paged(mode, query, page=1, limit=50):
    """
    Search songs via HTTP API.
    CRITICAL LOGIC: 
    1. Search Metadata in unique_tracks.
    2. Filter results by checking if 'track_id' exists in 'segments_timbre.song_id'.
    """
    db_client = get_db_client()
    
    offset = (page - 1) * limit
    print(f"🔍 [Search] Mode={mode}, Query={query}")

    try:
        # Step 1: Search Metadata (unique_tracks)
        # Fetch 20x the limit to account for sparse audio segment data (high attrition)
        fetch_limit = limit * 20
        safe_query = query.replace("'", "''") # Basic SQL escape
        
        where_clause = ""
        if mode == 'artist':
            where_clause = f"WHERE artist ILIKE '%{safe_query}%'"
        elif mode == 'song':
            where_clause = f"WHERE title ILIKE '%{safe_query}%'"
            
        sql_search = f"""
            SELECT track_id, song_id, title, artist
            FROM unique_tracks
            {where_clause}
            LIMIT {fetch_limit} OFFSET {offset}
        """
        
        res_search = db_client.execute_query(sql_search)
        if not res_search:
            print("✅ [Search] No matches in metadata")
            return []
            
        # Step 2: Verify segments existence
        # segments_timbre.song_id contains TRACK IDs (TR...), so we match with unique_tracks.track_id
        candidates = [{'tr_id': r[0], 'so_id': r[1], 'title': r[2], 'artist': r[3]} for r in res_search]
        candidate_tr_ids = [c['tr_id'] for c in candidates if c['tr_id']]
        
        if not candidate_tr_ids:
            return []

        # Format IDs for SQL IN clause
        ids_str = ", ".join([f"'{tid}'" for tid in candidate_tr_ids])

        # CHECK: Does this TR... ID exist in the segments table?
        sql_verify = f"""
            SELECT DISTINCT song_id 
            FROM segments_timbre 
            WHERE song_id IN ({ids_str})
        """
        
        res_verify = db_client.execute_query(sql_verify)
        
        # Create a set of valid Track IDs that have audio data
        valid_tr_ids = set([r[0] for r in res_verify])
        
        final_results = []
        for c in candidates:
            # Only include if the Track ID was found in segments table
            if c['tr_id'] in valid_tr_ids:
                final_results.append({
                    'track_id': c['tr_id'],  # TR... (Used for audio analysis)
                    'song_id': c['so_id'],   # SO... (Used for recommendations)
                    'track_name': c['title'],
                    'artists': c['artist']
                })
                if len(final_results) >= limit:
                    break
                    
        print(f"✅ [Search] Found {len(final_results)} valid songs after verification")
        return final_results

    except Exception as e:
        print(f"❌ [Search Exception] {e}")
        traceback.print_exc()
        return []


def get_titles_by_ids(id_list: list):
    """
    Get Metadata by Song IDs (SO...).
    Used by the recommendation engine to display results.
    """
    if not id_list: return {}
    valid_ids = [sid for sid in id_list if sid]
    if not valid_ids: return {}

    db_client = get_db_client()

    try:
        # Escape single quotes in IDs to prevent syntax errors
        ids_str = ",".join([f"'{str(sid).replace(chr(39), chr(39)+chr(39))}'" for sid in valid_ids])

        # Use ANY_VALUE because multiple tracks might share a song_id
        sql = f"""
            SELECT song_id, ANY_VALUE(title), ANY_VALUE(artist)
            FROM unique_tracks 
            WHERE song_id IN ({ids_str})
            GROUP BY song_id
        """
        res = db_client.execute_query(sql)
        
        # Return dict: { 'SO...': {'title': '...', 'artist': '...'} }
        return {r[0]: {'title': r[1], 'artist': r[2]} for r in res}
    except Exception as e:
        print(f"❌ [GetDetails Error] {e}")
        return {}


def fetch_all_triplets(limit=None):
    """
    Load random user interaction data.
    
    PERFORMANCE FIX:
    Replaced 'ORDER BY RANDOM()' with 'USING SAMPLE'.
    'ORDER BY RANDOM()' on 48 Million rows causes 502 Bad Gateway / Timeouts.
    'USING SAMPLE' is optimized for DuckDB and handles large tables instantly.
    """
    db_client = get_db_client()

    try:
        # Default sample size 10,000
        SAMPLE_SIZE = int(os.environ.get('TRIPLET_SAMPLE_SIZE', 1000000))
        print(f"🎲 [DataLoad] Sampling {SAMPLE_SIZE:,} rows from train_triplets (Total: ~48M)...")

        # SQL OPTIMIZATION: USING SAMPLE
        sql_data = f"""
            SELECT user_id, song_id 
            FROM train_triplets 
            USING SAMPLE {SAMPLE_SIZE} ROWS
        """

        triplets = db_client.execute_query(sql_data)

        if not triplets:
            print("⚠️ [DataLoad] No data returned.")
            return [], []

        # Extract unique songs from the random sample
        unique_songs = set()
        for _, sid in triplets:
            unique_songs.add(sid)

        songs_list = list(unique_songs)

        print(f"✅ [DataLoad] Loaded {len(triplets)} random interactions.")
        print(f"   -> Covered {len(songs_list)} unique songs.")

        return songs_list, triplets

    except Exception as e:
        print(f"❌ [DataLoad Error] {e}")
        traceback.print_exc()
        return [], []
    finally:
        gc.collect()


def get_example_songs(limit=20):
    """
    Get a list of valid songs for the homepage.
    Logic:
    1. Grab Track IDs (TR...) directly from segments_timbre (ensures audio exists).
    2. Join with unique_tracks to get Title/Artist.
    """
    db_client = get_db_client()
    
    try:
        # 1. Get IDs that DEFINITELY have audio data.
        # Note: segments_timbre.song_id is technically a Track ID (starts with TR)
        sql_ids = f"SELECT DISTINCT song_id FROM segments_timbre LIMIT {limit}"
        res_ids = db_client.execute_query(sql_ids)
        
        if not res_ids:
            print("⚠️ [Examples] No segments found")
            return []
            
        track_ids = [r[0] for r in res_ids]
        
        # 2. Get Metadata
        formatted_ids = [f"'{tid}'" for tid in track_ids]
        ids_str = ", ".join(formatted_ids)
        
        # Match TR... (from segments) to TR... (in unique_tracks)
        sql_meta = f"""
            SELECT track_id, song_id, title, artist 
            FROM unique_tracks 
            WHERE track_id IN ({ids_str})
        """
        
        res_meta = db_client.execute_query(sql_meta)
        
        # Map metadata: track_id -> info
        meta_map = {r[0]: {'so_id': r[1], 'title': r[2], 'artist': r[3]} for r in res_meta}
        
        results = []
        for tid in track_ids:
            info = meta_map.get(tid)
            if info:
                results.append({
                    'track_id': tid,
                    'song_id': info['so_id'],
                    'track_name': info['title'],
                    'artists': info['artist']
                })
            # If metadata is missing, we skip it to keep the UI clean
            
        print(f"✅ [Examples] Loaded {len(results)} example songs")
        return results

    except Exception as e:
        print(f"❌ [Examples Error] {e}")
        traceback.print_exc()
        return []