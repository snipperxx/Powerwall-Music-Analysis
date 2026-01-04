/**
 * Music Universe - Three.js Core
 * 场景初始化、粒子系统、后处理效果
 */

class MusicUniverse {
    constructor() {
        this.canvas = document.getElementById('universe-canvas');
        
        // Three.js 核心
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.composer = null;
        this.bloomPass = null;
        
        // 粒子系统
        this.particles = null;
        this.particleGeometry = null;
        this.particleMaterial = null;
        
        // 数据
        this.songs = [];
        this.genreColors = {};
        this.songIndexMap = new Map(); // title -> index 映射
        
        // 状态
        this.autoRotate = false;
        this.bloomEnabled = false;
        this.dispersion = 5.0;      // 默认离散度
        this.particleSize = 1.0;
        this.highlightedIndex = -1;
        this.activeGenres = new Set();
        this.yearRange = [1900, 2024];
        
        // 原始坐标（用于离散度调整）
        this.originalPositions = null;
        
        // 质心轨迹相关
        this.centroidsData = null;
        this.trajectoryGroup = null;      // 轨迹管道组
        this.centroidPointsGroup = null;  // 当前年份质心点组
        this.trajectoriesVisible = true;
        this.currentTimelineYear = CONFIG.CENTROID.YEAR_START;
        
        // 归一化参数（需要和粒子一致）
        this.normalizeParams = null;
        
        // 性能
        this.clock = new THREE.Clock();
        this.frameCount = 0;
        this.lastFpsUpdate = 0;
        this.fps = 60;
        
        // 初始位置
        this.initialCameraPosition = new THREE.Vector3(
            CONFIG.CAMERA.INITIAL_POSITION.x,
            CONFIG.CAMERA.INITIAL_POSITION.y,
            CONFIG.CAMERA.INITIAL_POSITION.z
        );
        this.initialTarget = new THREE.Vector3(0, 0, 0);
    }
    
    async init() {
        this.setupScene();
        this.setupCamera();
        this.setupRenderer();
        this.setupControls();
        this.setupPostProcessing();
        this.createStarfield();
        
        window.addEventListener('resize', () => this.onResize());
        
        this.animate();
    }
    
    setupScene() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000000);
        
        // 添加淡淡的环境雾，增加深度感
        this.scene.fog = new THREE.FogExp2(0x000011, 0.001);
    }
    
    setupCamera() {
        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(
            CONFIG.CAMERA.FOV,
            aspect,
            CONFIG.CAMERA.NEAR,
            CONFIG.CAMERA.FAR
        );
        this.camera.position.copy(this.initialCameraPosition);
        this.camera.lookAt(this.initialTarget);
    }
    
    setupRenderer() {
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: false
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.outputEncoding = THREE.sRGBEncoding;
    }
    
    setupControls() {
        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = CONFIG.CAMERA.MIN_DISTANCE;
        this.controls.maxDistance = CONFIG.CAMERA.MAX_DISTANCE;
        this.controls.enablePan = true;
        this.controls.autoRotate = false; // 我们自己控制旋转
        
        // 用户交互时暂停自动旋转
        this.controls.addEventListener('start', () => {
            this.userInteracting = true;
        });
        this.controls.addEventListener('end', () => {
            this.userInteracting = false;
            this.lastInteractionTime = Date.now();
        });
    }
    
    setupPostProcessing() {
        this.composer = new THREE.EffectComposer(this.renderer);
        
        const renderPass = new THREE.RenderPass(this.scene, this.camera);
        this.composer.addPass(renderPass);
        
        this.bloomPass = new THREE.UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            CONFIG.BLOOM.STRENGTH,
            CONFIG.BLOOM.RADIUS,
            CONFIG.BLOOM.THRESHOLD
        );
        this.composer.addPass(this.bloomPass);
    }
    
    createStarfield() {
        // 背景星空
        const starCount = 5000;
        const starGeometry = new THREE.BufferGeometry();
        const starPositions = new Float32Array(starCount * 3);
        const starColors = new Float32Array(starCount * 3);
        
        for (let i = 0; i < starCount; i++) {
            const i3 = i * 3;
            const radius = 500 + Math.random() * 1500;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            
            starPositions[i3] = radius * Math.sin(phi) * Math.cos(theta);
            starPositions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
            starPositions[i3 + 2] = radius * Math.cos(phi);
            
            // 随机星星颜色（偏蓝白）
            const brightness = 0.3 + Math.random() * 0.7;
            starColors[i3] = brightness * (0.8 + Math.random() * 0.2);
            starColors[i3 + 1] = brightness * (0.8 + Math.random() * 0.2);
            starColors[i3 + 2] = brightness;
        }
        
        starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
        starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
        
        const starMaterial = new THREE.PointsMaterial({
            size: 1.5,
            vertexColors: true,
            transparent: true,
            opacity: 0.8,
            sizeAttenuation: true
        });
        
        const starfield = new THREE.Points(starGeometry, starMaterial);
        this.scene.add(starfield);
        this.starfield = starfield;
    }
    
    /**
     * 加载歌曲数据并创建粒子
     */
    async loadSongs(songs, genreColors) {
        this.songs = songs;
        this.genreColors = genreColors;
        
        // 激活所有 genre
        const genres = new Set(songs.map(s => s.predicted_genre));
        this.activeGenres = genres;
        
        // 建立标题索引
        songs.forEach((song, index) => {
            const key = song.title.toLowerCase();
            if (!this.songIndexMap.has(key)) {
                this.songIndexMap.set(key, []);
            }
            this.songIndexMap.get(key).push(index);
        });
        
        // 创建粒子
        this.createParticles();
        
        return { genres: Array.from(genres), count: songs.length };
    }
    
    createParticles() {
        const count = this.songs.length;
        
        this.particleGeometry = new THREE.BufferGeometry();
        
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const sizes = new Float32Array(count);
        const alphas = new Float32Array(count);
        
        // 计算坐标范围用于归一化
        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        let minZ = Infinity, maxZ = -Infinity;
        
        for (const song of this.songs) {
            minX = Math.min(minX, song.x);
            maxX = Math.max(maxX, song.x);
            minY = Math.min(minY, song.y);
            maxY = Math.max(maxY, song.y);
            minZ = Math.min(minZ, song.z);
            maxZ = Math.max(maxZ, song.z);
        }
        
        const rangeX = maxX - minX || 1;
        const rangeY = maxY - minY || 1;
        const rangeZ = maxZ - minZ || 1;
        const scale = 100; // 缩放到合适的可视范围
        
        // 保存归一化参数（供轨迹使用）
        this.normalizeParams = { minX, minY, minZ, rangeX, rangeY, rangeZ, scale };
        
        for (let i = 0; i < count; i++) {
            const song = this.songs[i];
            const i3 = i * 3;
            
            // 归一化并居中坐标
            positions[i3] = ((song.x - minX) / rangeX - 0.5) * scale;
            positions[i3 + 1] = ((song.y - minY) / rangeY - 0.5) * scale;
            positions[i3 + 2] = ((song.z - minZ) / rangeZ - 0.5) * scale;
            
            // 颜色
            const color = hexToRgb(getGenreColor(song.predicted_genre));
            colors[i3] = color.r;
            colors[i3 + 1] = color.g;
            colors[i3 + 2] = color.b;
            
            // 大小（略微随机）
            sizes[i] = CONFIG.PARTICLES.BASE_SIZE * (0.8 + Math.random() * 0.4);
            
            // 透明度
            alphas[i] = CONFIG.PARTICLES.OPACITY;
        }
        
        // 保存原始位置
        this.originalPositions = positions.slice();
        
        this.particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        this.particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        this.particleGeometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
        this.particleGeometry.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
        
        // 自定义着色器材质
        this.particleMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
                uSizeMultiplier: { value: this.particleSize },
                uHighlightIndex: { value: -1 },
                uAudioIntensity: { value: 0 }
            },
            vertexShader: `
                attribute float size;
                attribute float alpha;
                varying vec3 vColor;
                varying float vAlpha;
                varying float vIsHighlighted;
                uniform float uTime;
                uniform float uPixelRatio;
                uniform float uSizeMultiplier;
                uniform float uHighlightIndex;
                uniform float uAudioIntensity;
                
                void main() {
                    vColor = color;
                    vAlpha = alpha;
                    
                    float index = float(gl_VertexID);
                    vIsHighlighted = abs(index - uHighlightIndex) < 0.5 ? 1.0 : 0.0;
                    
                    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                    gl_Position = projectionMatrix * mvPosition;
                    
                    // 基础大小
                    float baseSize = size * uSizeMultiplier * uPixelRatio;
                    
                    // 高亮时大幅放大并强烈脉动
                    if (vIsHighlighted > 0.5) {
                        float pulse = 1.0 + sin(uTime * 4.0) * 0.4;  // 更快更强的脉动
                        baseSize *= ${CONFIG.PARTICLES.HIGHLIGHT_SCALE.toFixed(1)} * pulse;
                        
                        // 音频响应
                        baseSize *= 1.0 + uAudioIntensity * 0.8;
                    }
                    
                    // 距离衰减
                    gl_PointSize = baseSize * (300.0 / -mvPosition.z);
                    gl_PointSize = clamp(gl_PointSize, 1.0, 80.0);  // 增大最大尺寸限制
                }
            `,
            fragmentShader: `
                varying vec3 vColor;
                varying float vAlpha;
                varying float vIsHighlighted;
                
                void main() {
                    // 圆形粒子
                    vec2 center = gl_PointCoord - vec2(0.5);
                    float dist = length(center);
                    
                    if (dist > 0.5) discard;
                    
                    // 径向渐变（发光效果）
                    float glow = 1.0 - smoothstep(0.0, 0.5, dist);
                    glow = pow(glow, 1.5);
                    
                    vec3 color = vColor;
                    float alpha = vAlpha * glow;
                    
                    // 高亮时：更亮、添加白色光晕
                    if (vIsHighlighted > 0.5) {
                        // 核心更亮
                        float coreBrightness = 1.0 - smoothstep(0.0, 0.2, dist);
                        color = mix(color, vec3(1.0), 0.6 + coreBrightness * 0.4);
                        
                        // 外层光晕
                        float halo = 1.0 - smoothstep(0.2, 0.5, dist);
                        alpha = max(alpha * 2.0, halo * 0.8);
                        alpha = min(alpha, 1.0);
                    }
                    
                    gl_FragColor = vec4(color, alpha);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexColors: true
        });
        
        this.particles = new THREE.Points(this.particleGeometry, this.particleMaterial);
        this.scene.add(this.particles);
        
        // 应用初始离散度
        if (this.dispersion !== 1.0) {
            this.setDispersion(this.dispersion);
        }
    }
    
    /**
     * 更新离散程度
     */
    setDispersion(value) {
        if (!this.originalPositions || !this.particleGeometry) return;
        
        this.dispersion = value;
        const positions = this.particleGeometry.attributes.position.array;
        
        for (let i = 0; i < positions.length; i++) {
            positions[i] = this.originalPositions[i] * value;
        }
        
        this.particleGeometry.attributes.position.needsUpdate = true;
        
        // 同时更新轨迹
        this.updateTrajectoriesDispersion();
    }
    
    /**
     * 更新粒子大小
     */
    setParticleSize(value) {
        this.particleSize = value;
        if (this.particleMaterial) {
            this.particleMaterial.uniforms.uSizeMultiplier.value = value;
        }
    }
    
    /**
     * 设置高亮的歌曲
     */
    highlightSong(index) {
        this.highlightedIndex = index;
        if (this.particleMaterial) {
            this.particleMaterial.uniforms.uHighlightIndex.value = index;
        }
    }
    
    /**
     * 飞向某首歌
     */
    flyToSong(index) {
        if (index < 0 || index >= this.songs.length) return;
        
        const positions = this.particleGeometry.attributes.position.array;
        const x = positions[index * 3];
        const y = positions[index * 3 + 1];
        const z = positions[index * 3 + 2];
        
        const targetPosition = new THREE.Vector3(x, y, z);
        const cameraOffset = new THREE.Vector3(15, 10, 20);
        const newCameraPosition = targetPosition.clone().add(cameraOffset);
        
        // 使用 GSAP 平滑动画
        gsap.to(this.camera.position, {
            x: newCameraPosition.x,
            y: newCameraPosition.y,
            z: newCameraPosition.z,
            duration: CONFIG.ANIMATION.CAMERA_TRANSITION_DURATION,
            ease: 'power2.inOut'
        });
        
        gsap.to(this.controls.target, {
            x: targetPosition.x,
            y: targetPosition.y,
            z: targetPosition.z,
            duration: CONFIG.ANIMATION.CAMERA_TRANSITION_DURATION,
            ease: 'power2.inOut'
        });
        
        this.highlightSong(index);
    }
    
    /**
     * 重置相机位置
     */
    resetCamera() {
        gsap.to(this.camera.position, {
            x: this.initialCameraPosition.x,
            y: this.initialCameraPosition.y,
            z: this.initialCameraPosition.z,
            duration: CONFIG.ANIMATION.CAMERA_TRANSITION_DURATION,
            ease: 'power2.inOut'
        });
        
        gsap.to(this.controls.target, {
            x: 0,
            y: 0,
            z: 0,
            duration: CONFIG.ANIMATION.CAMERA_TRANSITION_DURATION,
            ease: 'power2.inOut'
        });
        
        this.highlightSong(-1);
    }
    
    /**
     * 过滤显示（genre + 年份）
     */
    updateVisibility(activeGenres, yearRange, showUnknownYear = true) {
        if (!this.particleGeometry) return;
        
        this.activeGenres = activeGenres;
        this.yearRange = yearRange;
        this.showUnknownYear = showUnknownYear;
        
        const alphas = this.particleGeometry.attributes.alpha.array;
        let visibleCount = 0;
        
        for (let i = 0; i < this.songs.length; i++) {
            const song = this.songs[i];
            const genreActive = activeGenres.has(song.predicted_genre);
            
            // 年份有效性检查
            let yearValid;
            if (song.year === 0 || !song.year) {
                // 未知年份：根据 showUnknownYear 决定
                yearValid = showUnknownYear;
            } else {
                // 已知年份：检查范围
                yearValid = song.year >= yearRange[0] && song.year <= yearRange[1];
            }
            
            if (genreActive && yearValid) {
                alphas[i] = CONFIG.PARTICLES.OPACITY;
                visibleCount++;
            } else {
                alphas[i] = CONFIG.PARTICLES.FADE_OPACITY;
            }
        }
        
        this.particleGeometry.attributes.alpha.needsUpdate = true;
        
        return visibleCount;
    }
    
    /**
     * 切换 Bloom 效果
     */
    toggleBloom(enabled) {
        this.bloomEnabled = enabled;
        this.bloomPass.enabled = enabled;
    }
    
    /**
     * 设置 Bloom 强度
     */
    setBloomStrength(value) {
        if (this.bloomPass) {
            this.bloomPass.strength = value;
        }
    }
    
    /**
     * 设置粒子亮度（通过调整透明度）
     */
    setBrightness(value) {
        if (!this.particleGeometry) return;
        
        this.brightness = value;
        const alphas = this.particleGeometry.attributes.alpha.array;
        const showUnknown = this.showUnknownYear !== false;  // 默认为 true
        
        for (let i = 0; i < this.songs.length; i++) {
            const song = this.songs[i];
            const genreActive = this.activeGenres.has(song.predicted_genre);
            
            let yearValid;
            if (song.year === 0 || !song.year) {
                yearValid = showUnknown;
            } else {
                yearValid = song.year >= this.yearRange[0] && song.year <= this.yearRange[1];
            }
            
            if (genreActive && yearValid) {
                alphas[i] = Math.min(value, 1.0);
            } else {
                alphas[i] = CONFIG.PARTICLES.FADE_OPACITY * value;
            }
        }
        
        this.particleGeometry.attributes.alpha.needsUpdate = true;
    }
    
    /**
     * 切换自动旋转
     */
    toggleAutoRotate(enabled) {
        this.autoRotate = enabled;
    }
    
    onResize() {
        const width = window.innerWidth;
        const height = window.innerHeight;
        
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        
        this.renderer.setSize(width, height);
        this.composer.setSize(width, height);
        
        if (this.particleMaterial) {
            this.particleMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
        }
    }
    
    animate() {
        requestAnimationFrame(() => this.animate());
         console.log('Camera:',
        'pos:', this.camera.position.x.toFixed(1), this.camera.position.y.toFixed(1), this.camera.position.z.toFixed(1),
        'lookAt:', this.controls.target.x.toFixed(1), this.controls.target.y.toFixed(1), this.controls.target.z.toFixed(1)
    );
        const delta = this.clock.getDelta();
        const elapsed = this.clock.getElapsedTime();
        
        // 更新控制器
        this.controls.update();
        
        // 自动旋转
        if (this.autoRotate && !this.userInteracting) {
            if (this.particles) {
                this.particles.rotation.y += CONFIG.ANIMATION.AUTO_ROTATE_SPEED;
            }
            if (this.starfield) {
                this.starfield.rotation.y += CONFIG.ANIMATION.AUTO_ROTATE_SPEED * 0.2;
            }
        }
        
        // 同步轨迹和质心点的旋转（跟随粒子）
        if (this.particles) {
            if (this.trajectoryGroup) {
                this.trajectoryGroup.rotation.copy(this.particles.rotation);
            }
            if (this.centroidPointsGroup) {
                this.centroidPointsGroup.rotation.copy(this.particles.rotation);
            }
        }
        
        // 更新着色器 uniforms
        if (this.particleMaterial) {
            this.particleMaterial.uniforms.uTime.value = elapsed;
            
            // 音频强度
            if (typeof audioManager !== 'undefined') {
                this.particleMaterial.uniforms.uAudioIntensity.value = audioManager.getIntensity();
            }
        }
        
        // 更新轨迹着色器
        if (this.trajectoryGroup) {
            this.trajectoryGroup.children.forEach(tube => {
                if (tube.material.uniforms) {
                    tube.material.uniforms.uTime.value = elapsed;
                }
            });
        }
        
        // 更新质心点着色器
        if (this.centroidPointsGroup) {
            this.centroidPointsGroup.children.forEach(point => {
                if (point.material.uniforms) {
                    point.material.uniforms.uTime.value = elapsed;
                }
            });
        }
        
        // 渲染
        if (this.bloomEnabled) {
            this.composer.render();
        } else {
            this.renderer.render(this.scene, this.camera);
        }
        
        // FPS 计算
        this.frameCount++;
        if (elapsed - this.lastFpsUpdate >= 1) {
            this.fps = this.frameCount;
            this.frameCount = 0;
            this.lastFpsUpdate = elapsed;
            this.updateFpsDisplay();
        }
    }
    
    updateFpsDisplay() {
        const fpsElement = document.getElementById('stat-fps');
        if (fpsElement) {
            fpsElement.textContent = this.fps;
        }
    }
    
    /**
     * Raycasting 点击检测
     */
    getClickedSongIndex(event) {
        if (!this.particles) return -1;
        
        const mouse = new THREE.Vector2();
        mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        
        const raycaster = new THREE.Raycaster();
        raycaster.params.Points.threshold = 2;
        raycaster.setFromCamera(mouse, this.camera);
        
        const intersects = raycaster.intersectObject(this.particles);
        
        if (intersects.length > 0) {
            return intersects[0].index;
        }
        
        return -1;
    }
    
    // ==================== 质心轨迹相关方法 ====================
    
    /**
     * 归一化坐标（与粒子一致）
     */
    normalizePosition(x, y, z) {
        if (!this.normalizeParams) return { x: 0, y: 0, z: 0 };
        
        const { minX, minY, minZ, rangeX, rangeY, rangeZ, scale } = this.normalizeParams;
        
        return {
            x: ((x - minX) / rangeX - 0.5) * scale * this.dispersion,
            y: ((y - minY) / rangeY - 0.5) * scale * this.dispersion,
            z: ((z - minZ) / rangeZ - 0.5) * scale * this.dispersion
        };
    }
    
    /**
     * 加载质心数据并创建轨迹
     */
    loadCentroids(centroidsData) {
        console.log('📍 Loading centroids data:', centroidsData);
        this.centroidsData = centroidsData;
        
        // 创建轨迹组
        this.trajectoryGroup = new THREE.Group();
        this.trajectoryGroup.name = 'trajectories';
        this.scene.add(this.trajectoryGroup);
        
        // 创建当前年份质心点组
        this.centroidPointsGroup = new THREE.Group();
        this.centroidPointsGroup.name = 'centroidPoints';
        this.scene.add(this.centroidPointsGroup);
        
        // 为每个 genre 创建轨迹
        let trajectoryCount = 0;
        for (const [genre, points] of Object.entries(centroidsData.genres)) {
            if (points.length < 2) {
                console.log(`⚠️ Skipping ${genre}: only ${points.length} points`);
                continue;
            }
            
            console.log(`🎵 Creating trajectory for ${genre}: ${points.length} points`);
            this.createGenreTrajectory(genre, points);
            this.createGenreCentroidPoint(genre);
            trajectoryCount++;
        }
        
        // 更新到初始年份
        this.updateTimelineYear(CONFIG.CENTROID.YEAR_START);
        
        console.log(`✅ Created ${trajectoryCount} genre trajectories`);
        console.log('📦 Trajectory group children:', this.trajectoryGroup.children.length);
        console.log('📦 Centroid points children:', this.centroidPointsGroup.children.length);
    }
    
    /**
     * 为单个 genre 创建轨迹管道（带发光边缘）
     */
    createGenreTrajectory(genre, points) {
        const color = new THREE.Color(getGenreColor(genre));
        
        // 创建曲线路径
        const curvePoints = points.map(p => {
            const pos = this.normalizePosition(p.x, p.y, p.z);
            return new THREE.Vector3(pos.x, pos.y, pos.z);
        });
        
        console.log(`  📐 ${genre} curve points:`, curvePoints.slice(0, 3));
        
        // 检查点是否有效
        if (curvePoints.some(p => isNaN(p.x) || isNaN(p.y) || isNaN(p.z))) {
            console.error(`  ❌ ${genre} has NaN coordinates, skipping`);
            return;
        }
        
        // 使用 CatmullRom 曲线平滑
        const curve = new THREE.CatmullRomCurve3(curvePoints);
        
        // 读取配置参数
        const glowAlpha = CONFIG.CENTROID.STATIC_GLOW_ALPHA || 0.4;
        const coreAlpha = CONFIG.CENTROID.STATIC_CORE_ALPHA || 0.8;
        const trailOpacity = CONFIG.CENTROID.TRAIL_OPACITY || 0.6;
        
        // ========== 外层发光管道 ==========
        const glowGeometry = new THREE.TubeGeometry(
            curve,
            CONFIG.CENTROID.TUBE_SEGMENTS,
            CONFIG.CENTROID.TUBE_RADIUS * 3,  // 3倍粗的发光层
            8,
            false
        );
        
        const glowMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: color },
                uTime: { value: 0 },
                uAlpha: { value: glowAlpha }
            },
            vertexShader: `
                varying vec2 vUv;
                varying vec3 vNormal;
                void main() {
                    vUv = uv;
                    vNormal = normalize(normalMatrix * normal);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uColor;
                uniform float uTime;
                uniform float uAlpha;
                varying vec2 vUv;
                varying vec3 vNormal;
                
                void main() {
                    // 边缘发光效果（菲涅尔）
                    vec3 viewDir = vec3(0.0, 0.0, 1.0);
                    float fresnel = pow(1.0 - abs(dot(vNormal, viewDir)), 2.0);
                    
                    // 沿轨迹渐变
                    float progress = vUv.x;
                    float brightness = mix(0.2, 1.0, progress);
                    
                    // 脉动效果
                    brightness *= 0.8 + 0.2 * sin(uTime * 2.0 + progress * 10.0);
                    
                    vec3 glowColor = uColor * brightness * 1.5;
                    float alpha = fresnel * uAlpha * mix(0.3, 1.0, progress);
                    
                    gl_FragColor = vec4(glowColor, alpha);
                }
            `,
            transparent: true,
            depthWrite: false,
            side: THREE.BackSide,
            blending: THREE.AdditiveBlending
        });
        
        const glowTube = new THREE.Mesh(glowGeometry, glowMaterial);
        glowTube.userData.genre = genre;
        glowTube.userData.isGlow = true;
        this.trajectoryGroup.add(glowTube);
        
        // ========== 内层核心管道 ==========
        const coreGeometry = new THREE.TubeGeometry(
            curve,
            CONFIG.CENTROID.TUBE_SEGMENTS,
            CONFIG.CENTROID.TUBE_RADIUS,
            8,
            false
        );
        
        const coreMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: color },
                uTime: { value: 0 },
                uAlpha: { value: coreAlpha }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uColor;
                uniform float uTime;
                uniform float uAlpha;
                varying vec2 vUv;
                
                void main() {
                    // 沿轨迹渐变：起点暗，终点亮
                    float progress = vUv.x;
                    float brightness = mix(0.5, 1.5, progress);
                    
                    // 轻微闪烁
                    brightness *= 0.9 + 0.1 * sin(uTime * 3.0 + progress * 15.0);
                    
                    // 核心更亮，混入白色
                    vec3 coreColor = mix(uColor, vec3(1.0), 0.3) * brightness;
                    float alpha = uAlpha * mix(0.7, 1.0, progress);
                    
                    gl_FragColor = vec4(coreColor, alpha);
                }
            `,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        
        const coreTube = new THREE.Mesh(coreGeometry, coreMaterial);
        coreTube.userData.genre = genre;
        coreTube.userData.points = points;
        this.trajectoryGroup.add(coreTube);
        
        console.log(`  ✅ ${genre} tube with glow added`);
    }
    
    /**
     * 为单个 genre 创建当前年份的质心点
     */
    createGenreCentroidPoint(genre) {
        const color = new THREE.Color(getGenreColor(genre));
        
        // 创建发光球体
        const geometry = new THREE.SphereGeometry(CONFIG.CENTROID.POINT_SIZE, 16, 16);
        const material = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: color },
                uTime: { value: 0 },
                uScale: { value: 1.0 }
            },
            vertexShader: `
                uniform float uScale;
                varying vec3 vNormal;
                void main() {
                    vNormal = normal;
                    vec3 pos = position * uScale;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uColor;
                uniform float uTime;
                varying vec3 vNormal;
                
                void main() {
                    // 发光效果
                    float intensity = pow(0.7 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.0);
                    float pulse = 0.8 + 0.2 * sin(uTime * 3.0);
                    
                    vec3 glow = uColor * (1.0 + intensity * 0.5) * pulse;
                    
                    gl_FragColor = vec4(glow, 0.9);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });
        
        const point = new THREE.Mesh(geometry, material);
        point.userData.genre = genre;
        point.visible = false; // 初始隐藏，等 updateTimelineYear 时显示
        
        this.centroidPointsGroup.add(point);
    }
    
    /**
     * 更新时间轴年份
     */
    updateTimelineYear(year) {
        this.currentTimelineYear = year;
        
        if (!this.centroidsData || !this.centroidPointsGroup) return;
        
        // 更新每个质心点位置
        this.centroidPointsGroup.children.forEach(point => {
            const genre = point.userData.genre;
            const genreData = this.centroidsData.genres[genre];
            
            if (!genreData) {
                point.visible = false;
                return;
            }
            
            // 找到当前年份的数据（或插值）
            const position = this.interpolateCentroidPosition(genreData, year);
            
            if (position) {
                const pos = this.normalizePosition(position.x, position.y, position.z);
                point.position.set(pos.x, pos.y, pos.z);
                point.visible = this.trajectoriesVisible;
            } else {
                point.visible = false;
            }
        });
    }
    
    /**
     * 插值计算某年的质心位置
     */
    interpolateCentroidPosition(genreData, targetYear) {
        // 找到前后两个数据点
        let before = null, after = null;
        
        for (let i = 0; i < genreData.length; i++) {
            const point = genreData[i];
            if (point.year <= targetYear) {
                before = point;
            }
            if (point.year >= targetYear && !after) {
                after = point;
            }
        }
        
        if (!before && !after) return null;
        if (!before) return after;
        if (!after) return before;
        if (before.year === after.year) return before;
        
        // 线性插值
        const t = (targetYear - before.year) / (after.year - before.year);
        
        return {
            x: before.x + (after.x - before.x) * t,
            y: before.y + (after.y - before.y) * t,
            z: before.z + (after.z - before.z) * t
        };
    }
    
    /**
     * 切换轨迹显示
     */
    toggleTrajectories(visible) {
        this.trajectoriesVisible = visible;
        
        if (this.trajectoryGroup) {
            this.trajectoryGroup.visible = visible;
        }
        
        if (this.centroidPointsGroup) {
            this.centroidPointsGroup.children.forEach(point => {
                point.visible = visible;
            });
            // 如果可见，更新位置
            if (visible) {
                this.updateTimelineYear(this.currentTimelineYear);
            }
        }
    }
    
    /**
     * 更新离散程度时重建轨迹
     */
    updateTrajectoriesDispersion() {
        if (!this.centroidsData || !this.trajectoryGroup) return;
        
        // 移除旧轨迹
        while (this.trajectoryGroup.children.length > 0) {
            const child = this.trajectoryGroup.children[0];
            child.geometry.dispose();
            child.material.dispose();
            this.trajectoryGroup.remove(child);
        }
        
        // 重新创建轨迹
        for (const [genre, points] of Object.entries(this.centroidsData.genres)) {
            if (points.length < 2) continue;
            this.createGenreTrajectory(genre, points);
        }
        
        // 更新质心点位置
        this.updateTimelineYear(this.currentTimelineYear);
    }
}

// 全局实例
let universe;
