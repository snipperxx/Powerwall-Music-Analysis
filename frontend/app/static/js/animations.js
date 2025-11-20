// Interactive Visuals Logic - Fully Robust Version
class InteractiveVisuals {
    constructor() {
        this.mousePos = { x: 0, y: 0 };
        this.rafId = null;
        this.init();
    }

    init() {
        // Track mouse globally
        document.addEventListener('mousemove', (e) => {
            this.mousePos.x = e.clientX;
            this.mousePos.y = e.clientY;
        });

        // Initialize features
        this.initWaveform();
        this.initMapDots();
        this.initNetwork();
        this.initRecGrid();
        this.initPatternWaves();
    }

    /**
     * FEATURE 1: Waveform (CSS Bars)
     * Fix: Bars now scale based on container size and mouse proximity
     */
    initWaveform() {
        const waveform = document.querySelector('.waveform');
        if (!waveform) return;

        // Create bars dynamically
        waveform.innerHTML = ''; // Clear existing
        const barCount = 40;
        const bars = [];

        for (let i = 0; i < barCount; i++) {
            const bar = document.createElement('div');
            // Base styles
            bar.style.width = '4px';
            bar.style.background = 'linear-gradient(to top, #667eea, #764ba2)';
            bar.style.borderRadius = '2px';
            bar.style.transition = 'height 0.1s ease-out';
            bar.style.height = '10%';
            waveform.appendChild(bar);
            bars.push(bar);
        }

        const animateWaveform = () => {
            // Get Rect relative to viewport every frame to handle scrolling/sticky
            const rect = waveform.getBoundingClientRect();
            
            // Check if mouse is roughly near the visual
            const isNear = (
                this.mousePos.x > rect.left - 100 && 
                this.mousePos.x < rect.right + 100 &&
                this.mousePos.y > rect.top - 100 && 
                this.mousePos.y < rect.bottom + 100
            );

            bars.forEach((bar, i) => {
                let height;
                
                if (isNear) {
                    // Calculate distance from this specific bar center
                    const barRect = bar.getBoundingClientRect();
                    const barCenterX = barRect.left + barRect.width / 2;
                    const dist = Math.abs(this.mousePos.x - barCenterX);
                    
                    // Influence drops off over 300px
                    const influence = Math.max(0, 1 - dist / 300);
                    
                    // Base wave + Interaction height
                    height = 15 + (Math.sin(Date.now() * 0.005 + i * 0.2) * 5) + (influence * 60);
                } else {
                    // Idle animation
                    height = 15 + (Math.sin(Date.now() * 0.003 + i * 0.3) * 10);
                }
                
                bar.style.height = `${Math.max(5, height)}%`;
            });

            requestAnimationFrame(animateWaveform);
        };
        
        animateWaveform();
    }

    /**
     * FEATURE 3: Map Dots (DOM Elements)
     * Fix: Correct boundary checking for moving/sticky containers
     */
    initMapDots() {
        const container = document.querySelector('.map-dots');
        if (!container) return;

        const dots = [];
        const dotCount = 20;

        // Init Dots
        for (let i = 0; i < dotCount; i++) {
            const dotEl = document.createElement('div');
            dotEl.style.position = 'absolute';
            dotEl.style.background = 'rgba(0, 255, 136, 0.8)';
            dotEl.style.borderRadius = '50%';
            dotEl.style.transform = 'translate(-50%, -50%)';
            container.appendChild(dotEl);

            dots.push({
                el: dotEl,
                x: Math.random(), // Normalized 0-1
                y: Math.random(), // Normalized 0-1
                vx: (Math.random() - 0.5) * 0.002,
                vy: (Math.random() - 0.5) * 0.002,
                size: 4 + Math.random() * 8,
                homeX: Math.random(),
                homeY: Math.random()
            });
        }

        const animateMap = () => {
            const rect = container.getBoundingClientRect();
            
            // Only animate interaction if on screen
            const isVisible = rect.top < window.innerHeight && rect.bottom > 0;

            if (isVisible) {
                const mouseLocalX = (this.mousePos.x - rect.left) / rect.width;
                const mouseLocalY = (this.mousePos.y - rect.top) / rect.height;
                
                dots.forEach(dot => {
                    // Move
                    dot.x += dot.vx;
                    dot.y += dot.vy;

                    // Bounce off walls
                    if (dot.x < 0 || dot.x > 1) dot.vx *= -1;
                    if (dot.y < 0 || dot.y > 1) dot.vy *= -1;

                    // Interaction (Repulsion)
                    // Check distance in normalized coordinates (approximate)
                    const dx = dot.x - mouseLocalX;
                    const dy = dot.y - mouseLocalY;
                    const dist = Math.sqrt(dx*dx + dy*dy);

                    if (dist < 0.2) { // interaction radius
                        const force = (0.2 - dist) * 0.001;
                        dot.vx += dx * force;
                        dot.vy += dy * force;
                    }

                    // Apply positions (using percentages for responsiveness)
                    dot.el.style.left = `${dot.x * 100}%`;
                    dot.el.style.top = `${dot.y * 100}%`;
                    dot.el.style.width = `${dot.size}px`;
                    dot.el.style.height = `${dot.size}px`;
                });
            }

            requestAnimationFrame(animateMap);
        };
        animateMap();
    }

    /**
     * FEATURE 4: Artist Network (Canvas)
     * Fix: Robust resizing observer to handle window resize and flexbox layout changes
     */
    initNetwork() {
        const container = document.querySelector('.network-nodes');
        if (!container) return;

        const canvas = document.createElement('canvas');
        container.innerHTML = ''; // Clear fallback
        container.appendChild(canvas);
        const ctx = canvas.getContext('2d');

        let width, height;
        const nodes = [];
        const nodeCount = 30;

        // Init Nodes
        for (let i = 0; i < nodeCount; i++) {
            nodes.push({
                x: Math.random(), // Normalized 0-1
                y: Math.random(),
                vx: (Math.random() - 0.5) * 0.001,
                vy: (Math.random() - 0.5) * 0.001
            });
        }

        // Resize Logic
        const resize = () => {
            const rect = container.getBoundingClientRect();
            width = rect.width;
            height = rect.height;
            
            // Handle retina/high DPI
            const dpr = window.devicePixelRatio || 1;
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            ctx.scale(dpr, dpr);
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
        };
        
        // Listen for resize
        window.addEventListener('resize', resize);
        resize(); // Trigger once

        const animateNetwork = () => {
            const rect = container.getBoundingClientRect();
            
            // Performance: Skip if not in viewport
            if (rect.bottom < 0 || rect.top > window.innerHeight) {
                requestAnimationFrame(animateNetwork);
                return;
            }

            ctx.clearRect(0, 0, width, height);
            
            // Mouse Relative to Canvas
            const mouseLocalX = this.mousePos.x - rect.left;
            const mouseLocalY = this.mousePos.y - rect.top;

            // Update and Draw Nodes
            nodes.forEach((node, i) => {
                // Move (normalized)
                node.x += node.vx;
                node.y += node.vy;
                
                // Bounce
                if(node.x < 0 || node.x > 1) node.vx *= -1;
                if(node.y < 0 || node.y > 1) node.vy *= -1;

                // Actual px coordinates
                const px = node.x * width;
                const py = node.y * height;

                // Mouse Interaction
                const dx = px - mouseLocalX;
                const dy = py - mouseLocalY;
                const dist = Math.sqrt(dx*dx + dy*dy);
                
                // Add slight velocity towards/away from mouse
                if (dist < 150) {
                    const force = (150 - dist) / 150;
                    node.vx += (dx / dist) * 0.0001 * force;
                    node.vy += (dy / dist) * 0.0001 * force;
                }

                // Draw Connections
                nodes.forEach((other, j) => {
                    if (i < j) { // avoid duplicates
                        const ox = other.x * width;
                        const oy = other.y * height;
                        const odx = px - ox;
                        const ody = py - oy;
                        const odist = Math.sqrt(odx*odx + ody*ody);

                        if (odist < 100) {
                            ctx.beginPath();
                            ctx.strokeStyle = `rgba(0, 255, 136, ${0.3 * (1 - odist/100)})`;
                            ctx.lineWidth = 1;
                            ctx.moveTo(px, py);
                            ctx.lineTo(ox, oy);
                            ctx.stroke();
                        }
                    }
                });

                // Draw Node
                ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                ctx.beginPath();
                ctx.arc(px, py, 2, 0, Math.PI * 2);
                ctx.fill();
            });

            requestAnimationFrame(animateNetwork);
        };
        animateNetwork();
    }

    /**
     * FEATURE 5: Rec Grid (3D Tilt)
     * Fix: Create grid items if they don't exist
     */
    initRecGrid() {
        const grid = document.querySelector('.recommendation-grid');
        if (!grid) return;

        // Ensure items exist
        if (grid.children.length === 0) {
            for (let i = 0; i < 9; i++) {
                const item = document.createElement('div');
                item.style.cssText = `
                    background: rgba(255, 255, 255, 0.05);
                    border-radius: 8px;
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    transition: background 0.3s;
                `;
                item.addEventListener('mouseenter', () => {
                    item.style.background = 'rgba(0, 255, 136, 0.2)';
                    item.style.borderColor = '#00ff88';
                });
                item.addEventListener('mouseleave', () => {
                    item.style.background = 'rgba(255, 255, 255, 0.05)';
                    item.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                });
                grid.appendChild(item);
            }
        }

        const container = grid.parentElement;
        container.addEventListener('mousemove', (e) => {
            const rect = container.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            // Calculate tilt (-10deg to 10deg)
            const rotateY = -1 * ((x - rect.width/2) / rect.width) * 20;
            const rotateX = ((y - rect.height/2) / rect.height) * 20;

            grid.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
        });

        container.addEventListener('mouseleave', () => {
            grid.style.transform = 'perspective(1000px) rotateX(0) rotateY(0)';
        });
    }

    /**
     * FEATURE 6: Pattern Waves (Spotlight)
     */
    initPatternWaves() {
        const container = document.querySelector('.pattern-waves');
        if (!container) return;

        const spotlight = document.createElement('div');
        spotlight.style.cssText = `
            position: absolute;
            top: 0; left: 0; width: 100%; height: 100%;
            /* Gradient: Transparent center, blacker edges */
            background: radial-gradient(circle 300px at 50% 50%, rgba(255,255,255,0.05) 0%, transparent 60%);
            pointer-events: none; /* CRITICAL: Let clicks pass through to the text */
            opacity: 0;
            transition: opacity 0.3s;
            z-index: 1; /* Lower than text (z-index 10), higher than background */
        `;
        
        // Append to the visual placeholder (parent of pattern-waves)
        container.parentElement.appendChild(spotlight);
        
        const wrapper = container.parentElement;
        wrapper.style.position = 'relative'; 

        wrapper.addEventListener('mousemove', (e) => {
            const rect = wrapper.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            spotlight.style.background = `radial-gradient(circle 300px at ${x}px ${y}px, rgba(255,255,255,0.08) 0%, transparent 60%)`;
            spotlight.style.opacity = 1;
        });

        wrapper.addEventListener('mouseleave', () => {
            spotlight.style.opacity = 0;
        });
    }
    
    initPatternWaves() {
        const container = document.querySelector('.pattern-waves');
        if (!container) return;

        const spotlight = document.createElement('div');
        spotlight.style.cssText = `
            position: absolute;
            top: 0; left: 0; width: 100%; height: 100%;
            /* Gradient: Transparent center, blacker edges */
            background: radial-gradient(circle 300px at 50% 50%, rgba(255,255,255,0.05) 0%, transparent 60%);
            pointer-events: none; /* CRITICAL: Let clicks pass through to the text */
            opacity: 0;
            transition: opacity 0.3s;
            z-index: 1; /* Lower than text (z-index 10), higher than background */
        `;
        
        // Append to the visual placeholder (parent of pattern-waves)
        container.parentElement.appendChild(spotlight);
        
        const wrapper = container.parentElement;
        wrapper.style.position = 'relative'; 

        wrapper.addEventListener('mousemove', (e) => {
            const rect = wrapper.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            spotlight.style.background = `radial-gradient(circle 300px at ${x}px ${y}px, rgba(255,255,255,0.08) 0%, transparent 60%)`;
            spotlight.style.opacity = 1;
        });

        wrapper.addEventListener('mouseleave', () => {
            spotlight.style.opacity = 0;
        });
    }
}

// Initialize
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new InteractiveVisuals());
} else {
    new InteractiveVisuals();
}