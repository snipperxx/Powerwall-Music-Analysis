from flask_socketio import SocketIO



socketio = SocketIO(cors_allowed_origins="*")

# Global in-memory storage
sessions = {}