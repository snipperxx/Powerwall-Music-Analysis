import os

# 尝试获取项目根目录
BASE_DIR = os.path.abspath(os.path.dirname(__file__))


class Config:
    # 1. 基础安全配置
    # 从 .env 读取 SECRET_KEY，如果没读到则使用默认值
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'dev-key-if-env-missing'

    # 2. 远程数据库配置 (通过 HTTP API 访问)
    DB_URL = os.environ.get('DB_URL')
    DB_USER = os.environ.get('DB_USER')
    DB_PASS = os.environ.get('DB_PASS')
    DB_TIMEOUT = int(os.environ.get('DB_TIMEOUT', 60))  # 默认60秒超时
    
    # 验证必需的数据库配置
    if not all([DB_URL, DB_USER, DB_PASS]):
        print("[Config] Warning: Missing database credentials!")
    else:
        print(f"[Config] Mode: Remote API | DB: {DB_URL}")

    # 3. 其他配置
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JSON_AS_ASCII = False  # 支持中文返回

