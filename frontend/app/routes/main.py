from flask import Blueprint, render_template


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