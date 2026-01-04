/**
 * Music Universe - Guided Tour Controller
 * 管理章节播放和状态
 */

class TourController {
    constructor(universe, controlsManager) {
        this.universe = universe;
        this.controls = controlsManager;
        
        this.chapters = TOUR_CHAPTERS;
        this.currentChapterIndex = -1;
        this.isPlaying = false;
        this.isPaused = false;
        
        this.chapterTimer = null;
        this.timelineTimer = null;
        
        // DOM 元素
        this.tourPanel = null;
        this.chapterCards = [];
        
        this.init();
    }
    
    init() {
        this.createTourUI();
        this.bindEvents();
    }
    
    createTourUI() {
        // 使用 HTML 中已有的 tour-panel
        this.tourPanel = document.getElementById('tour-panel');
        
        // 生成章节卡片
        const container = document.getElementById('tour-chapter-container');
        if (container) {
            container.innerHTML = this.chapters.map((chapter, index) => 
                this.createChapterCard(chapter, index)
            ).join('');
        }
    }
    
    createChapterCard(chapter, index) {
        const genresText = chapter.highlightGenres 
            ? chapter.highlightGenres.join(', ')
            : 'all';
            
        return `
            <div class="tour-chapter-card" data-chapter-index="${index}">
                <div class="chapter-header">
                    <div class="chapter-number">${index + 1}</div>
                    <h4 class="chapter-title">${chapter.title}</h4>
                    <span class="chapter-expand-icon">▼</span>
                </div>
                <div class="chapter-details">
                    <div class="chapter-details-inner">
                        <p class="chapter-description">${chapter.description}</p>
                        <div class="chapter-meta">
                            <span class="chapter-tag">🎵 ${genresText}</span>
                            ${chapter.yearRange ? `<span class="chapter-tag">📅 ${chapter.yearRange[0]}-${chapter.yearRange[1]}</span>` : ''}
                        </div>
                        <button class="chapter-play-btn" data-chapter-index="${index}">▶ Play</button>
                    </div>
                </div>
            </div>
        `;
    }
    
    bindEvents() {
        // 开始 Tour
        document.getElementById('btn-start-tour').addEventListener('click', () => {
            this.startTour();
        });
        
        // 结束 Tour
        document.getElementById('btn-stop-tour').addEventListener('click', () => {
            this.stopTour();
        });
        
        // 章节头部点击 - 展开/折叠
        document.querySelectorAll('.chapter-header').forEach(header => {
            header.addEventListener('click', (e) => {
                const card = header.closest('.tour-chapter-card');
                const index = parseInt(card.dataset.chapterIndex);
                
                // 折叠其他卡片
                document.querySelectorAll('.tour-chapter-card').forEach(c => {
                    if (c !== card) {
                        c.classList.remove('expanded');
                    }
                });
                
                // 切换当前卡片
                card.classList.toggle('expanded');
                
                // 应用章节设置（但不自动播放）
                if (card.classList.contains('expanded')) {
                    this.goToChapter(index);
                }
            });
        });
        
        // 章节播放按钮
        document.querySelectorAll('.chapter-play-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.chapterIndex);
                this.playFromChapter(index);
            });
        });
        
        // 导航按钮（如果存在的话）
        const prevBtn = document.getElementById('btn-tour-prev');
        const nextBtn = document.getElementById('btn-tour-next');
        const pauseBtn = document.getElementById('btn-tour-pause');
        
        if (prevBtn) {
            prevBtn.addEventListener('click', () => this.previousChapter());
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => this.nextChapter());
        }
        if (pauseBtn) {
            pauseBtn.addEventListener('click', () => this.togglePause());
        }
    }
    
    startTour() {
        this.isPlaying = true;
        this.isPaused = false;
        this.currentChapterIndex = -1;
        
        document.getElementById('btn-start-tour').classList.add('hidden');
        document.getElementById('btn-stop-tour').classList.remove('hidden');
        
        this.nextChapter();
    }
    
    stopTour() {
        this.isPlaying = false;
        this.isPaused = false;
        this.clearTimers();
        
        document.getElementById('btn-start-tour').classList.remove('hidden');
        document.getElementById('btn-stop-tour').classList.add('hidden');
        
        // 移除所有章节高亮和展开
        document.querySelectorAll('.tour-chapter-card').forEach(card => {
            card.classList.remove('active');
            card.classList.remove('expanded');
        });
        
        // 恢复默认状态
        this.resetToDefault();
    }
    
    playFromChapter(index) {
        if (!this.isPlaying) {
            this.isPlaying = true;
            document.getElementById('btn-start-tour').classList.add('hidden');
            document.getElementById('btn-stop-tour').classList.remove('hidden');
            document.getElementById('tour-now-playing').classList.remove('hidden');
        }
        
        this.currentChapterIndex = index - 1;
        this.nextChapter();
    }
    
    goToChapter(index) {
        // 单独跳转到某章节（不自动播放）
        this.applyChapter(this.chapters[index]);
        
        // 更新卡片高亮
        document.querySelectorAll('.tour-chapter-card').forEach((card, i) => {
            card.classList.toggle('active', i === index);
        });
    }
    
    nextChapter() {
        this.clearTimers();
        
        this.currentChapterIndex++;
        
        if (this.currentChapterIndex >= this.chapters.length) {
            // Tour 结束
            this.stopTour();
            return;
        }
        
        const chapter = this.chapters[this.currentChapterIndex];
        this.applyChapter(chapter);
        this.updateUI(chapter);
        
        // 设置自动进入下一章
        if (TOUR_CONFIG.autoAdvance && !this.isPaused) {
            this.scheduleNextChapter(chapter);
        }
    }
    
    previousChapter() {
        if (this.currentChapterIndex > 0) {
            this.currentChapterIndex -= 2;
            this.nextChapter();
        }
    }
    
    togglePause() {
        this.isPaused = !this.isPaused;
        const btn = document.getElementById('btn-tour-pause');
        btn.textContent = this.isPaused ? '▶ 继续' : '⏸ 暂停';
        
        if (this.isPaused) {
            this.clearTimers();
        } else {
            const chapter = this.chapters[this.currentChapterIndex];
            this.scheduleNextChapter(chapter);
        }
    }
    
    scheduleNextChapter(chapter) {
        // 计算总时长（包括时间轴动画）
        let duration = chapter.duration || 5;
        
        if (chapter.timeline && chapter.timeline.autoPlay) {
            const yearRange = chapter.timeline.endYear - chapter.timeline.startYear;
            const playSpeed = chapter.timeline.playSpeed || 1;
            duration = Math.max(duration, yearRange / playSpeed + 2);
        }
        
        this.chapterTimer = setTimeout(() => {
            if (this.isPlaying && !this.isPaused) {
                this.nextChapter();
            }
        }, duration * 1000);
    }
    
    applyChapter(chapter) {
        // 1. 移动相机
        if (chapter.camera) {
            this.animateCamera(chapter.camera);
        }
        
        // 2. 设置高亮 genre
        if (chapter.highlightGenres) {
            this.setHighlightGenres(chapter.highlightGenres);
        } else {
            this.showAllGenres();
        }
        
        // 3. 显示/隐藏轨迹
        if (this.universe.toggleTrajectories) {
            this.universe.toggleTrajectories(chapter.showTrajectories);
            // 同步 UI 按钮
            const trailBtn = document.getElementById('btn-toggle-trails');
            if (trailBtn) {
                trailBtn.classList.toggle('active', chapter.showTrajectories);
                trailBtn.textContent = chapter.showTrajectories ? 'Hide' : 'Show';
            }
        }
        
        // 4. 设置年份范围（如果有动画则在 handleTimeline 中处理）
        if (chapter.yearRange && !chapter.yearRangeAnimation) {
            this.setYearRange(chapter.yearRange[0], chapter.yearRange[1]);
        }
        
        // 5. 设置自动旋转
        if (chapter.autoRotate !== undefined) {
            this.universe.toggleAutoRotate(chapter.autoRotate);
            // 同步 UI 按钮
            const rotateBtn = document.getElementById('btn-toggle-rotation');
            if (rotateBtn) {
                rotateBtn.classList.toggle('active', chapter.autoRotate);
            }
        }
        
        // 6. 处理时间轴和 yearRange 动画
        if (chapter.timeline || chapter.yearRangeAnimation) {
            this.handleTimeline(chapter.timeline, chapter.yearRangeAnimation);
        }
    }
    
    /**
     * 设置年份范围并更新 UI
     */
    setYearRange(min, max) {
        this.controls.yearRange = [min, max];
        this.controls.yearMinSlider.value = min;
        this.controls.yearMaxSlider.value = max;
        this.controls.yearMinLabel.textContent = min;
        this.controls.yearMaxLabel.textContent = max;
        this.controls.updateVisibility();
    }
    
    animateCamera(cameraConfig) {
        const camera = this.universe.camera;
        const orbitControls = this.universe.controls;
        
        if (!camera || !orbitControls) {
            console.error('Camera or controls not found');
            return;
        }
        
        const startPos = camera.position.clone();
        const endPos = new THREE.Vector3(
            cameraConfig.position.x,
            cameraConfig.position.y,
            cameraConfig.position.z
        );
        
        const lookAtTarget = new THREE.Vector3(
            cameraConfig.lookAt.x,
            cameraConfig.lookAt.y,
            cameraConfig.lookAt.z
        );
        
        const duration = TOUR_CONFIG.cameraTransitionDuration * 1000;
        const startTime = performance.now();
        
        const animate = () => {
            const elapsed = performance.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            // 使用 easeInOutCubic
            const eased = progress < 0.5
                ? 4 * progress * progress * progress
                : 1 - Math.pow(-2 * progress + 2, 3) / 2;
            
            camera.position.lerpVectors(startPos, endPos, eased);
            orbitControls.target.copy(lookAtTarget);
            orbitControls.update();
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };
        
        animate();
    }
    
    setHighlightGenres(genres) {
        const genreSet = new Set(genres);
        
        // 更新 controls 的 activeGenres
        this.controls.activeGenres = genreSet;
        
        // 更新 UI 标签
        document.querySelectorAll('.genre-tag').forEach(tag => {
            const genre = tag.dataset.genre;
            tag.classList.toggle('active', genreSet.has(genre));
        });
        
        this.controls.updateVisibility();
    }
    
    showAllGenres() {
        document.querySelectorAll('.genre-tag').forEach(tag => {
            const genre = tag.dataset.genre;
            this.controls.activeGenres.add(genre);
            tag.classList.add('active');
        });
        
        this.controls.updateVisibility();
    }
    
    handleTimeline(timeline, yearRangeAnimation) {
        // 清除之前的定时器
        if (this.yearRangeTimer) {
            clearInterval(this.yearRangeTimer);
            this.yearRangeTimer = null;
        }
        
        if (timeline && timeline.year !== undefined) {
            // 跳转到指定年份
            this.controls.updateTimelineYear(timeline.year);
        }
        
        // 计算播放速度（以 timeline 为准，如果没有则用 yearRangeAnimation）
        const playSpeed = (timeline && timeline.playSpeed) || (yearRangeAnimation && yearRangeAnimation.playSpeed) || 1;
        
        // 同时启动 timeline 和 yearRange 动画
        if ((timeline && timeline.autoPlay && timeline.startYear !== undefined) || yearRangeAnimation) {
            
            // Timeline 动画参数
            const timelineStart = timeline && timeline.autoPlay ? timeline.startYear : null;
            const timelineEnd = timeline && timeline.autoPlay ? timeline.endYear : null;
            let currentTimelineYear = timelineStart;
            
            // YearRange 动画参数
            const yrStart = yearRangeAnimation ? yearRangeAnimation.startRange : null;
            const yrEnd = yearRangeAnimation ? yearRangeAnimation.endRange : null;
            let currentYrMin = yrStart ? yrStart[0] : null;
            let currentYrMax = yrStart ? yrStart[1] : null;
            
            // 初始化
            if (timelineStart !== null) {
                this.controls.updateTimelineYear(timelineStart);
            }
            if (yrStart) {
                this.setYearRange(yrStart[0], yrStart[1]);
            }
            
            // 计算动画总时长（取较长的那个）
            let totalYears = 0;
            if (timelineStart !== null && timelineEnd !== null) {
                totalYears = Math.max(totalYears, timelineEnd - timelineStart);
            }
            if (yrStart && yrEnd) {
                const minDiff = Math.abs(yrEnd[0] - yrStart[0]);
                const maxDiff = Math.abs(yrEnd[1] - yrStart[1]);
                totalYears = Math.max(totalYears, minDiff, maxDiff);
            }
            
            if (totalYears === 0) return;
            
            // 计算每帧的变化量
            const interval = 100; // 100ms
            const yearsPerTick = playSpeed * (interval / 1000);
            let progress = 0;
            
            this.timelineTimer = setInterval(() => {
                if (this.isPaused) return;
                
                progress += yearsPerTick;
                const t = Math.min(progress / totalYears, 1); // 0 到 1 的进度
                
                // 更新 Timeline
                if (timelineStart !== null && timelineEnd !== null) {
                    currentTimelineYear = timelineStart + (timelineEnd - timelineStart) * t;
                    this.controls.updateTimelineYear(Math.floor(currentTimelineYear));
                }
                
                // 更新 YearRange
                if (yrStart && yrEnd) {
                    currentYrMin = Math.floor(yrStart[0] + (yrEnd[0] - yrStart[0]) * t);
                    currentYrMax = Math.floor(yrStart[1] + (yrEnd[1] - yrStart[1]) * t);
                    this.setYearRange(currentYrMin, currentYrMax);
                }
                
                // 动画结束
                if (t >= 1) {
                    clearInterval(this.timelineTimer);
                    this.timelineTimer = null;
                }
            }, interval);
        }
    }
    
    updateUI(chapter) {
        // 更新卡片高亮和展开状态
        document.querySelectorAll('.tour-chapter-card').forEach((card, i) => {
            const isActive = i === this.currentChapterIndex;
            card.classList.toggle('active', isActive);
            card.classList.toggle('expanded', isActive);  // 自动展开当前章节
        });
        
        // 滚动到当前章节卡片
        const currentCard = document.querySelector(`.tour-chapter-card[data-chapter-index="${this.currentChapterIndex}"]`);
        if (currentCard) {
            currentCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }
    
    clearTimers() {
        if (this.chapterTimer) {
            clearTimeout(this.chapterTimer);
            this.chapterTimer = null;
        }
        if (this.timelineTimer) {
            clearInterval(this.timelineTimer);
            this.timelineTimer = null;
        }
    }
    
    resetToDefault() {
        // 恢复所有 genre 显示
        this.showAllGenres();
        
        // 恢复年份范围
        this.controls.yearRange = [CONFIG.YEAR.MIN, CONFIG.YEAR.MAX];
        this.controls.yearMinSlider.value = CONFIG.YEAR.MIN;
        this.controls.yearMaxSlider.value = CONFIG.YEAR.MAX;
        this.controls.yearMinLabel.textContent = CONFIG.YEAR.MIN;
        this.controls.yearMaxLabel.textContent = CONFIG.YEAR.MAX;
        this.controls.updateVisibility();
    }
}
