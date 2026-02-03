document.addEventListener('DOMContentLoaded', async () => {
    const canvas = document.getElementById('globeCanvas');

    // Get context with performance hints
    const context = canvas.getContext('2d', {
        alpha: false,
        desynchronized: true,
        willReadFrequently: false
    });

    // --- ULTRA-AGGRESSIVE PERFORMANCE CONFIG ---
    // For 9600x3840, we use very low resolution for smooth 60fps
    const MAX_CANVAS_WIDTH = 1920;   // Cap at 1080p width
    const MAX_CANVAS_HEIGHT = 1080;  // Cap at 1080p height
    const DPR = 1.0;                 // No DPR scaling

    let width, height, canvasWidth, canvasHeight;
    let currentScale;

    // --- STATE ---
    let land = null;
    let currentNodes = [];
    let currentEdges = [];
    let selectedArtistId = null;
    let hoveredNode = null;
    let isAnimating = false;

    // Pre-built lookup map for edges (O(1) instead of O(n))
    let nodeMap = new Map();

    // Visibility cache
    let visibleNodes = [];
    let lastCacheUpdate = 0;
    const CACHE_UPDATE_MS = 100; // Update cache every 100ms max

    // Render scheduling
    let renderScheduled = false;
    let lastRenderTime = 0;

    // --- D3 SETUP ---
    const projection = d3.geoOrthographic();
    const path = d3.geoPath(projection, context);

    // --- RESIZE ---
    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;

        // Calculate canvas size (capped for performance)
        const aspect = width / height;
        if (width > MAX_CANVAS_WIDTH) {
            canvasWidth = MAX_CANVAS_WIDTH;
            canvasHeight = Math.round(MAX_CANVAS_WIDTH / aspect);
        } else if (height > MAX_CANVAS_HEIGHT) {
            canvasHeight = MAX_CANVAS_HEIGHT;
            canvasWidth = Math.round(MAX_CANVAS_HEIGHT * aspect);
        } else {
            canvasWidth = width;
            canvasHeight = height;
        }

        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';

        currentScale = Math.min(canvasWidth, canvasHeight) * 0.45;
        projection.translate([canvasWidth / 2, canvasHeight / 2]).scale(currentScale);

        scheduleRender();
    }

    let resizeTimer;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, 150);
    });
    resize();

    // --- DATA LOADING ---
    try {
        const world = await d3.json('https://unpkg.com/world-atlas@2.0.2/countries-110m.json');
        land = topojson.feature(world, world.objects.countries);
        loadTopConnectedArtists();
        scheduleRender();
    } catch (e) {
        console.error("Data load error:", e);
    }

    // --- OPTIMIZED RENDER ---
    function scheduleRender() {
        if (!renderScheduled) {
            renderScheduled = true;
            requestAnimationFrame(render);
        }
    }

    function render() {
        renderScheduled = false;
        const now = performance.now();

        // Throttle to ~60fps
        if (now - lastRenderTime < 16) {
            scheduleRender();
            return;
        }
        lastRenderTime = now;

        // Clear
        context.fillStyle = '#111';
        context.fillRect(0, 0, canvasWidth, canvasHeight);

        // Globe sphere
        context.beginPath();
        path({ type: 'Sphere' });
        context.fillStyle = '#1a1a1a';
        context.fill();

        // Land
        if (land) {
            context.beginPath();
            path(land);
            context.fillStyle = '#090909';
            context.fill();

            // Country borders (only when not animating)
            if (!isAnimating) {
                context.strokeStyle = '#222';
                context.lineWidth = 0.5;
                context.stroke();
            }
        }

        // Atmosphere
        if (!isAnimating) {
            context.beginPath();
            path({ type: 'Sphere' });
            context.strokeStyle = 'rgba(255,255,255,0.08)';
            context.lineWidth = 2;
            context.stroke();
        }

        // Get visible center for culling
        const center = projection.invert([canvasWidth / 2, canvasHeight / 2]);
        if (!center) return;

        // Update visibility cache periodically
        if (now - lastCacheUpdate > CACHE_UPDATE_MS) {
            lastCacheUpdate = now;
            visibleNodes = [];
            for (let i = 0; i < currentNodes.length; i++) {
                const node = currentNodes[i];
                const dist = d3.geoDistance([node.artist_longitude, node.artist_latitude], center);
                if (dist < 1.57) {
                    visibleNodes.push(node);
                }
            }
        }

        // Zoom factor for scaling elements
        const zoom = projection.scale() / currentScale;
        const sqrtZoom = Math.sqrt(zoom);

        // --- EDGES (all lines shown) ---
        if (currentEdges.length > 0 && visibleNodes.length > 0) {
            context.save();
            context.globalAlpha = isAnimating ? 0.25 : 0.4;
            context.strokeStyle = '#00ff88';
            context.lineWidth = 0.8 * sqrtZoom;
            context.beginPath();

            for (let i = 0; i < currentEdges.length; i++) {
                const edge = currentEdges[i];
                const source = nodeMap.get(edge.source);
                const target = nodeMap.get(edge.target);

                if (!source || !target) continue;

                // Quick visibility check
                const sDist = d3.geoDistance([source.artist_longitude, source.artist_latitude], center);
                const tDist = d3.geoDistance([target.artist_longitude, target.artist_latitude], center);

                if (sDist < 1.6 || tDist < 1.6) {
                    path({
                        type: 'LineString',
                        coordinates: [
                            [source.artist_longitude, source.artist_latitude],
                            [target.artist_longitude, target.artist_latitude]
                        ]
                    });
                }
            }
            context.stroke();
            context.restore();
        }

        // --- NODES (batch rendered) ---
        if (visibleNodes.length > 0) {
            const nodeRadius = (isAnimating ? 2 : 3) * sqrtZoom;

            context.save();
            context.fillStyle = 'rgba(0, 255, 136, 0.7)';
            context.beginPath();

            for (let i = 0; i < visibleNodes.length; i++) {
                const node = visibleNodes[i];
                if (node.artist_id === selectedArtistId || node === hoveredNode) continue;

                const p = projection([node.artist_longitude, node.artist_latitude]);
                if (p) {
                    context.moveTo(p[0] + nodeRadius, p[1]);
                    context.arc(p[0], p[1], nodeRadius, 0, 6.283);
                }
            }
            context.fill();
            context.restore();

            // Special nodes (selected/hovered)
            for (let i = 0; i < visibleNodes.length; i++) {
                const node = visibleNodes[i];
                const isSelected = node.artist_id === selectedArtistId;
                const isHovered = node === hoveredNode;

                if (!isSelected && !isHovered) continue;

                const p = projection([node.artist_longitude, node.artist_latitude]);
                if (!p) continue;

                // Glow
                if (!isAnimating) {
                    context.beginPath();
                    context.arc(p[0], p[1], (isSelected ? 10 : 7) * sqrtZoom, 0, 6.283);
                    context.fillStyle = isSelected ? 'rgba(0,255,136,0.2)' : 'rgba(255,255,255,0.15)';
                    context.fill();
                }

                // Center dot
                context.beginPath();
                context.arc(p[0], p[1], (isSelected ? 4 : 3) * sqrtZoom, 0, 6.283);
                context.fillStyle = isSelected ? '#00ff88' : '#fff';
                context.fill();
            }
        }
    }

    // --- NODE MAP BUILDER ---
    function buildNodeMap() {
        nodeMap.clear();
        for (let i = 0; i < currentNodes.length; i++) {
            nodeMap.set(currentNodes[i].artist_id, currentNodes[i]);
        }
    }

    // --- HIT TEST ---
    function findNodeAt(mx, my) {
        if (visibleNodes.length === 0) return null;

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvasWidth / rect.width;
        const scaleY = canvasHeight / rect.height;
        const cx = mx * scaleX;
        const cy = my * scaleY;
        const hitR2 = 225; // 15^2

        for (let i = visibleNodes.length - 1; i >= 0; i--) {
            const node = visibleNodes[i];
            const p = projection([node.artist_longitude, node.artist_latitude]);
            if (!p) continue;

            const dx = p[0] - cx;
            const dy = p[1] - cy;
            if (dx * dx + dy * dy < hitR2) {
                return node;
            }
        }
        return null;
    }

    // --- DRAG INTERACTION ---
    let v0, r0, isDragging = false;

    const drag = d3.drag()
        .on('start', (event) => {
            v0 = [event.x, event.y];
            r0 = projection.rotate();
            isDragging = false;
            isAnimating = true;
        })
        .on('drag', (event) => {
            const dx = event.x - v0[0];
            const dy = event.y - v0[1];

            if (!isDragging && Math.hypot(dx, dy) > 5) {
                isDragging = true;
            }

            if (isDragging) {
                const sens = 75 / projection.scale();
                projection.rotate([
                    r0[0] + dx * sens,
                    Math.max(-90, Math.min(90, r0[1] - dy * sens)),
                    r0[2]
                ]);

                if (hoveredNode) {
                    hoveredNode = null;
                    hideTooltip();
                }
            }
            scheduleRender();
        })
        .on('end', (event) => {
            isAnimating = false;
            lastCacheUpdate = 0; // Force cache refresh

            if (!isDragging && event.sourceEvent) {
                const rect = canvas.getBoundingClientRect();
                const mx = event.sourceEvent.clientX - rect.left;
                const my = event.sourceEvent.clientY - rect.top;
                const node = findNodeAt(mx, my);

                if (node) {
                    selectArtist(node.artist_id);
                } else {
                    const panel = document.getElementById('sidePanel');
                    if (panel) panel.classList.remove('open');
                    hideTooltip();
                }
            }
            scheduleRender();
        });

    d3.select(canvas).call(drag);

    // --- MOUSE HOVER (throttled) ---
    let lastHoverCheck = 0;
    canvas.addEventListener('mousemove', (e) => {
        const now = performance.now();
        if (now - lastHoverCheck < 50) return; // 20fps for hover
        lastHoverCheck = now;

        if (e.buttons === 1) return;

        const rect = canvas.getBoundingClientRect();
        const found = findNodeAt(e.clientX - rect.left, e.clientY - rect.top);

        if (found !== hoveredNode) {
            hoveredNode = found;
            if (found) showTooltip(found);
            else hideTooltip();
            scheduleRender();
        }
    });

    // --- ZOOM ---
    const zoom = d3.zoom()
        .scaleExtent([200, 8000])
        .filter(e => !e.type.startsWith('touch') && e.type !== 'mousedown')
        .on('start', () => { isAnimating = true; })
        .on('zoom', (event) => {
            projection.scale(event.transform.k);
            scheduleRender();
            updateTooltipPosition();
        })
        .on('end', () => {
            isAnimating = false;
            lastCacheUpdate = 0;
            scheduleRender();
        });

    d3.select(canvas).call(zoom)
        .call(zoom.transform, d3.zoomIdentity.scale(currentScale))
        .on('dblclick.zoom', null);

    // Zoom buttons
    document.getElementById('zoomInBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        d3.select(canvas).transition().duration(400).call(zoom.scaleBy, 1.5);
    });
    document.getElementById('zoomOutBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        d3.select(canvas).transition().duration(400).call(zoom.scaleBy, 0.7);
    });

    // --- UI ---
    window.toggleSidePanel = () => {
        document.getElementById('sidePanel').classList.toggle('open');
    };

    const tt = document.getElementById('tooltip');
    const ttName = document.getElementById('tt-name');
    const ttLoc = document.getElementById('tt-loc');
    const ttHotBar = document.getElementById('tt-hot-bar');
    const ttFamBar = document.getElementById('tt-fam-bar');

    function showTooltip(node) {
        ttName.innerText = node.artist_name;
        ttLoc.innerText = node.artist_location || 'Unknown';
        const hot = (node.artist_hotttnesss || 0) * 100;
        const fam = (node.artist_familiarity || 0) * 100;
        ttHotBar.style.width = hot + '%';
        ttFamBar.style.width = fam + '%';
        ttHotBar.style.background = hot > 50 ? '#00ff88' : '#ffaa00';
        tt.style.opacity = 1;
        updateTooltipPosition();
    }

    function hideTooltip() { tt.style.opacity = 0; }

    function updateTooltipPosition() {
        if (!hoveredNode || tt.style.opacity === '0') return;
        const p = projection([hoveredNode.artist_longitude, hoveredNode.artist_latitude]);
        if (!p) return;
        const rect = canvas.getBoundingClientRect();
        const sx = rect.width / canvasWidth;
        const sy = rect.height / canvasHeight;
        tt.style.left = (rect.left + p[0] * sx) + 'px';
        tt.style.top = (rect.top + p[1] * sy - 40) + 'px';
    }

    // --- DATA LOADING ---
    const searchInput = document.getElementById('artistSearch');
    const suggestionsBox = document.getElementById('suggestions');
    let searchTimer;

    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimer);
        const val = e.target.value;
        if (val.length < 2) {
            suggestionsBox.style.display = 'none';
            return;
        }
        searchTimer = setTimeout(() => {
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
        scheduleRender();

        fetch(`/api/artist-network/${artistId}`)
            .then(r => r.json())
            .then(data => {
                if (data.error) return alert(data.error);
                currentNodes = data.nodes;
                currentEdges = data.edges;
                buildNodeMap();
                lastCacheUpdate = 0;

                if (data.center) {
                    searchInput.value = data.center.artist_name;
                    updateSidePanelSimilar(data.center.artist_name, data.nodes);
                    if (data.center.artist_latitude) {
                        rotateTo(data.center.artist_latitude, data.center.artist_longitude);
                    }
                }
                scheduleRender();
            })
            .catch(e => console.error('Network fetch error:', e));
    }

    function loadTopConnectedArtists() {
        const panelTitle = document.getElementById('panelTitle');
        const panelList = document.getElementById('panelList');
        panelTitle.innerText = 'Top Connected Artists';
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
                scheduleRender();
            };
            li.onmouseleave = () => {
                hoveredNode = null;
                hideTooltip();
                scheduleRender();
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
        const interp = d3.interpolate(r0, r1);

        d3.transition()
            .duration(1200)
            .ease(d3.easeCubicOut)
            .tween('rotate', () => (t) => {
                projection.rotate(interp(t));
                scheduleRender();
            })
            .on('end', () => {
                isAnimating = false;
                lastCacheUpdate = 0;
                scheduleRender();
            });
    }
});