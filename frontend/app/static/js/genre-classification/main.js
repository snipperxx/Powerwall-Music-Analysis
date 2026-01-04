/**
 * Music Universe - Main Entry Point
 * 应用初始化和数据加载
 */

async function initApp() {
    console.log('🌌 Music Universe initializing...');
    
    // 初始化 UI 管理器
    uiManager = new UIManager();
    uiManager.updateLoadProgress(5, 'Initializing renderer...');
    
    // 初始化 Three.js 宇宙
    universe = new MusicUniverse();
    await universe.init();
    uiManager.updateLoadProgress(15, 'Loading song data...');
    
    try {
        // 加载歌曲数据
        const songs = await loadSongs();
        uiManager.updateLoadProgress(70, 'Building star field...');
        
        // 加载 genre 颜色配置
        const genreColors = await loadGenres();
        uiManager.updateLoadProgress(80, 'Creating particles...');
        
        // 创建粒子系统
        const { genres, count } = await universe.loadSongs(songs, genreColors);
        uiManager.updateLoadCount(count, count);
        uiManager.updateLoadProgress(90, 'Initializing controls...');
        
        // 初始化控制器
        controlsManager = new ControlsManager(universe);
        controlsManager.initGenreFilters(genres);
        controlsManager.updateStats(count, count);
        
        // 设置年份范围（避免栈溢出，不使用展开运算符）
        let minYear = 9999, maxYear = 0;
        for (const song of songs) {
            if (song.year > 0) {
                if (song.year < minYear) minYear = song.year;
                if (song.year > maxYear) maxYear = song.year;
            }
        }
        if (maxYear > 0) {
            controlsManager.setYearRange(minYear, maxYear);
        }
        
        // 初始化搜索
        searchManager = new SearchManager(universe, controlsManager);
        searchManager.buildIndex(songs);
        
        // 加载质心数据（用于轨迹显示）
        uiManager.updateLoadProgress(95, 'Loading evolution data...');
        const centroids = await loadCentroids();
        if (centroids) {
            universe.loadCentroids(centroids);
        }
        
        // 初始化 Guided Tour
        window.tourController = new TourController(universe, controlsManager);
        
        uiManager.updateLoadProgress(100, 'Ready!');
        
        // 延迟隐藏加载屏幕
        setTimeout(() => {
            uiManager.hideLoadingScreen();
            console.log('🚀 Music Universe ready!');
        }, 500);
        
    } catch (error) {
        console.error('Failed to initialize:', error);
        uiManager.showError('Failed to load data. Please try again.');
    }
}

/**
 * 加载歌曲数据
 */
async function loadSongs() {
    try {
        const response = await fetch(CONFIG.API.SONGS);
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        
        const songs = await response.json();
        console.log(`Loaded ${songs.length} songs`);
        
        return songs;
        
    } catch (error) {
        console.error('Error loading songs:', error);
        
        // 如果 API 失败，尝试生成演示数据
        console.log('Generating demo data...');
        return generateDemoData();
    }
}

/**
 * 加载 Genre 颜色配置
 */
async function loadGenres() {
    try {
        const response = await fetch(CONFIG.API.GENRES);
        
        if (!response.ok) {
            return GENRE_COLORS;
        }
        
        return await response.json();
        
    } catch (error) {
        console.warn('Using default genre colors');
        return GENRE_COLORS;
    }
}

/**
 * 加载质心数据
 */
async function loadCentroids() {
    try {
        const response = await fetch(CONFIG.API.CENTROIDS);
        
        if (!response.ok) {
            console.warn('Centroids data not available');
            return null;
        }
        
        const data = await response.json();
        console.log(`Loaded centroids for ${Object.keys(data.genres).length} genres`);
        return data;
        
    } catch (error) {
        console.warn('Could not load centroids:', error);
        return null;
    }
}

/**
 * 生成演示数据（当 API 不可用时）
 */
function generateDemoData() {
    const genres = Object.keys(GENRE_COLORS);
    const count = 50000; // 演示用 5 万首
    const songs = [];
    
    const titles = [
        'Starlight', 'Nebula Dream', 'Cosmic Wave', 'Solar Wind',
        'Galaxy Rider', 'Pulsar Beat', 'Dark Matter', 'Supernova',
        'Orbit', 'Gravity', 'Infinity', 'Aurora', 'Eclipse',
        'Meteor Shower', 'Black Hole', 'Time Warp', 'Space Odyssey',
        'Lunar Phase', 'Stellar Core', 'Void Walker', 'Light Speed',
        'Quantum Leap', 'Event Horizon', 'Celestial', 'Astral'
    ];
    
    const adjectives = ['Lost', 'Electric', 'Midnight', 'Eternal', 'Silent',
                        'Burning', 'Frozen', 'Golden', 'Silver', 'Crimson'];
    
    for (let i = 0; i < count; i++) {
        const genre = genres[Math.floor(Math.random() * genres.length)];
        
        // 根据 genre 创建聚类效果
        const genreIndex = genres.indexOf(genre);
        const clusterAngle = (genreIndex / genres.length) * Math.PI * 2;
        const clusterRadius = 30 + Math.random() * 20;
        
        const baseX = Math.cos(clusterAngle) * clusterRadius;
        const baseZ = Math.sin(clusterAngle) * clusterRadius;
        
        // 添加随机偏移
        const x = baseX + (Math.random() - 0.5) * 40;
        const y = (Math.random() - 0.5) * 60;
        const z = baseZ + (Math.random() - 0.5) * 40;
        
        const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
        const noun = titles[Math.floor(Math.random() * titles.length)];
        
        songs.push({
            song_id: `DEMO${i.toString().padStart(7, '0')}`,
            predicted_genre: genre,
            x, y, z,
            title: `${adj} ${noun} ${Math.floor(Math.random() * 100)}`,
            year: 1960 + Math.floor(Math.random() * 65),
            url: ''
        });
    }
    
    return songs;
}

/**
 * 初始化面板切换按钮
 */
function initPanelToggles() {
    const leftPanel = document.getElementById('control-panel');
    const rightPanel = document.getElementById('tour-panel');
    const leftToggle = document.getElementById('btn-toggle-left-panel');
    const rightToggle = document.getElementById('btn-toggle-right-panel');
    
    if (leftToggle && leftPanel) {
        leftToggle.addEventListener('click', () => {
            const isCollapsed = leftPanel.classList.toggle('collapsed');
            leftToggle.classList.toggle('panel-collapsed', isCollapsed);
            leftToggle.textContent = isCollapsed ? '▶' : '◀';
        });
    }
    
    if (rightToggle && rightPanel) {
        rightToggle.addEventListener('click', () => {
            const isCollapsed = rightPanel.classList.toggle('collapsed');
            rightToggle.classList.toggle('panel-collapsed', isCollapsed);
            rightToggle.textContent = isCollapsed ? '◀' : '▶';
        });
    }
}

// 启动应用
document.addEventListener('DOMContentLoaded', () => {
    initApp();
    initPanelToggles();
});
