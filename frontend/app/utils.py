import ast

from app.database import execute_remote_query
from flask import current_app



def parse_list_string(s):
    """Robustly parses string representations of lists from the database."""
    if not s:
        return []
    try:
        return ast.literal_eval(s)
    except:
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
                try: group_id_map[int(row[0])] = row[1]
                except: continue
    except:
        group_id_map = {}

    # 2. Genre Details
    try:
        res_details = execute_remote_query("SELECT * FROM genre_details")
        if res_details and 'rows' in res_details:
            for row in res_details['rows']:
                try:
                    raw_genre = row[0]
                    gid = int(row[1])
                    r, g, b = row[2], row[3], row[4]
                    group_name = group_id_map.get(gid, 'Miscellaneous')
                    genre_to_group[raw_genre] = group_name
                    if group_name not in group_colors:
                        group_colors[group_name] = f"rgb({r},{g},{b})"
                except:
                    continue
    except Exception as e:
        current_app.logger.error(f"Genre details fetch failed: {e}")
                
    return genre_to_group, group_colors