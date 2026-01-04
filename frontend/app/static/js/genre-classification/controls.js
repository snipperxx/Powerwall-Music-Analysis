/**
 * Music Universe - Controls Module
 * 用户交互和控制面板
 */

class ControlsManager {
    constructor(universe) {
        this.universe = universe;
        this.activeGenres = new Set();
        this.yearRange = [CONFIG.YEAR.MIN, CONFIG.YEAR.MAX];
        this.showUnknownYear = true;  // 是否显示未知年份的歌曲
        
        // DOM 元素
        this.genreFilters = document.getElementById('genre-filters');
        this.dispersionSlider = document.getElementById('dispersion-slider');
        this.dispersionValue = document.getElementById('dispersion-value');
        this.sizeSlider = document.getElementById('size-slider');
        this.sizeValue = document.getElementById('size-value');
        this.brightnessSlider = document.getElementById('brightness-slider');
        this.brightnessValue = document.getElementById('brightness-value');
        this.bloomSlider = document.getElementById('bloom-slider');
        this.bloomValue = document.getElementById('bloom-value');
        this.yearMinSlider = document.getElementById('year-min');
        this.yearMaxSlider = document.getElementById('year-max');
        this.yearMinLabel = document.getElementById('year-min-label');
        this.yearMaxLabel = document.getElementById('year-max-label');
        this.btnResetCamera = document.getElementById('btn-reset-camera');
        this.btnToggleRotation = document.getElementById('btn-toggle-rotation');
        this.btnToggleBloom = document.getElementById('btn-toggle-bloom');
        this.toggleAllGenres = document.getElementById('toggle-all-genres');
        this.btnToggleUnknownYear = document.getElementById('btn-toggle-unknown-year');
        
        // 时间轴控制
        this.btnPlayTimeline = document.getElementById('btn-play-timeline');
        this.timelineSlider = document.getElementById('timeline-slider');
        this.timelineYearDisplay = document.getElementById('timeline-year');
        this.btnToggleTrails = document.getElementById('btn-toggle-trails');
        this.speedButtons = document.querySelectorAll('.speed-btn');
        
        // 时间轴状态
        this.isPlaying = false;
        this.playSpeed = 1.0;
        this.lastPlayTime = 0;
        this.currentYear = CONFIG.CENTROID.YEAR_START;
        
        // 统计
        this.statTotal = document.getElementById('stat-total');
        this.statVisible = document.getElementById('stat-visible');
        
        this.bindEvents();
    }
    
    bindEvents() {
        // 离散程度滑块
        this.dispersionSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            this.dispersionValue.textContent = `${value.toFixed(1)}x`;
            this.universe.setDispersion(value);
        });
        
        // 粒子大小滑块
        this.sizeSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            this.sizeValue.textContent = `${value.toFixed(1)}x`;
            this.universe.setParticleSize(value);
        });
        
        // 亮度滑块
        this.brightnessSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            this.brightnessValue.textContent = `${value.toFixed(2)}x`;
            this.universe.setBrightness(value);
        });
        
        // Bloom 强度滑块
        this.bloomSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            this.bloomValue.textContent = `${value.toFixed(1)}x`;
            this.universe.setBloomStrength(value);
        });
        
        // 年份滑块
        this.yearMinSlider.addEventListener('input', (e) => {
            const min = parseInt(e.target.value);
            const max = parseInt(this.yearMaxSlider.value);
            
            if (min <= max) {
                this.yearRange[0] = min;
                this.yearMinLabel.textContent = min;
                this.updateVisibility();
            }
        });
        
        this.yearMaxSlider.addEventListener('input', (e) => {
            const max = parseInt(e.target.value);
            const min = parseInt(this.yearMinSlider.value);
            
            if (max >= min) {
                this.yearRange[1] = max;
                this.yearMaxLabel.textContent = max;
                this.updateVisibility();
            }
        });
        
        // 显示/隐藏未知年份歌曲
        if (this.btnToggleUnknownYear) {
            this.btnToggleUnknownYear.addEventListener('click', () => {
                this.showUnknownYear = !this.showUnknownYear;
                this.btnToggleUnknownYear.classList.toggle('active', this.showUnknownYear);
                this.btnToggleUnknownYear.textContent = this.showUnknownYear ? 'Unknown' : 'No Unknown';
                this.updateVisibility();
            });
        }
        
        // 重置相机
        this.btnResetCamera.addEventListener('click', () => {
            this.universe.resetCamera();
            this.hideSongCard();
        });
        
        // 切换自动旋转
        this.btnToggleRotation.addEventListener('click', () => {
            const active = this.btnToggleRotation.classList.toggle('active');
            this.universe.toggleAutoRotate(active);
        });
        
        // 切换 Bloom
        this.btnToggleBloom.addEventListener('click', () => {
            const active = this.btnToggleBloom.classList.toggle('active');
            this.universe.toggleBloom(active);
        });
        
        // 全选/取消 Genre
        this.toggleAllGenres.addEventListener('click', () => {
            const allActive = this.activeGenres.size === this.genreTags?.length;
            
            if (allActive) {
                // 取消全部
                this.activeGenres.clear();
            } else {
                // 全选
                this.genreTags?.forEach(tag => {
                    this.activeGenres.add(tag.dataset.genre);
                });
            }
            
            this.updateGenreTagsUI();
            this.updateVisibility();
        });
        
        // 画布点击
        this.universe.canvas.addEventListener('click', (e) => this.onCanvasClick(e));
        
        // 歌曲卡片关闭
        document.getElementById('close-card').addEventListener('click', () => {
            this.hideSongCard();
            this.universe.highlightSong(-1);
        });
        
        // ========== 时间轴控制 ==========
        
        // 播放/暂停按钮
        if (this.btnPlayTimeline) {
            this.btnPlayTimeline.addEventListener('click', () => this.toggleTimelinePlay());
        }
        
        // 时间轴滑块
        if (this.timelineSlider) {
            this.timelineSlider.addEventListener('input', (e) => {
                const year = parseInt(e.target.value);
                this.updateTimelineYear(year);
                
                // 手动拖动时暂停播放
                if (this.isPlaying) {
                    this.pauseTimeline();
                }
            });
        }
        
        // 显示/隐藏轨迹
        if (this.btnToggleTrails) {
            this.btnToggleTrails.addEventListener('click', () => {
                // active 表示轨迹正在显示
                const wasActive = this.btnToggleTrails.classList.contains('active');
                const nowActive = !wasActive;
                
                this.btnToggleTrails.classList.toggle('active');
                this.btnToggleTrails.textContent = nowActive ? 'Hide' : 'Show';
                this.universe.toggleTrajectories(nowActive);
                
                console.log('Trajectories visible:', nowActive);
            });
        }
        
        // 播放速度按钮
        this.speedButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                this.speedButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.playSpeed = parseFloat(btn.dataset.speed);
            });
        });
    }
    
    /**
     * 初始化 Genre 过滤器
     */
    initGenreFilters(genres) {
        this.genreFilters.innerHTML = '';
        this.genreTags = [];
        
        genres.forEach(genre => {
            const color = getGenreColor(genre);
            const tag = document.createElement('div');
            tag.className = 'genre-tag active';
            tag.dataset.genre = genre;
            tag.style.backgroundColor = `${color}22`;
            tag.style.color = color;
            
            tag.innerHTML = `
                <span class="genre-dot" style="background: ${color}"></span>
                <span class="genre-name">${this.shortenGenreName(genre)}</span>
            `;
            
            tag.addEventListener('click', () => this.toggleGenre(genre, tag));
            
            this.genreFilters.appendChild(tag);
            this.genreTags.push(tag);
            this.activeGenres.add(genre);
        });
    }
    
    /**
     * 缩短 Genre 名称
     */
    shortenGenreName(name) {
        const map = {
            'Electronic': 'Elec',
            'Classical': 'Class',
            'Hip-Hop': 'Hip',
            'Country': 'Ctry',
            'Reggae': 'Regg'
        };
        return map[name] || name;
    }
    
    /**
     * 切换单个 Genre
     */
    toggleGenre(genre, tag) {
        if (this.activeGenres.has(genre)) {
            this.activeGenres.delete(genre);
            tag.classList.remove('active');
        } else {
            this.activeGenres.add(genre);
            tag.classList.add('active');
        }
        
        this.updateVisibility();
    }
    
    /**
     * 更新 Genre 标签 UI
     */
    updateGenreTagsUI() {
        this.genreTags?.forEach(tag => {
            const genre = tag.dataset.genre;
            if (this.activeGenres.has(genre)) {
                tag.classList.add('active');
            } else {
                tag.classList.remove('active');
            }
        });
    }
    
    /**
     * 更新可见性（过滤）
     */
    updateVisibility() {
        const visibleCount = this.universe.updateVisibility(this.activeGenres, this.yearRange, this.showUnknownYear);
        this.statVisible.textContent = formatNumber(visibleCount);
    }
    
    /**
     * 设置年份范围
     */
    setYearRange(min, max) {
        this.yearMinSlider.min = min;
        this.yearMinSlider.max = max;
        this.yearMinSlider.value = min;
        this.yearMaxSlider.min = min;
        this.yearMaxSlider.max = max;
        this.yearMaxSlider.value = max;
        this.yearMinLabel.textContent = min;
        this.yearMaxLabel.textContent = max;
        this.yearRange = [min, max];
    }
    
    /**
     * 更新统计信息
     */
    updateStats(total, visible) {
        this.statTotal.textContent = formatNumber(total);
        this.statVisible.textContent = formatNumber(visible);
    }
    
    /**
     * 画布点击处理
     */
    onCanvasClick(event) {
        const index = this.universe.getClickedSongIndex(event);
        
        if (index >= 0) {
            const song = this.universe.songs[index];
            this.showSongCard(song, index);
            this.universe.flyToSong(index);
        }
    }
    
    /**
     * 显示歌曲卡片
     */
    showSongCard(song, index) {
        const card = document.getElementById('song-card');
        const cardGenre = document.getElementById('card-genre');
        const cardTitle = document.getElementById('card-title');
        const cardYear = document.getElementById('card-year');
        const cardId = document.getElementById('card-id');
        
        const color = getGenreColor(song.predicted_genre);
        
        cardGenre.textContent = song.predicted_genre;
        cardGenre.style.backgroundColor = `${color}33`;
        cardGenre.style.color = color;
        
        cardTitle.textContent = song.title || 'Unknown Title';
        cardYear.textContent = song.year > 0 ? `Year: ${song.year}` : 'Year: Unknown';
        cardId.textContent = `ID: ${song.song_id}`;
        
        // 准备音频
        if (typeof audioManager !== 'undefined') {
            audioManager.stop();
            audioManager.currentSongIndex = index;
            audioManager.audioElement.src = song.url || '';
        }
        
        card.classList.remove('hidden');
        // 触发重绘以启动动画
        card.offsetHeight;
        card.classList.add('visible');
    }
    
    /**
     * 隐藏歌曲卡片
     */
    hideSongCard() {
        const card = document.getElementById('song-card');
        card.classList.remove('visible');
        
        if (typeof audioManager !== 'undefined') {
            audioManager.stop();
        }
        
        setTimeout(() => {
            card.classList.add('hidden');
        }, 400);
    }
    
    /**
     * 导航到搜索结果
     */
    navigateToSong(index) {
        if (index < 0 || index >= this.universe.songs.length) return;
        
        const song = this.universe.songs[index];
        this.showSongCard(song, index);
        this.universe.flyToSong(index);
    }
    
    // ==================== 时间轴控制方法 ====================
    
    /**
     * 切换时间轴播放/暂停
     */
    toggleTimelinePlay() {
        if (this.isPlaying) {
            this.pauseTimeline();
        } else {
            this.playTimeline();
        }
    }
    
    /**
     * 开始播放时间轴
     */
    playTimeline() {
        this.isPlaying = true;
        this.btnPlayTimeline.classList.add('playing');
        this.lastPlayTime = performance.now();
        
        // 如果已经到终点，从头开始
        if (this.currentYear >= CONFIG.CENTROID.YEAR_END) {
            this.currentYear = CONFIG.CENTROID.YEAR_START;
            this.updateTimelineYear(this.currentYear);
        }
        
        this.animateTimeline();
    }
    
    /**
     * 暂停时间轴
     */
    pauseTimeline() {
        this.isPlaying = false;
        this.btnPlayTimeline.classList.remove('playing');
    }
    
    /**
     * 时间轴动画循环
     */
    animateTimeline() {
        if (!this.isPlaying) return;
        
        const now = performance.now();
        const deltaTime = (now - this.lastPlayTime) / 1000; // 转换为秒
        this.lastPlayTime = now;
        
        // 根据播放速度更新年份
        this.currentYear += deltaTime * this.playSpeed;
        
        // 检查是否到达终点
        if (this.currentYear >= CONFIG.CENTROID.YEAR_END) {
            this.currentYear = CONFIG.CENTROID.YEAR_END;
            this.updateTimelineYear(this.currentYear);
            this.pauseTimeline();
            return;
        }
        
        this.updateTimelineYear(this.currentYear);
        
        requestAnimationFrame(() => this.animateTimeline());
    }
    
    /**
     * 更新时间轴年份显示和位置
     */
    updateTimelineYear(year) {
        this.currentYear = year;
        const roundedYear = Math.round(year);
        
        // 更新滑块位置
        if (this.timelineSlider) {
            this.timelineSlider.value = roundedYear;
        }
        
        // 更新年份显示
        if (this.timelineYearDisplay) {
            this.timelineYearDisplay.textContent = roundedYear;
        }
        
        // 更新 universe 中的质心位置
        this.universe.updateTimelineYear(year);
    }
}

// 全局实例
let controlsManager;
