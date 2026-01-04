/**
 * Music Universe - Guided Tour Configuration
 * 章节配置文件 - 修改此文件来定制你的故事
 */

const TOUR_CHAPTERS = [
    {
        id: 'intro',
        title: 'Welcome!',
        description: '§ This is a visualization of the acoustic feature distribution of one million songs.\n' +
            '\n' +
            '§ Each dot represents a song, and the color indicates its genre.\n' +
            '\n' +
            '§ The lines represent the temporal movement of the centroid of each genre over time.',
        
        // 相机设置
        camera: {
            position: { x: 80, y: 200, z: 470 },
            lookAt: { x: 138, y: 50, z: 0 }
        },
        
        // 高亮的 genre（null = 全部显示）
        highlightGenres: null,
        
        // 轨迹显示
        showTrajectories: true,
        
        // 时间轴设置（null = 不改变）
        timeline: null,
        
        // 年份范围过滤（静态）
        yearRange: [1900, 2024],
        
        // 停留时间（秒）
        duration: 5,
        
        // 自动旋转
        autoRotate: false
    },
    
    {
        id: 'rock-dominance',
        title: 'Rock\'s dominant position',
        description: '§ Rock (in red) is the largest genre cluster and has dominated popular music since the 1960s.\n' +
                        '\n' +
                    '§ It serves as the "parent" genre for many other styles.',
        
        camera: {
            position: { x: -266, y: 330, z: 88 },
            lookAt: { x: 68, y: -26, z: -20 }
        },
        
        highlightGenres: ['Rock'],
        showTrajectories: true,
        
        // Genre Evolution 时间轴动画
        timeline: {
            startYear: 1960,
            endYear: 1983,
            autoPlay: false,
            playSpeed: 3
        },
        

        
        duration: 6,
        autoRotate: false
    },
    
    {
        id: 'rock-split',
        title: 'The diversification of the 1970s',
        description: '§ In the 1970s, rock began to diverge: \n' +
            '\n' +
            'one branch moved toward heavier, more technical metal (gray),' +
            'another shifted toward simpler, more raw punk (green).\n' +
            '\n' +
            '§ This marked an important watershed in music history.',
        
        camera: {
            position: { x: -236, y: 336, z: -2 },
            lookAt: { x: -144, y: 11, z: 9 }
        },
        
        highlightGenres: ['Rock', 'Metal', 'Punk'],
        showTrajectories: true,
        
        // Genre Evolution 时间轴动画
        timeline: {
            startYear: 1970,
            endYear: 1990,
            autoPlay: false,
            playSpeed: 2
        },
        

        
        duration: 8,
        autoRotate: false
    },
    
    {
        id: 'electronic-rise',
        title: 'Rise of electronic music',
        description: '§ In the 1980s, synthesizers and electronic gear became popular.\n' +
                        '\n' +
            '§ This fueled the rise of electronic music (blue).\n' +
                        '\n' +
            '§ It moved into the mainstream and influenced many other genres.',
        
        camera: {
            position: { x: -200, y: 280, z: -140 },
            lookAt: { x: -40, y: 127, z: -50 }
        },
        
        highlightGenres: ['Electronic'],
        showTrajectories: true,
        
        // Genre Evolution 时间轴动画
        timeline: {
            startYear: 1960,
            endYear: 2000,
            autoPlay: false,
            playSpeed: 3
        },
        

        
        duration: 10,
        autoRotate: false
    },
    
    {
        id: 'hiphop-rnb',
        title: 'The fusion of Hip-Hop and R&B',
        description: '§ Starting in the 1990s, the boundaries between Hip-Hop (purple) and R&B (orange) became increasingly blurred.\n' +
                                    '\n' +
            '§ The two trajectories gradually converged, reflecting a deep fusion of the styles.',
        
        camera: {
            position: { x: -188, y: 263, z: 45 },
            lookAt: { x: 5, y: 100, z: 18 }
        },
        
        highlightGenres: ['Pop', 'RnB'],
        showTrajectories: true,
        
        // Genre Evolution 时间轴动画
        timeline: {
            startYear: 1965,
            endYear: 2010,
            autoPlay: true,
            playSpeed: 3
        },
        

        
        duration: 10,
        autoRotate: false
    },
    
    {
        id: 'world-island',
        title: 'The isolated island of World music',
        description: '§ World music has remained independent, forming an "isolated island."\n' +
                                                '\n' +
            '§ Its scales, rhythms, and instruments are completely different from the mainstream,\n' +
                                                '\n' +
            '§ This distinction is clearly captured by our algorithm.',
        
        camera: {
            position: { x: 190, y: -128, z: 273 },
            lookAt: { x: 166, y: -127, z: 238 }
        },
        
        highlightGenres: ['World', 'Latin', 'Reggae'],
        showTrajectories: true,
        


    },
    
    {
        id: 'conclusion',
        title: 'Conclusion',
        description: '§ This is the story of 100 years of musical evolution.\n' +
                                                            '\n' +
            '§ Behind each dot lies a song, a melody, a memory of an era.\n' +
                                                            '\n' +
            '§ Now, it\'s your turn to explore.',
        
        camera: {
            position: { x: 103, y: 123, z: 394 },
            lookAt: { x: 103, y: 23, z: -6 }
        },
        
        highlightGenres: null,
        showTrajectories: true,
        

        

        
        duration: 5,
        autoRotate: true
    }
];

// Tour 全局设置
const TOUR_CONFIG = {
    // 相机过渡动画时长（秒）
    cameraTransitionDuration: 2.0,
    
    // 章节之间的淡入淡出时长（秒）
    fadeTransitionDuration: 0.5,
    
    // 是否显示章节进度指示器
    showProgressIndicator: true,
    
    // 是否允许跳过
    allowSkip: true,
    
    // 自动播放下一章节
    autoAdvance: false
};


/*
===========================================
参数说明
===========================================

【timeline】控制 Genre Evolution 轨迹动画（右下角的时间轴）
  - year: 直接跳到某一年（不播放动画）
  - startYear: 动画起始年份
  - endYear: 动画结束年份  
  - autoPlay: true/false 是否自动播放
  - playSpeed: 播放速度（年/秒），如 2 表示每秒播放2年

【yearRangeAnimation】控制左侧 YEAR RANGE 滑块动画
  - startRange: [min, max] 动画起始时的年份范围
  - endRange: [min, max] 动画结束时的年份范围
  - playSpeed: （可选）播放速度，默认使用 timeline 的 playSpeed

【yearRange】静态年份范围
  - 如果没有 yearRangeAnimation，则使用这个静态值
  - 格式：[min, max]

两个动画会同步进行，在相同时间内完成。

示例组合：
1. 只有 timeline 动画，yearRange 静态：
   timeline: { startYear: 1970, endYear: 1990, autoPlay: true, playSpeed: 2 },
   yearRange: [1960, 2000]

2. timeline 和 yearRange 同时动画：
   timeline: { startYear: 1970, endYear: 1990, autoPlay: true, playSpeed: 2 },
   yearRangeAnimation: { startRange: [1965, 1970], endRange: [1965, 1990] }

3. 只有 yearRange 动画，timeline 静态：
   timeline: { year: 1980, autoPlay: false },
   yearRangeAnimation: { startRange: [1960, 1960], endRange: [1960, 2000], playSpeed: 3 }

4. 都是静态：
   timeline: { year: 2000, autoPlay: false },
   yearRange: [1960, 2020]
*/
