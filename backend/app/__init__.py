from flask import Flask
from flask_cors import CORS
from app.config import Config

def create_app(config_class=Config):
    # 1. 初始化 Flask 实例
    app = Flask(__name__)

    # 2. 加载配置 (包含 SECRET_KEY)
    app.config.from_object(config_class)

    # 3. 【关键修改】启用带凭证的跨域支持
    # supports_credentials=True: 允许携带 Cookie
    # resources: 指定哪些接口允许跨域 (这里是全部 /api/*)
    # origins: 指定允许的前端地址 (不能写 '*'，必须写具体地址)
    CORS(app,
         supports_credentials=True,
         resources={r"/*": {"origins": ["http://localhost:3000", "http://127.0.0.1:3000"]}}
    )

    # 4. 注册蓝图
    # 确保 app/api/rec.py 存在
    from app.api import rec
    app.register_blueprint(rec.bp)

    # 5. 健康检查
    @app.route('/health')
    def health_check():
        return {'status': 'ok', 'db_url': app.config['DB_URL']}

    return app