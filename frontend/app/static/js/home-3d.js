import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// --- PERFORMANCE CONFIGURATION ---
const PERF_CONFIG = {
    MAX_RENDERER_WIDTH: 4800,
    MAX_RENDERER_HEIGHT: 1920,
    MAX_PIXEL_RATIO: 2,
    PARTICLE_COUNT_BASE: 50000,
    PARTICLE_COUNT_SCALE: 1.0,
    UPDATE_THROTTLE: 1,
    BLOOM_QUALITY_SCALE: 1.0,
    ENABLE_ADAPTIVE_QUALITY: true
};

const isUltraWide = window.innerWidth > 5000;
if (isUltraWide) {
    PERF_CONFIG.PARTICLE_COUNT_SCALE = 0.7;
    PERF_CONFIG.BLOOM_QUALITY_SCALE = 0.5;
    PERF_CONFIG.UPDATE_THROTTLE = 2;
}

// --- Configuration ---
const CONFIG = {
    colors: {
        background: 0x050505,
        primary: 0x00ff88,
        secondary: 0x4facfe,
        tertiary: 0xff0088,
        orange: 0xffaa00,
        white: 0xffffff
    },
    particleCount: Math.floor(PERF_CONFIG.PARTICLE_COUNT_BASE * PERF_CONFIG.PARTICLE_COUNT_SCALE),
    globeRadius: 5.5
};

// --- Scene Setup ---
const canvasContainer = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.colors.background);
scene.fog = new THREE.FogExp2(CONFIG.colors.background, 0.015);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.z = 35;

// --- OPTIMIZED RENDERER SETUP WITH FULL SCREEN DISPLAY ---
// Render at lower resolution for performance
const renderWidth = Math.min(window.innerWidth, PERF_CONFIG.MAX_RENDERER_WIDTH);
const renderHeight = Math.min(window.innerHeight, PERF_CONFIG.MAX_RENDERER_HEIGHT);
const pixelRatio = Math.min(window.devicePixelRatio, PERF_CONFIG.MAX_PIXEL_RATIO);

const renderer = new THREE.WebGLRenderer({
    antialias: !isUltraWide,
    alpha: true,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true
});

// Set internal rendering resolution (optimized for performance)
renderer.setSize(renderWidth, renderHeight);
renderer.setPixelRatio(pixelRatio);

// Display canvas at full screen (CSS stretches the lower-res render)
renderer.domElement.style.width = '100vw';
renderer.domElement.style.height = '100vh';
renderer.domElement.style.position = 'absolute';
renderer.domElement.style.top = '0';
renderer.domElement.style.left = '0';

canvasContainer.appendChild(renderer.domElement);

// --- OPTIMIZED POST PROCESSING ---
const renderScene = new RenderPass(scene, camera);

const bloomWidth = renderWidth * PERF_CONFIG.BLOOM_QUALITY_SCALE;
const bloomHeight = renderHeight * PERF_CONFIG.BLOOM_QUALITY_SCALE;

const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(bloomWidth, bloomHeight),
    1.5,
    0.4,
    0.85
);
bloomPass.threshold = 0.25;
bloomPass.strength = isUltraWide ? 0.3 : 0.4;
bloomPass.radius = 0.3;

const composer = new EffectComposer(renderer);
composer.setSize(renderWidth, renderHeight);
composer.setPixelRatio(pixelRatio);
composer.addPass(renderScene);
composer.addPass(bloomPass);

// --- State ---
const state = {
    mouseX: 0,
    mouseY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    rotationX: 0,
    rotationY: 0,
    targetRotationX: 0,
    targetRotationY: 0,
    isAnimating: false,
    frameCount: 0,
    lastFpsUpdate: Date.now(),
    fps: 60
};

// --- Interaction (Drag to Rotate) ---
canvasContainer.addEventListener('mousedown', (e) => {
    state.isDragging = true;
    state.isAnimating = true;
    state.dragStartX = e.clientX;
    state.dragStartY = e.clientY;
});

window.addEventListener('mouseup', () => {
    state.isDragging = false;
    setTimeout(() => { state.isAnimating = false; }, 100);
});

window.addEventListener('mousemove', (e) => {
    state.mouseX = (e.clientX - window.innerWidth / 2) * 0.001;
    state.mouseY = (e.clientY - window.innerHeight / 2) * 0.001;

    if (state.isDragging) {
        const deltaX = e.clientX - state.dragStartX;
        const deltaY = e.clientY - state.dragStartY;

        state.targetRotationY += deltaX * 0.005;
        state.targetRotationX += deltaY * 0.005;

        state.dragStartX = e.clientX;
        state.dragStartY = e.clientY;
    }
});

// --- Targets Generation ---
const count = CONFIG.particleCount;
console.log(`Initializing ${count} particles`);

const positions = {
    current: new Float32Array(count * 3),
    hero: new Float32Array(count * 3),
    genre: new Float32Array(count * 3),
    trends: new Float32Array(count * 3),
    map: new Float32Array(count * 3),
    recs: new Float32Array(count * 3),
    pattern: new Float32Array(count * 3)
};

const colors = {
    current: new Float32Array(count * 3),
    hero: new Float32Array(count * 3),
    genre: new Float32Array(count * 3),
    trends: new Float32Array(count * 3),
    map: new Float32Array(count * 3),
    recs: new Float32Array(count * 3),
    pattern: new Float32Array(count * 3)
};

const _color = new THREE.Color();
const _p = new THREE.Vector3();

function isInContinent(lat, lon) {
    if (lat > 15 && lat < 70 && lon > -170 && lon < -50) return true; // NA
    if (lat > -60 && lat < 15 && lon > -90 && lon < -30) return true; // SA
    if (lat > 35 && lat < 70 && lon > -10 && lon < 50) return true;   // EU
    if (lat > -35 && lat < 35 && lon > -20 && lon < 55) return true;  // AF
    if (lat > 5 && lat < 70 && lon > 55 && lon < 150) return true;    // AS
    if (lat > -40 && lat < -10 && lon > 110 && lon < 160) return true; // AU
    return false;
}

function initData() {
    console.log('Initializing particle data...');

    // 0. Hero: Galaxy
    for (let i = 0; i < count; i++) {
        const r = 45 * Math.cbrt(Math.random());
        const theta = Math.random() * 2 * Math.PI;
        const phi = Math.acos(2 * Math.random() - 1);
        _p.setFromSphericalCoords(r, phi, theta);

        positions.hero[i * 3] = _p.x;
        positions.hero[i * 3 + 1] = _p.y;
        positions.hero[i * 3 + 2] = _p.z;

        _color.setHex(0xe0ffe0);
        _color.multiplyScalar(0.01);

        colors.hero[i * 3] = _color.r;
        colors.hero[i * 3 + 1] = _color.g;
        colors.hero[i * 3 + 2] = _color.b;

        positions.current[i * 3] = positions.hero[i * 3];
        positions.current[i * 3 + 1] = positions.hero[i * 3 + 1];
        positions.current[i * 3 + 2] = positions.hero[i * 3 + 2];
        colors.current[i * 3] = colors.hero[i * 3];
        colors.current[i * 3 + 1] = colors.hero[i * 3 + 1];
        colors.current[i * 3 + 2] = colors.hero[i * 3 + 2];
    }

    // 1. Genre: Cone / Sprinkles
    const genreCols = [0x00ccff, 0xffaa00, 0x00ff88, 0x9900ff, 0xff0044];
    for (let i = 0; i < count; i++) {
        const cluster = i % 5;
        const h = (Math.random() - 0.5) * 30;
        const r = (h + 20) * 0.4 * Math.random();
        const angle = (cluster / 5) * Math.PI * 2 + (Math.random() * 0.5);

        positions.genre[i * 3] = r * Math.cos(angle);
        positions.genre[i * 3 + 1] = h;
        positions.genre[i * 3 + 2] = r * Math.sin(angle);

        _color.setHex(genreCols[cluster]);
        colors.genre[i * 3] = _color.r;
        colors.genre[i * 3 + 1] = _color.g;
        colors.genre[i * 3 + 2] = _color.b;
    }

    // 2. Trends: Matrix Globe (Green)
    for (let i = 0; i < count; i++) {
        const r = CONFIG.globeRadius;
        const theta = Math.random() * 2 * Math.PI;
        const phi = Math.acos(2 * Math.random() - 1);
        _p.setFromSphericalCoords(r, phi, theta);

        positions.trends[i * 3] = _p.x;
        positions.trends[i * 3 + 1] = _p.y;
        positions.trends[i * 3 + 2] = _p.z;

        _color.setHex(Math.random() > 0.9 ? 0xffffff : CONFIG.colors.primary);
        colors.trends[i * 3] = _color.r;
        colors.trends[i * 3 + 1] = _color.g;
        colors.trends[i * 3 + 2] = _color.b;
    }

    // 3. Map: 3D Choropleth Globe (LARGER)
    let mapIdx = 0;
    let attempts = 0;
    const maxAttempts = count * 3;

    while (mapIdx < count && attempts < maxAttempts) {
        attempts++;
        const lat = (Math.random() * 180) - 90;
        const lon = (Math.random() * 360) - 180;

        if (isInContinent(lat, lon)) {
            const phi = (90 - lat) * (Math.PI / 180);
            const theta = (lon + 180) * (Math.PI / 180);
            const r = 9.0; // LARGER than trends globe

            _p.setFromSphericalCoords(r, phi, theta);

            positions.map[mapIdx * 3] = _p.x;
            positions.map[mapIdx * 3 + 1] = _p.y;
            positions.map[mapIdx * 3 + 2] = _p.z;

            const regionHash = Math.floor(lat / 15) * 100 + Math.floor(lon / 15);
            const mapPalette = [0x00ff88, 0x00ccff, 0xffaa00, 0xff0088, 0x9900ff, 0xffffff];
            const colorIdx = Math.abs(regionHash % mapPalette.length);

            _color.setHex(mapPalette[colorIdx]);
            _color.multiplyScalar(0.35);

            colors.map[mapIdx * 3] = _color.r;
            colors.map[mapIdx * 3 + 1] = _color.g;
            colors.map[mapIdx * 3 + 2] = _color.b;

            mapIdx++;
        }
    }

    while (mapIdx < count) {
        positions.map[mapIdx * 3] = 0;
        positions.map[mapIdx * 3 + 1] = 0;
        positions.map[mapIdx * 3 + 2] = 0;
        colors.map[mapIdx * 3] = 0;
        colors.map[mapIdx * 3 + 1] = 0;
        colors.map[mapIdx * 3 + 2] = 0;
        mapIdx++;
    }

    // 4. Recs: Interaction Cloud
    for (let i = 0; i < count; i++) {
        const side = i % 2;
        const cx = side === 0 ? -12 : 12;

        const r = 10 * Math.cbrt(Math.random());
        const theta = Math.random() * 2 * Math.PI;
        const phi = Math.acos(2 * Math.random() - 1);
        _p.setFromSphericalCoords(r, phi, theta);

        positions.recs[i * 3] = cx + _p.x;
        positions.recs[i * 3 + 1] = _p.y;
        positions.recs[i * 3 + 2] = _p.z;

        _color.setHex(side === 0 ? CONFIG.colors.orange : CONFIG.colors.secondary);
        colors.recs[i * 3] = _color.r;
        colors.recs[i * 3 + 1] = _color.g;
        colors.recs[i * 3 + 2] = _color.b;
    }

    // 5. Pattern: Audio Wave
    for (let i = 0; i < count; i++) {
        const t = i / count;
        const x = t * 60 - 30;
        const freq = x * 0.5;
        const y = Math.sin(freq) * Math.cos(freq * 0.5) * 8 * Math.random();
        const z = (Math.random() - 0.5) * 4;

        positions.pattern[i * 3] = x;
        positions.pattern[i * 3 + 1] = y;
        positions.pattern[i * 3 + 2] = z;

        const intensity = Math.abs(y) / 8;
        _color.setHSL(0.5 + intensity * 0.5, 1.0, 0.5);
        colors.pattern[i * 3] = _color.r;
        colors.pattern[i * 3 + 1] = _color.g;
        colors.pattern[i * 3 + 2] = _color.b;
    }

    console.log('Particle data initialized');
}

initData();

// Load Real Data
fetch('/static/data/songs50k.json')
    .then(r => r.json())
    .then(data => {
        if (!data || data.length === 0) return;

        console.log("Loaded songs data:", data.length);

        const limit = Math.min(data.length, count);

        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        let minZ = Infinity, maxZ = -Infinity;

        for (let i = 0; i < limit; i++) {
            const item = data[i];
            const x = Number(item.x) || 0;
            const y = Number(item.y) || 0;
            const z = Number(item.z) || 0;

            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }

        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const cz = (minZ + maxZ) / 2;

        const maxDim = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
        const targetSize = 40;
        const scale = targetSize / maxDim;

        for (let i = 0; i < limit; i++) {
            const item = data[i];
            positions.genre[i * 3] = ((Number(item.x) || 0) - cx) * scale;
            positions.genre[i * 3 + 1] = ((Number(item.y) || 0) - cy) * scale;
            positions.genre[i * 3 + 2] = ((Number(item.z) || 0) - cz) * scale;
        }
    })
    .catch(e => console.warn("Could not load songs50k, keeping procedural", e));

// --- Generate Circle Texture ---
const circleCanvas = document.createElement('canvas');
circleCanvas.width = 32;
circleCanvas.height = 32;
const ctx = circleCanvas.getContext('2d', { willReadFrequently: false });
ctx.imageSmoothingEnabled = false;

const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.8)');
grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
ctx.fillStyle = grad;
ctx.beginPath();
ctx.arc(16, 16, 16, 0, Math.PI * 2);
ctx.fill();

const circleTexture = new THREE.CanvasTexture(circleCanvas);

// --- Geometry ---
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.BufferAttribute(positions.current, 3));
geometry.setAttribute('color', new THREE.BufferAttribute(colors.current, 3));

const material = new THREE.PointsMaterial({
    size: isUltraWide ? 0.2 : 0.25,
    map: circleTexture,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.8,
    alphaTest: 0.05
});

const particles = new THREE.Points(geometry, material);
scene.add(particles);

// --- ENHANCED ANIMATION STATE WITH SECTION MAPPING ---
const formations = [
    {
        name: 'hero',
        pos: positions.hero,
        col: colors.hero,
        camZ: 35,
        scale: 1.0,
        showNet: false
    },
    {
        name: 'genre',
        pos: positions.genre,
        col: colors.genre,
        camZ: 40,
        scale: 1.0,
        showNet: false
    },
    {
        name: 'trends',
        pos: positions.trends,
        col: colors.trends,
        camZ: 35,
        scale: 1.2,
        showNet: true
    },
    {
        name: 'map',
        pos: positions.map,
        col: colors.map,
        camZ: 30,
        scale: 1.0,
        showNet: false
    },
    {
        name: 'recs',
        pos: positions.recs,
        col: colors.recs,
        camZ: 45,
        scale: 1.0,
        showNet: false
    },
    {
        name: 'pattern',
        pos: positions.pattern,
        col: colors.pattern,
        camZ: 80,
        scale: 1.0,
        showNet: false
    }
];

let currentFormationIndex = 0;
let nextFormationIndex = 0;
let transitionProgress = 0;

// Enhanced scroll update - syncs formations to section center positions
export function updateScroll(scroll, maxScroll) {
    // Get section elements
    const sections = [
        document.getElementById('hero'),
        document.getElementById('genre-classification'),
        document.getElementById('trends'),
        document.getElementById('choropleth'),
        document.getElementById('recommendations'),
        document.getElementById('pattern-recognition')
    ];

    // Calculate scroll position relative to viewport center
    const scrollPos = scroll;
    const viewportCenter = window.innerHeight / 2;

    // Find which sections we're between
    let targetFormation = 0;
    let progress = 0;

    for (let i = 0; i < sections.length; i++) {
        if (!sections[i]) continue;

        const rect = sections[i].getBoundingClientRect();
        const sectionTop = rect.top + scrollPos;
        const sectionCenter = sectionTop + rect.height / 2;
        const distanceToCenter = scrollPos + viewportCenter - sectionCenter;

        // If we're past this section's center
        if (distanceToCenter > 0) {
            targetFormation = i;

            // Calculate progress to next section
            if (i < sections.length - 1 && sections[i + 1]) {
                const nextRect = sections[i + 1].getBoundingClientRect();
                const nextSectionTop = nextRect.top + scrollPos;
                const nextSectionCenter = nextSectionTop + nextRect.height / 2;
                const totalDistance = nextSectionCenter - sectionCenter;

                if (totalDistance > 0) {
                    progress = Math.min(1, distanceToCenter / totalDistance);
                }
            }
        }
    }

    currentFormationIndex = Math.min(targetFormation, formations.length - 1);
    nextFormationIndex = Math.min(currentFormationIndex + 1, formations.length - 1);
    transitionProgress = Math.max(0, Math.min(1, progress));
}

// Alternative: Section-based scroll
export function updateScrollBySection(sectionId) {
    const sectionMap = {
        'hero': 0,
        'genre-classification': 1,
        'trends': 2,
        'choropleth': 3,
        'recommendations': 4,
        'pattern-recognition': 5
    };

    const targetIndex = sectionMap[sectionId];
    if (targetIndex !== undefined) {
        currentFormationIndex = targetIndex;
        nextFormationIndex = targetIndex;
        transitionProgress = 0;
        console.log(`Jumped to section: ${sectionId} (formation ${targetIndex})`);
    }
}

const clock = new THREE.Clock();
let animationFrameId = null;

function animate() {
    animationFrameId = requestAnimationFrame(animate);

    const time = clock.getElapsedTime();
    const t = transitionProgress;

    // FPS Monitoring
    state.frameCount++;
    const now = Date.now();
    if (now - state.lastFpsUpdate > 1000) {
        state.fps = Math.round(state.frameCount * 1000 / (now - state.lastFpsUpdate));
        state.frameCount = 0;
        state.lastFpsUpdate = now;
    }

    // Smooth Drag Rotation
    state.rotationX += (state.targetRotationX - state.rotationX) * 0.05;
    state.rotationY += (state.targetRotationY - state.rotationY) * 0.05;

    // Apply Rotation
    particles.rotation.y = state.rotationY + time * 0.02;
    particles.rotation.x = state.rotationX;

    // Get current formation config
    const currentSetup = formations[currentFormationIndex];
    const nextSetup = formations[nextFormationIndex];

    // Breathing effect for Hero
    if (currentFormationIndex === 0) {
        const breath = 1 + Math.sin(time * 0.5) * 0.05;
        particles.scale.set(breath, breath, breath);
    } else {
        const targetScale = currentSetup.scale * (1 - t) + nextSetup.scale * t;
        particles.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.05);
    }

    // THROTTLED PARTICLE UPDATE
    if (state.frameCount % PERF_CONFIG.UPDATE_THROTTLE === 0) {
        const easeT = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
        const LERP_SPEED = state.isAnimating ? 0.08 : 0.05;

        const posArr = geometry.attributes.position.array;
        const colArr = geometry.attributes.color.array;

        const sPos = currentSetup.pos;
        const ePos = nextSetup.pos;
        const sCol = currentSetup.col;
        const eCol = nextSetup.col;

        for (let i = 0; i < count; i++) {
            const i3 = i * 3;

            const targetPosX = sPos[i3] * (1 - easeT) + ePos[i3] * easeT;
            const targetPosY = sPos[i3 + 1] * (1 - easeT) + ePos[i3 + 1] * easeT;
            const targetPosZ = sPos[i3 + 2] * (1 - easeT) + ePos[i3 + 2] * easeT;

            posArr[i3] += (targetPosX - posArr[i3]) * LERP_SPEED;
            posArr[i3 + 1] += (targetPosY - posArr[i3 + 1]) * LERP_SPEED;
            posArr[i3 + 2] += (targetPosZ - posArr[i3 + 2]) * LERP_SPEED;

            const targetColR = sCol[i3] * (1 - easeT) + eCol[i3] * easeT;
            const targetColG = sCol[i3 + 1] * (1 - easeT) + eCol[i3 + 1] * easeT;
            const targetColB = sCol[i3 + 2] * (1 - easeT) + eCol[i3 + 2] * easeT;

            colArr[i3] += (targetColR - colArr[i3]) * LERP_SPEED;
            colArr[i3 + 1] += (targetColG - colArr[i3 + 1]) * LERP_SPEED;
            colArr[i3 + 2] += (targetColB - colArr[i3 + 2]) * LERP_SPEED;
        }

        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
    }

    // Camera interpolation
    const easeT = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    const targetZ = currentSetup.camZ * (1 - easeT) + nextSetup.camZ * easeT;
    camera.position.z += (targetZ - camera.position.z) * 0.03;

    composer.render();
}

// --- Robust Dragging ---
document.addEventListener('mousedown', (e) => {
    const target = e.target;
    if (target.closest('.section-content') || target.tagName === 'A' || target.tagName === 'BUTTON') return;

    state.isDragging = true;
    state.isAnimating = true;
    state.dragStartX = e.clientX;
    state.dragStartY = e.clientY;
});

window.addEventListener('mouseup', () => {
    state.isDragging = false;
    setTimeout(() => { state.isAnimating = false; }, 100);
});

window.addEventListener('mousemove', (e) => {
    state.mouseX = (e.clientX - window.innerWidth / 2) * 0.001;
    state.mouseY = (e.clientY - window.innerHeight / 2) * 0.001;

    if (state.isDragging) {
        const deltaX = e.clientX - state.dragStartX;
        const deltaY = e.clientY - state.dragStartY;

        state.targetRotationY += deltaX * 0.004;
        state.targetRotationX += deltaY * 0.004;

        state.dragStartX = e.clientX;
        state.dragStartY = e.clientY;
    }
});

canvasContainer.classList.add('loaded');
animate();

// --- OPTIMIZED RESIZE HANDLER ---
let resizeTimeout;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
        const newRenderWidth = Math.min(window.innerWidth, PERF_CONFIG.MAX_RENDERER_WIDTH);
        const newRenderHeight = Math.min(window.innerHeight, PERF_CONFIG.MAX_RENDERER_HEIGHT);

        // Update camera aspect ratio to match ACTUAL screen
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();

        // Update renderer to render at optimized resolution
        renderer.setSize(newRenderWidth, newRenderHeight);

        // Keep canvas displayed at full screen
        renderer.domElement.style.width = '100vw';
        renderer.domElement.style.height = '100vh';

        const newBloomWidth = newRenderWidth * PERF_CONFIG.BLOOM_QUALITY_SCALE;
        const newBloomHeight = newRenderHeight * PERF_CONFIG.BLOOM_QUALITY_SCALE;
        composer.setSize(newRenderWidth, newRenderHeight);

        bloomPass.resolution.set(newBloomWidth, newBloomHeight);
    }, 200);
});

// Cleanup
window.addEventListener('beforeunload', () => {
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
    }
    geometry.dispose();
    material.dispose();
    circleTexture.dispose();
    renderer.dispose();
    composer.dispose();
});