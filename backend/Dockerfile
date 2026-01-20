# 1. 使用轻量级 Python 3.9 基础镜像
FROM python:3.9-slim

# 2. 设置容器内的工作目录
WORKDIR /code

# 3. 优化：先只复制依赖文件，利用 Docker 缓存加速构建
COPY requirements.txt .

# 4. 安装依赖
RUN pip install --no-cache-dir -r requirements.txt

# 5. 复制剩下的所有代码 (app文件夹, main.py, .env 等)
COPY . .

# 6. 暴露端口 (和 main.py 里的 5000 对应)
EXPOSE 8000

# 7. 启动命令
# 开发模式用这个：
CMD ["python", "main.py"]

# 生产模式建议改用 gunicorn (并发性能更好)：
# CMD ["gunicorn", "-w", "4", "-b", "0.0.0.0:5000", "main:app"]