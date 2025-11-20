import random
import string
from datetime import datetime
from flask import request
from flask_socketio import emit, join_room, leave_room

# Import shared instances and DB helpers
from app.extensions import socketio, sessions
from app.database import log_user_to_db, save_server_stats

def generate_session_id():
    return ''.join(random.choices(string.digits, k=6))

def cleanup_empty_sessions():
    """Removes sessions that have no active users."""
    empty_sessions = [sid for sid, data in sessions.items() if not data['users']]
    for sid in empty_sessions:
        del sessions[sid]

@socketio.on('create_session')
def handle_create_session(data):
    username = data.get('username', 'Anonymous')[:30]
    
    # Generate unique ID
    session_id = generate_session_id()
    while session_id in sessions:
        session_id = generate_session_id()
    
    user_id = request.sid
    
    # Initialize session structure in memory
    sessions[session_id] = {
        'creator': user_id,
        'users': {
            user_id: { 
                'username': username, 
                'cursor': {'x': 0, 'y': 0}, 
                'hover': None 
            }
        },
        'created_at': datetime.now(),
        'current_state': { 'date_index': 0, 'display_mode': 'streams' }
    }
    
    # Log and Save Stats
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
    
    session_data = sessions[session_id]
    if len(session_data['users']) >= 10:
        emit('join_error', {'error': 'Session is full'})
        return
    
    user_id = request.sid
    session_data['users'][user_id] = { 
        'username': username, 
        'cursor': {'x': 0, 'y': 0}, 
        'hover': None 
    }
    
    log_user_to_db(username, session_id, user_id)
    save_server_stats()
    
    join_room(session_id)
    
    # Send initial state to the new joiner
    emit('session_joined', {
        'session_id': session_id,
        'user_id': user_id,
        'username': username,
        'is_creator': user_id == session_data['creator'],
        'users': {uid: {'username': u['username']} for uid, u in session_data['users'].items()},
        'current_state': session_data['current_state']
    })
    
    # Notify others in the room
    emit('user_joined', {'user_id': user_id, 'username': username}, room=session_id, skip_sid=user_id)

@socketio.on('cursor_move')
def handle_cursor_move(data):
    session_id = data.get('session_id')
    if session_id in sessions:
        # Update is broadcast to others, but we don't necessarily need to save 
        # high-frequency cursor moves to the persistent sessions dict unless needed for history.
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
        session_data = sessions[session_id]
        # Only creator can change controls? (Based on your original logic)
        if request.sid == session_data['creator']:
            if 'date_index' in data: 
                session_data['current_state']['date_index'] = data['date_index']
            if 'display_mode' in data: 
                session_data['current_state']['display_mode'] = data['display_mode']
            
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
    
    # Find which session this user was in
    for sid, session_data in list(sessions.items()):
        if user_id in session_data['users']:
            username = session_data['users'][user_id]['username']
            del session_data['users'][user_id]
            
            emit('user_left', {'user_id': user_id, 'username': username}, room=sid)
            leave_room(sid)
            stats_changed = True 
            
    cleanup_empty_sessions()
    
    if stats_changed:
        save_server_stats()