/**
 * Music Universe - Configuration
 * 全局配置和常量
 */

const CONFIG = {
    // API 端点
    API: {
        SONGS: '/api/songs',
        GENRES: '/api/genres',
        STATS: '/api/stats',
        CENTROIDS: '/api/centroids'
    },
    
    // 相机设置
    CAMERA: {
        FOV: 60,
        NEAR: 0.1,
        FAR: 10000,
        INITIAL_POSITION: { x: 0, y: 100, z: 400 },
        MIN_DISTANCE: 10,
        MAX_DISTANCE: 500
    },
    
    // 粒子设置
    PARTICLES: {
        BASE_SIZE: 2.0,
        MIN_SIZE: 0.5,
        MAX_SIZE: 6.0,
        OPACITY: 0.6,
        HIGHLIGHT_SCALE: 8.0,
        FADE_OPACITY: 0.05
    },
    
    // 动画设置
    ANIMATION: {
        AUTO_ROTATE_SPEED: 0.0003,
        CAMERA_TRANSITION_DURATION: 2.0,
        DISPERSION_TRANSITION_DURATION: 1.0,
        PULSE_SPEED: 2.0
    },
    
    // 后处理效果
    BLOOM: {
        STRENGTH: 0.8,
        RADIUS: 0.5,
        THRESHOLD: 0.3
    },
    
    // 搜索设置
    SEARCH: {
        MAX_RESULTS: 20,
        DEBOUNCE_MS: 150
    },
    
    // 年份范围
    YEAR: {
        MIN: 1900,
        MAX: 2024
    },
    
    // 质心轨迹设置
    CENTROID: {
        YEAR_START: 1960,
        YEAR_END: 2010,
        TUBE_RADIUS: 2,             // 轨迹管道半径
        TUBE_SEGMENTS: 64,          // 管道分段数
        POINT_SIZE: 3.0,            // 当前年份质心点大小
        POINT_HIGHLIGHT_SIZE: 3.0,  // 高亮时质心点大小
        PLAY_SPEED: 1.0,            // 播放速度（年/秒）
        TRAIL_OPACITY: 0.1,         // 轨迹透明度（未使用，用下面的替代）
        TRAIL_FADE_START: 0.3,      // 轨迹渐变起始点（0-1）
        
        // 静态轨迹透明度控制
        STATIC_GLOW_ALPHA: 0.2,     // 外层发光的透明度 (0-1)
        STATIC_CORE_ALPHA: 0.4,     // 内层核心的透明度 (0-1)
        
        // 过山车模式相机偏移
        ROLLERCOASTER_CAMERA_OFFSET: { x: 10, y: 6, z: 15 },
        
        // 观看模式相机位置
        VIEWING_CAMERA_POSITION: { x: 0, y: 80, z: 120 },
        
        // 轨迹进度透明度控制（观看模式）
        REACHED_OPACITY: 1.0,       // 已到达部分的透明度 (0-1)
        UNREACHED_OPACITY: 0.1      // 未到达部分的透明度 (0-1)
    }
};

// Genre 颜色映射 - 宇宙配色
const GENRE_COLORS = {
    'Rock': '#E07A5F',       // 珊瑚橙
    'Electronic': '#00D4FF', // 电光蓝
    'Pop': '#FF6B9D',        // 霓虹粉
    'Hip-Hop': '#9B5DE5',    // 霓虹紫
    'Jazz': '#6A0572',       // 深酒红
    'Classical': '#F4D35E',  // 金黄
    'R&B': '#FF8C42',        // 琥珀橙
    'Country': '#8CB369',    // 橄榄绿
    'Metal': '#4A5568',      // 暗钢蓝
    'Folk': '#C9ADA7',       // 暖灰粉
    'Reggae': '#57CC99',     // 翠绿
    'Blues': '#577590',      // 灰蓝
    'Latin': '#F94144',      // 烈焰红
    'Punk': '#CAFFBF',       // 酸绿
    'Soul': '#FFB703',       // 向日葵金
};

// 默认颜色（未知 genre）
const DEFAULT_COLOR = '#FFFFFF';

/**
 * 获取 genre 对应的颜色
 */
function getGenreColor(genre) {
    return GENRE_COLORS[genre] || DEFAULT_COLOR;
}

/**
 * 十六进制颜色转 RGB 数组 (0-1)
 */
function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
        r: parseInt(result[1], 16) / 255,
        g: parseInt(result[2], 16) / 255,
        b: parseInt(result[3], 16) / 255
    } : { r: 1, g: 1, b: 1 };
}

/**
 * 格式化数字（千位分隔符）
 */
function formatNumber(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
