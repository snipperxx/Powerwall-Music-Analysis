document.addEventListener('DOMContentLoaded', async () => {
    const canvas = document.getElementById('globeCanvas');
    const context = canvas.getContext('2d');
    
    // --- CANVAS SETUP ---
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    context.scale(dpr, dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    // --- GLOBE CONFIG ---
    let currentScale = height * 0.9;
    
    const projection = d3.geoOrthographic()
        .fitWidth(width, {type: "Sphere"})
        .scale(currentScale)
        .translate([width / 2, height / 2]);

    const path = d3.geoPath(projection, context);
    
    // --- STATE ---
    let land = null;
    let currentNodes = [];
    let currentEdges = [];
    let selectedArtistId = null;
    let hoveredNode = null;
    let v0, q0, r0; // Drag variables

    // --- SIDE PANEL ELEMENTS ---
    const panelTitle = document.getElementById('panelTitle');
    const panelList = document.getElementById('panelList');

    // --- LOAD DATA ---
    try {
        const world = await d3.json('https://unpkg.com/world-atlas@2.0.2/countries-110m.json');
        land = topojson.feature(world, world.objects.countries);
        loadTopConnectedArtists();
    } catch (e) {
        console.error("Data error:", e);
    }

    // --- RENDER FUNCTION (Unchanged) ---
    function render() {
        context.clearRect(0, 0, width, height);
        
        // 1. Water
        context.beginPath(); path({type: "Sphere"});
        context.fillStyle = "#111"; context.fill();
        
        // 2. Land
        if (land) {
            context.beginPath(); path(land);
            context.fillStyle = "#050505"; context.fill();
            context.strokeStyle = "#222"; context.lineWidth = 0.5; context.stroke();
        }

        // 3. Atmosphere
        context.beginPath(); path({type: "Sphere"});
        context.strokeStyle = "#ffffff15"; context.lineWidth = 2; context.stroke();

        // 4. Edges
        if (currentEdges.length > 0) {
            context.beginPath();
            currentEdges.forEach(edge => {
                const source = currentNodes.find(n => n.artist_id === edge.source);
                const target = currentNodes.find(n => n.artist_id === edge.target);
                if (source && target) {
                    path({type: "LineString", coordinates: [[source.artist_longitude, source.artist_latitude], [target.artist_longitude, target.artist_latitude]]});
                }
            });
            context.strokeStyle = "rgba(0, 255, 136, 0.4)"; context.lineWidth = 1.5; context.stroke();
        }

        // 5. Nodes
        if (currentNodes.length > 0) {
            const center = projection.invert([width/2, height/2]);
            currentNodes.forEach(node => {
                const [lon, lat] = [node.artist_longitude, node.artist_latitude];
                if (d3.geoDistance([lon, lat], center) > 1.57) return;
                const p = projection([lon, lat]);
                context.beginPath();
                let r = 3; 
                if (node.artist_id === selectedArtistId) r = 8;
                else if (node === hoveredNode) r = 6;
                context.arc(p[0], p[1], r, 0, 2 * Math.PI);
                if (node.artist_id === selectedArtistId) {
                    context.fillStyle = "#00ff88"; context.shadowBlur = 20; context.shadowColor = "#00ff88";
                } else if (node === hoveredNode) {
                    context.fillStyle = "#fff"; context.shadowBlur = 10; context.shadowColor = "#fff";
                } else {
                    context.fillStyle = "rgba(0, 255, 136, 0.7)"; context.shadowBlur = 0;
                }
                context.fill(); context.shadowBlur = 0;
            });
        }
    }

    // --- DRAG (ROTATION) ---
    const drag = d3.drag()
        .on("start", (event) => {
            d3.select(canvas).interrupt(); // Stop auto-rotation if any
            r0 = projection.rotate();
            v0 = [event.x, event.y];
        })
        .on("drag", (event) => {
            const v1 = [event.x, event.y];
            const k = 100 / projection.scale(); 
            const dx = v1[0] - v0[0];
            const dy = v1[1] - v0[1];
            
            const newLambda = r0[0] + dx * k;
            let newPhi = r0[1] - dy * k;
            newPhi = Math.max(-90, Math.min(90, newPhi));
            
            projection.rotate([newLambda, newPhi, r0[2] || 0]);
            render();
            updateTooltipPosition();
        })
        .on("end", () => { v0 = null; });

    d3.select(canvas).call(drag);

    // --- ZOOM LOGIC (UPDATED) ---
    const zoom = d3.zoom()
        .scaleExtent([200, 8000]) // Increased max zoom
        // NEW: Filter out touch events for zoom. 
        // This ensures mobile 'touchmove' is only caught by drag (rotate),
        // preventing pinch-to-zoom.
        .filter((event) => {
            // Allow wheel (mouse) and mousedown (for double click), reject touchstart
            return !event.type.startsWith('touch'); 
        })
        .on("zoom", (event) => {
            projection.scale(event.transform.k);
            render();
            updateTooltipPosition();
        });

    d3.select(canvas)
        .call(zoom)
        .call(zoom.transform, d3.zoomIdentity.scale(currentScale))
        .on("dblclick.zoom", null); // Optional: Disable double click zoom

    // --- NEW: ZOOM BUTTONS ---
    document.getElementById('zoomInBtn').addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent closing side panel
        d3.select(canvas).transition().duration(500).call(zoom.scaleBy, 1.5);
    });

    document.getElementById('zoomOutBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        d3.select(canvas).transition().duration(500).call(zoom.scaleBy, 0.75);
    });

    // --- GLOBAL: TOGGLE SIDE PANEL ---
    // Make this function global so the HTML onclick="" can find it
    window.toggleSidePanel = function() {
        if (window.innerWidth <= 768) {
            const panel = document.getElementById('sidePanel');
            panel.classList.toggle('open');
        }
    };

    // Prevent panel close when clicking list items
    document.getElementById('panelList').addEventListener('click', (e) => {
        e.stopPropagation();
    });

    // --- HOVER LOGIC ---
    canvas.addEventListener('mousemove', (e) => {
        if (v0) return; // Dragging
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        let found = null;
        const center = projection.invert([width/2, height/2]);

        for (const node of currentNodes) {
            if (d3.geoDistance([node.artist_longitude, node.artist_latitude], center) > 1.57) continue;
            const p = projection([node.artist_longitude, node.artist_latitude]);
            if (Math.hypot(p[0] - mx, p[1] - my) < 15) {
                found = node;
                break;
            }
        }
        if (found !== hoveredNode) {
            hoveredNode = found;
            found ? showTooltip(found) : hideTooltip();
            render();
        }
    });

    // --- CLICK LOGIC ---
    let isDragging = false;
    let startX = 0, startY = 0;

    canvas.addEventListener('mousedown', (e) => { isDragging = false; startX = e.clientX; startY = e.clientY; });
    canvas.addEventListener('touchstart', (e) => { isDragging = false; startX = e.touches[0].clientX; startY = e.touches[0].clientY; }, {passive: false});
    
    canvas.addEventListener('touchmove', (e) => {
        if (Math.hypot(e.touches[0].clientX - startX, e.touches[0].clientY - startY) > 5) isDragging = true;
    }, {passive: false});
    
    canvas.addEventListener('mousemove', (e) => {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) isDragging = true;
    });

    canvas.addEventListener('click', (e) => {
        if (isDragging) return;
        if (hoveredNode) {
            selectArtist(hoveredNode.artist_id);
        } else {
            // Clicking empty space: Close panel on mobile
            document.getElementById('sidePanel').classList.remove('open');
            hideTooltip();
        }
    });

    // --- TOOLTIP UI ---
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
        if (!hoveredNode) return;
        const p = projection([hoveredNode.artist_longitude, hoveredNode.artist_latitude]);
        const rect = canvas.getBoundingClientRect();
        tt.style.left = (rect.left + p[0]) + 'px';
        tt.style.top = (rect.top + p[1] - 40) + 'px';
    }

    // --- SEARCH LOGIC (Existing) ---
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

    // --- CORE LOGIC: SELECT & LOAD DATA ---
    function selectArtist(artistId) {
        suggestionsBox.style.display = 'none';
        selectedArtistId = artistId;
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
                } else { render(); }
            }).catch(e => console.error(e));
    }

    function loadTopConnectedArtists() {
        panelTitle.innerText = "Top Connected Artists";
        panelList.innerHTML = '<li style="justify-content:center;">Loading...</li>';
        fetch('/api/top-connected-artists')
            .then(r => r.json())
            .then(data => {
                panelList.innerHTML = '';
                if(data.error) return;
                data.forEach(item => {
                    const li = document.createElement('li');
                    li.innerHTML = `<span>${item.artist_name}</span><span class="count">${item.connection_count} conn</span>`;
                    li.onclick = () => selectArtist(item.artist_id);
                    panelList.appendChild(li);
                });
            });
    }

    function updateSidePanelSimilar(centerName, nodes) {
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
            li.onmouseenter = () => { hoveredNode = node; showTooltip(node); render(); };
            li.onmouseleave = () => { hoveredNode = null; hideTooltip(); render(); };
            panelList.appendChild(li);
        });
        
        // Open panel automatically on mobile when artist selected
        if(window.innerWidth <= 768) document.getElementById('sidePanel').classList.add('open');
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
                    render();
                    updateTooltipPosition();
                };
            });
    }

    // --- RESIZE ---
    window.addEventListener('resize', () => {
        clearTimeout(window.resizeTimer);
        window.resizeTimer = setTimeout(() => {
            const w = window.innerWidth;
            const h = window.innerHeight;
            canvas.width = w * dpr; canvas.height = h * dpr;
            canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
            context.scale(dpr, dpr);
            projection.fitWidth(w, {type: "Sphere"}).translate([w / 2, h / 2]);
            render();
        }, 200);
    });

    render();
});