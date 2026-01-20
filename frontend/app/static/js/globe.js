document.addEventListener('DOMContentLoaded', async () => {
    const canvas = document.getElementById('globeCanvas');
    // Optimize: alpha false is faster, but we need to paint the background manually
    const context = canvas.getContext('2d', { alpha: false });

    // --- VARIABLES ---
    const dpr = window.devicePixelRatio || 1;
    let width, height;
    let currentScale = window.innerHeight * 0.9;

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

    // --- RESIZE HANDLER ---
    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        context.scale(dpr, dpr);
        projection.translate([width / 2, height / 2]);
        requestRender();
    }

    window.addEventListener('resize', resize);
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

    // --- RENDER LOOP (Optimized) ---
    function requestRender() {
        if (!renderRequested) {
            renderRequested = true;
            requestAnimationFrame(render);
        }
    }

    function render() {
        renderRequested = false;

        // 1. Clear & Background
        context.fillStyle = "#111";
        context.fillRect(0, 0, width, height);

        // 2. Globe Sphere
        context.beginPath(); path({ type: "Sphere" });
        context.fillStyle = "#1a1a1a"; context.fill();

        // 3. Land
        if (land) {
            context.beginPath(); path(land);
            context.fillStyle = "#090909"; context.fill();
            context.strokeStyle = "#222"; context.lineWidth = 0.5; context.stroke();
        }

        // 4. Atmosphere Outline
        context.beginPath(); path({ type: "Sphere" });
        context.strokeStyle = "#ffffff15"; context.lineWidth = 2; context.stroke();

        // 5. Edges
        if (currentEdges.length > 0) {
            const center = projection.invert([width / 2, height / 2]);
            context.beginPath();
            currentEdges.forEach(edge => {
                const source = currentNodes.find(n => n.artist_id === edge.source);
                const target = currentNodes.find(n => n.artist_id === edge.target);
                if (source && target) {
                    // Optimization: Only draw if roughly visible
                    if (d3.geoDistance([source.artist_longitude, source.artist_latitude], center) < 1.6 ||
                        d3.geoDistance([target.artist_longitude, target.artist_latitude], center) < 1.6) {
                        path({ type: "LineString", coordinates: [[source.artist_longitude, source.artist_latitude], [target.artist_longitude, target.artist_latitude]] });
                    }
                }
            });
            context.strokeStyle = "rgba(0, 255, 136, 0.4)"; context.lineWidth = 1.0; context.stroke();
        }

        // 6. Nodes
        if (currentNodes.length > 0) {
            const center = projection.invert([width / 2, height / 2]);

            // Filter visible nodes once
            const visibleNodes = currentNodes.filter(node =>
                d3.geoDistance([node.artist_longitude, node.artist_latitude], center) <= 1.57
            );

            // Draw Standard Nodes (Batch)
            context.beginPath();
            visibleNodes.forEach(node => {
                if (node.artist_id !== selectedArtistId && node !== hoveredNode) {
                    const p = projection([node.artist_longitude, node.artist_latitude]);
                    context.moveTo(p[0] + 3, p[1]);
                    context.arc(p[0], p[1], 3, 0, 2 * Math.PI);
                }
            });
            context.fillStyle = "rgba(0, 255, 136, 0.7)";
            context.fill();

            // Draw Interactive Nodes (Selected/Hovered)
            const specialNodes = visibleNodes.filter(n => n.artist_id === selectedArtistId || n === hoveredNode);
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
        }
    }

    // --- HELPER: HIT TEST ---
    function findNodeAt(mx, my) {
        if (!currentNodes.length) return null;
        const center = projection.invert([width / 2, height / 2]);
        const hitRadius = 15; // pixels

        // Iterate backwards (draw order) to catch top nodes first
        for (let i = currentNodes.length - 1; i >= 0; i--) {
            const node = currentNodes[i];
            // Check visibility
            if (d3.geoDistance([node.artist_longitude, node.artist_latitude], center) > 1.57) continue;

            const p = projection([node.artist_longitude, node.artist_latitude]);
            // Check distance
            if (Math.abs(p[0] - mx) < hitRadius && Math.abs(p[1] - my) < hitRadius) {
                return node;
            }
        }
        return null;
    }

    // --- INTERACTION: DRAG ---
    let v0, r0, q0;
    const drag = d3.drag()
        .on("start", (event) => {
            v0 = [event.x, event.y];
            r0 = projection.rotate();
        })
        .on("drag", (event) => {
            const v1 = [event.x, event.y];
            const dx = v1[0] - v0[0];
            const dy = v1[1] - v0[1];
            const sensitivity = 75 / projection.scale();

            projection.rotate([r0[0] + dx * sensitivity, Math.max(-90, Math.min(90, r0[1] - dy * sensitivity)), r0[2]]);

            if (hoveredNode) {
                hoveredNode = null; // Clear hover during drag
                hideTooltip();
            }
            requestRender();
        });

    d3.select(canvas).call(drag);

    // --- INTERACTION: HOVER ---
    canvas.addEventListener('mousemove', (e) => {
        // Ignore if dragging (d3.event might be active, but simple check:)
        if (e.buttons === 1) return;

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

    // --- INTERACTION: CLICK ---
    // We use a simple distance check between mousedown and click 
    // to distinguish a "Click" from a "Drag release"
    let clickStartX = 0;
    let clickStartY = 0;

    canvas.addEventListener('mousedown', (e) => {
        clickStartX = e.clientX;
        clickStartY = e.clientY;
    });

    canvas.addEventListener('click', (e) => {
        // Calculate distance moved
        const dist = Math.hypot(e.clientX - clickStartX, e.clientY - clickStartY);

        // If moved more than 5px, assume it was a drag, not a click
        if (dist > 5) return;

        // Perform explicit hit test on click to ensure accuracy
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const targetNode = findNodeAt(mx, my);

        if (targetNode) {
            selectArtist(targetNode.artist_id);
        } else {
            // Clicked empty space
            document.getElementById('sidePanel').classList.remove('open');
            hideTooltip();
        }
    });

    // --- ZOOM ---
    const zoom = d3.zoom()
        .scaleExtent([200, 8000])
        .filter(event => !event.type.startsWith('touch'))
        .on("zoom", (event) => {
            projection.scale(event.transform.k);
            requestRender();
            updateTooltipPosition();
        });

    d3.select(canvas).call(zoom).call(zoom.transform, d3.zoomIdentity.scale(currentScale)).on("dblclick.zoom", null);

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
        tt.style.left = (rect.left + p[0]) + 'px';
        tt.style.top = (rect.top + p[1] - 40) + 'px';
    }

    // --- LOGIC: SELECT & LOAD ---
    const searchInput = document.getElementById('artistSearch');
    const suggestionsBox = document.getElementById('suggestions');
    let debounceTimeout;

    searchInput.addEventListener('input', (e) => {
        clearTimeout(debounceTimeout);
        const val = e.target.value;
        if (val.length < 2) { suggestionsBox.style.display = 'none'; return; }
        debounceTimeout = setTimeout(() => {
            fetch(`/api/search-artist?q=${val}`)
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
                    } else { suggestionsBox.style.display = 'none'; }
                });
        }, 300);
    });

    function selectArtist(artistId) {
        suggestionsBox.style.display = 'none';
        selectedArtistId = artistId;
        // Visual feedback immediately
        requestRender();

        fetch(`/api/artist-network/${artistId}`)
            .then(r => r.json())
            .then(data => {
                if (data.error) return alert(data.error);
                currentNodes = data.nodes;
                currentEdges = data.edges;
                if (data.center) {
                    searchInput.value = data.center.artist_name;
                    updateSidePanelSimilar(data.center.artist_name, data.nodes);
                    if (data.center.artist_latitude) rotateTo(data.center.artist_latitude, data.center.artist_longitude);
                }
                requestRender();
            }).catch(e => console.error(e));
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
            });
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
            li.onmouseenter = () => { hoveredNode = node; showTooltip(node); requestRender(); };
            li.onmouseleave = () => { hoveredNode = null; hideTooltip(); requestRender(); };
            panelList.appendChild(li);
        });
        if (window.innerWidth <= 768) document.getElementById('sidePanel').classList.add('open');
    }

    function rotateTo(lat, lon) {
        d3.select(canvas).interrupt();
        const r0 = projection.rotate();
        const r1 = [-lon, -lat];
        const i = d3.interpolate(r0, r1);
        d3.transition().duration(1500).ease(d3.easeCubicOut)
            .tween("rotate", () => {
                return (t) => {
                    projection.rotate(i(t));
                    requestRender();
                    updateTooltipPosition();
                };
            });
    }
});