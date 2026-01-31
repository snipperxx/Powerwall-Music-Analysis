document.addEventListener('DOMContentLoaded', async () => {
    const canvas = document.getElementById('globeCanvas');
    const context = canvas.getContext('2d', {
        alpha: false,
        desynchronized: true, // Hint for better performance
        willReadFrequently: false
    });

    // --- PERFORMANCE CONFIG ---
    const MAX_CANVAS_WIDTH = 3840;  // Cap at 4K width
    const MAX_CANVAS_HEIGHT = 2160; // Cap at 4K height
    const MAX_DPR = 2; // Limit devicePixelRatio for ultra-high-res displays

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    let width, height;
    let currentScale = window.innerHeight * 0.9;

    // Performance monitoring (optional, can be removed in production)
    let frameCount = 0;
    let lastFpsUpdate = Date.now();
    let fps = 60;

    // --- D3 SETUP ---
    const projection = d3.geoOrthographic()
        .fitWidth(window.innerWidth, { type: "Sphere" })
        .scale(currentScale)
        .translate([window.innerWidth / 2, window.innerHeight / 2]);

    const path = d3.geoPath(projection, context);

    // --- STATE ---
    let land = null;
    let currentNodes = [];
    let currentEdges = [];
    let selectedArtistId = null;
    let hoveredNode = null;
    let renderRequested = false;
    let isAnimating = false; // Track if rotation animation is active

    // --- SPATIAL CULLING CACHE ---
    let visibilityCache = new Map();
    let cacheInvalidateCounter = 0;
    const CACHE_INVALIDATE_INTERVAL = 10; // Rebuild cache every N frames

    // --- RESIZE HANDLER (OPTIMIZED) ---
    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;

        // Calculate optimal canvas size maintaining aspect ratio
        const targetAspect = width / height;
        let canvasWidth, canvasHeight;

        // Cap at MAX dimensions while preserving aspect ratio
        if (width > MAX_CANVAS_WIDTH || height > MAX_CANVAS_HEIGHT) {
            if (targetAspect > (MAX_CANVAS_WIDTH / MAX_CANVAS_HEIGHT)) {
                // Width-constrained
                canvasWidth = MAX_CANVAS_WIDTH;
                canvasHeight = Math.round(MAX_CANVAS_WIDTH / targetAspect);
            } else {
                // Height-constrained
                canvasHeight = MAX_CANVAS_HEIGHT;
                canvasWidth = Math.round(MAX_CANVAS_HEIGHT * targetAspect);
            }
        } else {
            canvasWidth = width;
            canvasHeight = height;
        }

        // Set canvas buffer size
        canvas.width = canvasWidth * dpr;
        canvas.height = canvasHeight * dpr;

        // Fill viewport (browser will scale maintaining aspect ratio)
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;

        context.scale(dpr, dpr);

        // Use canvas buffer dimensions for rendering (not viewport dimensions)
        projection.translate([canvasWidth / 2, canvasHeight / 2]);

        // Recalculate scale for new dimensions
        currentScale = Math.min(canvasWidth, canvasHeight) * 0.45;
        projection.scale(currentScale);

        // Invalidate cache
        visibilityCache.clear();

        requestRender();
    }

    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(resize, 100); // Debounce resize
    });
    resize(); // Initial call

    // --- DATA LOADING ---
    try {
        const world = await d3.json('https://unpkg.com/world-atlas@2.0.2/countries-110m.json');
        land = topojson.feature(world, world.objects.countries);
        loadTopConnectedArtists();
        requestRender();
    } catch (e) {
        console.error("Data error:", e);
    }

    // --- RENDER LOOP (HEAVILY OPTIMIZED) ---
    function requestRender() {
        if (!renderRequested) {
            renderRequested = true;
            requestAnimationFrame(render);
        }
    }

    function render() {
        const renderStart = performance.now();
        renderRequested = false;

        // FPS counter
        frameCount++;
        const now = Date.now();
        if (now - lastFpsUpdate > 1000) {
            fps = Math.round(frameCount * 1000 / (now - lastFpsUpdate));
            frameCount = 0;
            lastFpsUpdate = now;
            // console.log('FPS:', fps); // Uncomment to monitor
        }

        // Use canvas buffer dimensions (not viewport dimensions)
        const renderWidth = canvas.width / dpr;
        const renderHeight = canvas.height / dpr;

        context.fillStyle = "#111";
        context.fillRect(0, 0, renderWidth, renderHeight);

        // 2. Globe Sphere
        context.beginPath();
        path({ type: "Sphere" });
        context.fillStyle = "#1a1a1a";
        context.fill();

        // 3. Land (Simplified rendering)
        if (land) {
            context.beginPath();
            path(land);
            context.fillStyle = "#090909";
            context.fill();
            // Only stroke on high-quality renders (not during animation)
            if (!isAnimating) {
                context.strokeStyle = "#222";
                context.lineWidth = 0.5;
                context.stroke();
            }
        }

        // 4. Atmosphere Outline
        context.beginPath();
        path({ type: "Sphere" });
        context.strokeStyle = "#ffffff15";
        context.lineWidth = 2;
        context.stroke();

        // Get center for visibility culling (use canvas dimensions for projection)
        const center = projection.invert([renderWidth / 2, renderHeight / 2]);
        const visibilityThreshold = 1.57; // ~90 degrees

        // 5. Edges (OPTIMIZED: Batch & Cull)
        if (currentEdges.length > 0) {
            context.save();
            context.beginPath();
            context.strokeStyle = "rgba(0, 255, 136, 0.4)";
            context.lineWidth = 1.0;

            let edgesDrawn = 0;
            const maxEdges = isAnimating ? 50 : currentEdges.length; // Limit during animation

            for (let i = 0; i < Math.min(currentEdges.length, maxEdges); i++) {
                const edge = currentEdges[i];
                const source = currentNodes.find(n => n.artist_id === edge.source);
                const target = currentNodes.find(n => n.artist_id === edge.target);

                if (!source || !target) continue;

                // Quick visibility check (check if either endpoint is visible)
                const sourceDist = d3.geoDistance([source.artist_longitude, source.artist_latitude], center);
                const targetDist = d3.geoDistance([target.artist_longitude, target.artist_latitude], center);

                if (sourceDist < 1.6 || targetDist < 1.6) {
                    path({
                        type: "LineString",
                        coordinates: [
                            [source.artist_longitude, source.artist_latitude],
                            [target.artist_longitude, target.artist_latitude]
                        ]
                    });
                    edgesDrawn++;
                }
            }

            context.stroke();
            context.restore();
        }

        // 6. Nodes (OPTIMIZED: Cache visibility & batch)
        if (currentNodes.length > 0) {
            // Update visibility cache periodically
            if (cacheInvalidateCounter++ % CACHE_INVALIDATE_INTERVAL === 0 || visibilityCache.size === 0) {
                visibilityCache.clear();
                currentNodes.forEach(node => {
                    const dist = d3.geoDistance([node.artist_longitude, node.artist_latitude], center);
                    visibilityCache.set(node.artist_id, dist <= visibilityThreshold);
                });
            }

            // Separate nodes into batches
            const standardNodes = [];
            const specialNodes = [];

            currentNodes.forEach(node => {
                if (!visibilityCache.get(node.artist_id)) return;

                if (node.artist_id === selectedArtistId || node === hoveredNode) {
                    specialNodes.push(node);
                } else {
                    standardNodes.push(node);
                }
            });

            // Draw standard nodes in one batch
            if (standardNodes.length > 0) {
                context.save();
                context.beginPath();
                context.fillStyle = "rgba(0, 255, 136, 0.7)";

                for (let i = 0; i < standardNodes.length; i++) {
                    const node = standardNodes[i];
                    const p = projection([node.artist_longitude, node.artist_latitude]);
                    context.moveTo(p[0] + 3, p[1]);
                    context.arc(p[0], p[1], 3, 0, 2 * Math.PI);
                }

                context.fill();
                context.restore();
            }

            // Draw special nodes (selected/hovered) individually
            if (specialNodes.length > 0) {
                context.save();
                specialNodes.forEach(node => {
                    const isSelected = node.artist_id === selectedArtistId;
                    const p = projection([node.artist_longitude, node.artist_latitude]);

                    // Glow
                    context.beginPath();
                    context.arc(p[0], p[1], isSelected ? 15 : 10, 0, 2 * Math.PI);
                    context.fillStyle = isSelected ? "rgba(0, 255, 136, 0.3)" : "rgba(255, 255, 255, 0.3)";
                    context.fill();

                    // Center
                    context.beginPath();
                    context.arc(p[0], p[1], isSelected ? 6 : 5, 0, 2 * Math.PI);
                    context.fillStyle = isSelected ? "#00ff88" : "#ffffff";
                    context.fill();
                });
                context.restore();
            }
        }

        // Performance warning
        const renderTime = performance.now() - renderStart;
        if (renderTime > 16.67) {
            console.warn(`Slow frame: ${renderTime.toFixed(2)}ms`);
        }
    }

    // --- HELPER: HIT TEST (OPTIMIZED) ---
    function findNodeAt(mx, my) {
        if (!currentNodes.length) return null;

        // Account for canvas scaling on ultra-wide displays
        const rect = canvas.getBoundingClientRect();
        const scaleX = (canvas.width / dpr) / rect.width;
        const scaleY = (canvas.height / dpr) / rect.height;

        // Transform mouse coordinates to canvas space
        const canvasX = mx * scaleX;
        const canvasY = my * scaleY;

        const center = projection.invert([(canvas.width / dpr) / 2, (canvas.height / dpr) / 2]);
        const hitRadius = 15;

        // Only check visible nodes
        for (let i = currentNodes.length - 1; i >= 0; i--) {
            const node = currentNodes[i];

            if (!visibilityCache.get(node.artist_id)) continue;

            const p = projection([node.artist_longitude, node.artist_latitude]);
            const dx = p[0] - canvasX;
            const dy = p[1] - canvasY;

            // Use squared distance to avoid sqrt
            if (dx * dx + dy * dy < hitRadius * hitRadius) {
                return node;
            }
        }
        return null;
    }

    // --- INTERACTION: DRAG & CLICK (OPTIMIZED) ---
    let v0, r0;
    let isDragging = false;
    let dragStartX, dragStartY;

    const drag = d3.drag()
        .on("start", (event) => {
            v0 = [event.x, event.y];
            r0 = projection.rotate();
            isDragging = false;
            dragStartX = event.x;
            dragStartY = event.y;
            isAnimating = true; // Assume we'll animate
        })
        .on("drag", (event) => {
            const v1 = [event.x, event.y];
            const dx = v1[0] - v0[0];
            const dy = v1[1] - v0[1];

            if (!isDragging && Math.hypot(dx, dy) > 5) {
                isDragging = true;
            }

            if (isDragging) {
                const sensitivity = 75 / projection.scale();
                projection.rotate([
                    r0[0] + dx * sensitivity,
                    Math.max(-90, Math.min(90, r0[1] - dy * sensitivity)),
                    r0[2]
                ]);

                // Invalidate cache during drag
                visibilityCache.clear();
            }

            if (hoveredNode) {
                hoveredNode = null;
                hideTooltip();
            }
            requestRender();
        })
        .on("end", (event) => {
            isAnimating = false;

            if (!isDragging && event.sourceEvent) {
                const rect = canvas.getBoundingClientRect();
                const mx = event.sourceEvent.clientX - rect.left;
                const my = event.sourceEvent.clientY - rect.top;

                const targetNode = findNodeAt(mx, my);

                if (targetNode) {
                    selectArtist(targetNode.artist_id);
                } else {
                    const sidePanel = document.getElementById('sidePanel');
                    if (sidePanel) sidePanel.classList.remove('open');
                    hideTooltip();
                }
            }

            // Full quality render after drag ends
            requestRender();
        });

    d3.select(canvas).call(drag);

    // --- INTERACTION: CURSOR & HOVER (THROTTLED) ---
    let lastMouseMove = 0;
    const MOUSE_THROTTLE = 16; // ~60fps

    canvas.addEventListener('mousemove', (e) => {
        const now = performance.now();
        if (now - lastMouseMove < MOUSE_THROTTLE) return;
        lastMouseMove = now;

        if (e.buttons === 1) return; // Ignore during drag

        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const found = findNodeAt(mx, my);

        if (found !== hoveredNode) {
            hoveredNode = found;
            if (found) showTooltip(found);
            else hideTooltip();
            requestRender();
        }
    });

    // --- ZOOM (OPTIMIZED) ---
    const zoom = d3.zoom()
        .scaleExtent([200, 8000])
        .filter(event => !event.type.startsWith('touch') && event.type !== 'mousedown')
        .on("start", () => {
            isAnimating = true;
        })
        .on("zoom", (event) => {
            projection.scale(event.transform.k);
            visibilityCache.clear(); // Invalidate on zoom
            requestRender();
            updateTooltipPosition();
        })
        .on("end", () => {
            isAnimating = false;
            requestRender(); // Full quality render
        });

    d3.select(canvas).call(zoom)
        .call(zoom.transform, d3.zoomIdentity.scale(currentScale))
        .on("dblclick.zoom", null);

    // Zoom Buttons
    document.getElementById('zoomInBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        d3.select(canvas).transition().duration(500).call(zoom.scaleBy, 1.5);
    });
    document.getElementById('zoomOutBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        d3.select(canvas).transition().duration(500).call(zoom.scaleBy, 0.75);
    });

    // --- UI HELPERS ---
    window.toggleSidePanel = function () {
        document.getElementById('sidePanel').classList.toggle('open');
    };

    const tt = document.getElementById('tooltip');
    const ttName = document.getElementById('tt-name');
    const ttLoc = document.getElementById('tt-loc');
    const ttHotBar = document.getElementById('tt-hot-bar');
    const ttFamBar = document.getElementById('tt-fam-bar');

    function showTooltip(node) {
        ttName.innerText = node.artist_name;
        ttLoc.innerText = node.artist_location || "Unknown";
        const hotness = (node.artist_hotttnesss || 0) * 100;
        const familiarity = (node.artist_familiarity || 0) * 100;
        ttHotBar.style.width = `${hotness}%`;
        ttFamBar.style.width = `${familiarity}%`;
        ttHotBar.style.background = hotness > 50 ? '#00ff88' : '#ffaa00';
        tt.style.opacity = 1;
        updateTooltipPosition();
    }

    function hideTooltip() { tt.style.opacity = 0; }

    function updateTooltipPosition() {
        if (!hoveredNode || tt.style.opacity === '0') return;

        const p = projection([hoveredNode.artist_longitude, hoveredNode.artist_latitude]);
        const rect = canvas.getBoundingClientRect();

        // Account for canvas scaling
        const scaleX = rect.width / (canvas.width / dpr);
        const scaleY = rect.height / (canvas.height / dpr);

        tt.style.left = (rect.left + p[0] * scaleX) + 'px';
        tt.style.top = (rect.top + p[1] * scaleY - 40) + 'px';
    }

    // --- LOGIC: SELECT & LOAD ---
    const searchInput = document.getElementById('artistSearch');
    const suggestionsBox = document.getElementById('suggestions');
    let debounceTimeout;

    searchInput.addEventListener('input', (e) => {
        clearTimeout(debounceTimeout);
        const val = e.target.value;
        if (val.length < 2) {
            suggestionsBox.style.display = 'none';
            return;
        }
        debounceTimeout = setTimeout(() => {
            fetch(`/api/search-artist?q=${encodeURIComponent(val)}`)
                .then(r => r.json())
                .then(data => {
                    suggestionsBox.innerHTML = '';
                    if (data.length > 0) {
                        suggestionsBox.style.display = 'block';
                        data.forEach(artist => {
                            const div = document.createElement('div');
                            div.className = 'suggestion-item';
                            div.innerText = artist.name;
                            div.onclick = () => selectArtist(artist.id);
                            suggestionsBox.appendChild(div);
                        });
                    } else {
                        suggestionsBox.style.display = 'none';
                    }
                })
                .catch(e => console.error('Search error:', e));
        }, 300);
    });

    function selectArtist(artistId) {
        suggestionsBox.style.display = 'none';
        selectedArtistId = artistId;
        requestRender();

        fetch(`/api/artist-network/${artistId}`)
            .then(r => r.json())
            .then(data => {
                if (data.error) return alert(data.error);
                currentNodes = data.nodes;
                currentEdges = data.edges;
                visibilityCache.clear(); // Reset cache

                if (data.center) {
                    searchInput.value = data.center.artist_name;
                    updateSidePanelSimilar(data.center.artist_name, data.nodes);
                    if (data.center.artist_latitude) {
                        rotateTo(data.center.artist_latitude, data.center.artist_longitude);
                    }
                }
                requestRender();
            })
            .catch(e => console.error('Network fetch error:', e));
    }

    function loadTopConnectedArtists() {
        const panelTitle = document.getElementById('panelTitle');
        const panelList = document.getElementById('panelList');
        panelTitle.innerText = "Top Connected Artists";
        panelList.innerHTML = '<li style="justify-content:center;">Loading...</li>';

        fetch('/api/top-connected-artists')
            .then(r => r.json())
            .then(data => {
                panelList.innerHTML = '';
                if (data.error) return;
                data.forEach(item => {
                    const li = document.createElement('li');
                    li.innerHTML = `<span>${item.artist_name}</span><span class="count">${item.connection_count}</span>`;
                    li.onclick = () => selectArtist(item.artist_id);
                    panelList.appendChild(li);
                });
            })
            .catch(e => console.error('Top artists fetch error:', e));
    }

    function updateSidePanelSimilar(centerName, nodes) {
        const panelTitle = document.getElementById('panelTitle');
        const panelList = document.getElementById('panelList');
        panelTitle.innerText = `Similar to: ${centerName}`;
        panelList.innerHTML = '';

        const similar = nodes.filter(n => n.artist_name !== centerName);
        if (similar.length === 0) {
            panelList.innerHTML = '<li style="justify-content:center; color:#555;">No connections with location data</li>';
            return;
        }

        similar.forEach(node => {
            const li = document.createElement('li');
            li.innerText = node.artist_name;
            li.onclick = () => selectArtist(node.artist_id);
            li.onmouseenter = () => {
                hoveredNode = node;
                showTooltip(node);
                requestRender();
            };
            li.onmouseleave = () => {
                hoveredNode = null;
                hideTooltip();
                requestRender();
            };
            panelList.appendChild(li);
        });

        if (window.innerWidth <= 768) {
            document.getElementById('sidePanel').classList.add('open');
        }
    }

    function rotateTo(lat, lon) {
        d3.select(canvas).interrupt();
        isAnimating = true;

        const r0 = projection.rotate();
        const r1 = [-lon, -lat];
        const i = d3.interpolate(r0, r1);

        d3.transition()
            .duration(1500)
            .ease(d3.easeCubicOut)
            .tween("rotate", () => {
                return (t) => {
                    projection.rotate(i(t));
                    visibilityCache.clear(); // Clear during animation
                    requestRender();
                    updateTooltipPosition();
                };
            })
            .on("end", () => {
                isAnimating = false;
                requestRender(); // Final high-quality render
            });
    }
});