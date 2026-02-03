from flask import Blueprint, render_template, send_from_directory
from app.config import Config


bp = Blueprint('main', __name__)



@bp.route('/')
def index():
    return render_template('index.html')

@bp.route('/feature/<feature_name>')
def feature(feature_name):
    template_map = {
        "genre-classification": "genre-classification.html",
        "trends": "trends.html",
        "choropleth": "choropleth.html",
        "artist-network": "artist-network.html",
        "recommendations": "recommendations.html",
        "pattern-recognition": "pattern-recognition.html"
    }
    template_file = template_map.get(feature_name)
    if template_file:
        return render_template(template_file, page_title=feature_name.replace('-', ' '))
    else:
        return "page not found", 404
    
@bp.route('/css/<path:filename>')
def serve_css(filename):
    return send_from_directory(Config.FRONTEND_DIR / "css", filename)

@bp.route('/js/<path:filename>')
def serve_js(filename):
    return send_from_directory(Config.FRONTEND_DIR / "js", filename)

@bp.route('/assets/<path:filename>')
def serve_assets(filename):
    return send_from_directory(Config.FRONTEND_DIR / "assets", filename)

@bp.route('/favicon.ico')
def favicon():
    return send_from_directory(Config.FRONTEND_DIR / "assets", "favicon.ico")

@bp.route('/audio/<path:filename>')
def serve_audio(filename):
    return send_from_directory(Config.FRONTEND_DIR / "audio", filename)