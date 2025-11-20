# IAMA: Interactive Atlas of Music Analytics

**APWVR / Seminar 2025(26) / Group 2**

IAMA is a comprehensive platform for exploring music evolution through data visualization and machine learning. It combines the **Million Song Dataset (MSD)** with **Spotify** streaming data to visualize global trends, genre classifications, and artist networks in a collaborative, real-time environment.

## 🎵 Core Modules

The application consists of six analytical features presented through an interactive "scrollytelling" interface:

1.  **Genre Classification**: A machine learning model that predicts song genres based on audio features (timbre, pitch, loudness) extracted from the MSD.
2.  **Song Trend Analysis**: Visualization of how acoustic attributes and genre popularity have evolved over decades.
3.  **Choropleth Map**: An interactive world map tracking the geographical spread of music. Supports time-travel (Weekly, Monthly, Yearly) using Spotify chart data.
4.  **Artist Network**: A node-link visualization projected onto the world map, displaying artist similarities and cross-border influence.
5.  **Music Recommendation**: A system that suggests songs based on user listening history and visualizes the discovery path.
6.  **Pattern Recognition (Rights Protection)**: An audio fingerprinting tool designed to detect potential copyright violations by comparing uploaded audio against the database.

## 🤝 Real-Time Collaboration

Powered by **Flask-SocketIO**, the platform supports synchronous multi-user sessions:
*   **Live Cursors**: See the mouse movements of other users in your session.
*   **State Synchronization**: Admins can control the timeline and display modes for all viewers.
*   **Session Chat**: Integrated chat for discussing data findings in real-time.

## 🛠️ Technology Stack

*   **Backend**: Python 3.11, Flask, Flask-SocketIO.
*   **Database Interface**: Custom REST adapter connecting to a remote DuckDB instance.
*   **Frontend**: HTML5, Jinja2, CSS3 (Glitch/Grain aesthetic), JavaScript.
*   **Infrastructure**: Docker & Docker Compose.

## 📂 Project Structure

```text
IAMA/
├── docker-compose.yml       # Service definition and Environment config
├── frontend/                # Main Web Application
│   ├── Dockerfile           # Python image setup
│   ├── main.py              # Flask Server & SocketIO logic
│   ├── app/                 # Application logic
│   │   ├── routes/          # Admin, API, and Auth routes
│   │   ├── templates/       # HTML pages
│   │   └── static/          # JS visualizations & CSS
├── research/                # Data Science & ML Notebooks
│   ├── notebook.ipynb       # Analysis work
│   └── ...                  # Feature extraction scripts
└── logs/                    # Server application logs
```

## 🚀 Installation & Setup

The project is designed to run entirely via Docker. Configuration is handled directly in the `docker-compose.yml` file.

### 1. Configure `docker-compose.yml`

Open `docker-compose.yml` and ensure the `environment` variables are set correctly for your infrastructure:

```yaml
version: '3.8'

services:
  web:
    build: ./frontend
    ports:
      - "5000:5000"
    volumes:
      - ./frontend:/app  # Mounts code for development
      - ./logs:/app/logs # Persist logs
    environment:
      - PORT=5000
      - SECRET_KEY=your_secure_random_string
      # Database Connection (Remote DuckDB)
      - DB_URL=http://remote-db-host:8000/query
      - DB_USER=your_db_user
      - DB_PASS=your_db_password
      # Admin Panel Credentials
      - ADMIN_USER=admin
      - ADMIN_PASS=change_me
```

### 2. Build and Run

```bash
docker-compose up --build
```

*   **Web Interface**: `http://localhost:5000`
*   **Admin Panel**: `http://localhost:5000/admin`

## 🔌 API & Data Flow

The backend acts as a middleware between the frontend visualizations and the remote DuckDB instance.

### Visualization Endpoints
*   **`GET /api/choropleth-data`**: Aggregates streaming data based on the requested granularity (`7` days, `30` days, or `365` days). It automatically maps genre colors and calculates top artists per country.

### Database V1 API
A generic API wrapper allows the frontend to query the database dynamically:
*   `GET /api/v1/tables`: List available tables.
*   `GET /api/v1/<table_name>`: Fetch raw data with filtering.
*   `POST /api/v1/sql/execute`: (Admin) Execute raw SQL for complex analysis.

### Database Schema
The system bridges two major datasets:
1.  **Million Song Dataset (MSD)**: `metadata_songs`, `analysis_songs`, `segments_pitches`, `segments_timbre`.
2.  **Streaming Data**: `stream_monthly_best`, `stream_yearly_best` (aggregated by country and date).

## 🛡️ Admin Dashboard

The application includes a secured admin area (`/admin`) to manage the server without direct shell access:
*   **System Stats**: Monitor active SocketIO sessions and concurrent users.
*   **SQL Console**: Execute queries directly against the connected database.
*   **Log Viewer**: Read live server logs (`logs/server.log`) via the web UI.
*   **Environment Config**: View current configuration keys.

## 📜 License
APWVR Project - Group 2 (2025).