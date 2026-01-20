from app import create_app
import os

# 创建应用实例
app = create_app()

if __name__ == '__main__':
    # 获取端口，默认 8000
    port = int(os.environ.get('PORT', 8000))

    print("🚀 Server starting...")
    print(f"👉 Access: http://localhost:{port}")

    # 启动服务器 (Debug 模式支持热重载)
    app.run(host='0.0.0.0', port=port, debug=True)