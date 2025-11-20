// Live Session Configuration
const SOCKET_URL = window.location.origin;
let sessionUsers = new Map();
let socket = null;
let sessionState = {
    sessionId: null,
    userId: null,
    username: null,
    isCreator: false,
    inSession: false
};
const DATA_PATHS = {
    geoData: '/static/data/countries-110m.json',
    codesData: '/static/data/countries-110m-codes.json'
};
const ISO_FALLBACK = {
    "at": "040", "cl": "152", "tr": "792", "ec": "218", "ee": "233",
    "de": "276", "fr": "250", "ie": "372", "is": "352", "nl": "528",
    "ch": "756", "sg": "702", "be": "056", "us": "840", "gb": "826",
    "ca": "124", "au": "036", "br": "076", "jp": "392", "it": "380",
    "mx": "484", "es": "724", "fi": "246", "se": "752", "no": "578",
    "dk": "208", "pt": "620", "gr": "300", "pl": "616", "hu": "348"
};
let GENRE_COLOR_MAP = new Map();
const ARTIST_COLORS = d3.scaleOrdinal(d3.schemeCategory10);
const SONG_COLORS = d3.scaleOrdinal(d3.schemeSet3);

function getUserColor(userId) {
    const colors = ['#ff6b6b', '#4ecdc4', '#f9ca24', '#6c5ce7', '#fd79a8'];
    let hash = 0;
    for (let i = 0; i < userId.length; i++) {
        hash = userId.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}

document.addEventListener('DOMContentLoaded', () => {
    // Initialize Socket.IO
    socket = io(SOCKET_URL);
    
    // Element References
    const sessionModal = document.getElementById('session-modal');
    const usernameInput = document.getElementById('username-input');
    const sessionCodeInput = document.getElementById('session-code-input');
    const createSessionBtn = document.getElementById('create-session-btn');
    const joinSessionBtn = document.getElementById('join-session-btn');
    const sessionError = document.getElementById('session-error');
    const sessionTabs = document.querySelectorAll('.session-tab');
    const sessionInfo = document.getElementById('session-info');
    const leaveSessionBtn = document.getElementById('leave-session-btn');
    const chatSidebar = document.getElementById('chat-sidebar');
    const chatMessages = document.getElementById('chat-messages');
    const chatInput = document.getElementById('chat-input');
    const sendChatBtn = document.getElementById('send-chat-btn');
    const visContainer = document.querySelector('.vis-container');
    const toggleChatBtn = document.getElementById('toggle-chat-btn');
    const mapContainer = document.getElementById('map-container');
    const controls = document.getElementById('controls');
    const multiCursorsContainer = document.getElementById('multi-cursors');
    
    // Granularity Controls
    const granularityContainer = document.getElementById('granularity-mode');
    let currentGranularity = '30';
    if (granularityContainer) {
        granularityContainer.querySelectorAll('.option-btn').forEach(btn => {
            btn.addEventListener('click', function () {
                if (this.classList.contains('active')) return;
                if (!sessionState.isCreator && sessionState.inSession) return;
                granularityContainer.querySelectorAll('.option-btn').forEach(b => b.classList.remove('active'));
                this.classList.add('active');
                currentGranularity = this.dataset.value;
                if (sessionState.inSession && sessionState.isCreator) {
                    socket.emit('control_change', { session_id: sessionState.sessionId, granularity: currentGranularity });
                }
                loadData(currentGranularity);
            });
        });
    }
    
    // Session Tab Switching
    sessionTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            sessionTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const tabName = tab.dataset.tab;
            document.getElementById('create-tab').classList.toggle('hidden', tabName !== 'create');
            document.getElementById('join-tab').classList.toggle('hidden', tabName !== 'join');
            sessionError.classList.add('hidden');
        });
    });
    
    // Session Actions
    createSessionBtn.addEventListener('click', () => {
        const username = usernameInput.value.trim();
        if (!username) { showError('Please enter a username'); return; }
        socket.emit('create_session', { username });
    });
    
    joinSessionBtn.addEventListener('click', () => {
        const username = usernameInput.value.trim();
        const sessionCode = sessionCodeInput.value.trim();
        if (!username) { showError('Please enter a username'); return; }
        if (sessionCode.length !== 6) { showError('Session code must be 6 digits'); return; }
        socket.emit('join_session', { username, session_id: sessionCode });
    });
    
    leaveSessionBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to leave the session?')) { window.location.reload(); }
    });
    
    // Chat Actions
    toggleChatBtn.addEventListener('click', () => {
        const isHidden = chatSidebar.classList.toggle('hidden');
        visContainer.classList.toggle('chat-open', !isHidden);
    });
    
    function sendMessage() {
        const message = chatInput.value.trim();
        if (message && sessionState.inSession) {
            socket.emit('chat_message', {
                session_id: sessionState.sessionId,
                message: message
            });
            chatInput.value = '';
        }
    }
    
    sendChatBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });
    
    // Socket Event Listeners
    socket.on('session_created', (data) => {
        sessionState = {
            ...sessionState,
            sessionId: data.session_id,
            userId: data.user_id,
            username: data.username,
            isCreator: true,
            inSession: true
        };
        sessionUsers.clear();
        sessionUsers.set(data.user_id, { username: data.username });
        enterSession();
    });
    
    socket.on('session_joined', (data) => {
        sessionState = { ...sessionState, sessionId: data.session_id, userId: data.user_id, username: data.username, isCreator: data.is_creator, inSession: true };
        sessionUsers.clear();
        Object.entries(data.users).forEach(([uid, udata]) => sessionUsers.set(uid, udata));
        updateUserCount();
        if (data.current_state) syncControls(data.current_state);
        enterSession();
        addSystemMessage(`${data.username} joined the session`);
    });
    
    socket.on('join_error', (data) => showError(data.error));
    
    socket.on('user_joined', (data) => {
        sessionUsers.set(data.user_id, { username: data.username });
        updateUserCount();
        addSystemMessage(`${data.username} joined`);
    });
    
    socket.on('user_left', (data) => {
        sessionUsers.delete(data.user_id);
        updateUserCount();
        removeRemoteCursor(data.user_id);
        addSystemMessage(`${data.username} left`);
    });
    
    socket.on('cursor_update', (data) => {
        const user = sessionUsers.get(data.user_id);
        if (user) {
            user.cursorX = data.x;
            user.cursorY = data.y;
            user.hover = data.hover;
            updateRemoteCursorVisuals(data.user_id);
        }
    });
    
    socket.on('control_sync', syncControls);
    socket.on('chat_message', addChatMessage);
    
    // Helper Functions
    function showError(msg) {
        sessionError.textContent = msg;
        sessionError.classList.remove('hidden');
        setTimeout(() => sessionError.classList.add('hidden'), 3000);
    }
    
    function updateUserCount() {
        const userCountEl = document.getElementById('user-count');
        if (userCountEl) userCountEl.textContent = sessionUsers.size;
    }
    
    function enterSession() {
        sessionModal.classList.add('hidden');
        sessionInfo.classList.remove('hidden');
        controls.style.display = '';
        document.getElementById('display-session-code').textContent = sessionState.sessionId;
        updateUserCount();
        if (chatSidebar.classList.contains('hidden')) {
            chatSidebar.classList.remove('hidden');
            visContainer.classList.add('chat-open');
        }
        if (!sessionState.isCreator) {
            controls.classList.add('creator-only');
            disableControls();
        }
        startCursorTracking();
    }
    
    function disableControls() {
        document.getElementById('play-btn').disabled = true;
        document.getElementById('date-slider').disabled = true;
        document.querySelectorAll('.option-btn').forEach(btn => btn.disabled = true);
    }
    
    function syncControls(state) {
        if (state.date_index !== undefined && state.date_index !== null) {
            document.getElementById('date-slider').value = state.date_index;
            updateMap();
        }
        if (state.display_mode) {
            document.querySelectorAll('#display-mode .option-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.value === state.display_mode);
            });
            currentDisplayMode = state.display_mode;
            updateMap();
        }
        if (state.granularity && state.granularity !== currentGranularity) {
            if (granularityContainer) {
                granularityContainer.querySelectorAll('.option-btn').forEach(btn => {
                    btn.classList.toggle('active', btn.dataset.value === state.granularity);
                });
            }
            currentGranularity = state.granularity;
            loadData(currentGranularity);
        }
    }
    
    function addSystemMessage(msg) {
        const div = document.createElement('div');
        div.className = 'chat-message system-msg';
        div.style.cssText = 'background: rgba(255,255,255,0.05); text-align: center; font-size: 0.75rem; opacity: 0.6;';
        div.textContent = msg;
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
    
    function addChatMessage(data) {
        const div = document.createElement('div');
        div.className = 'chat-message';
        const color = getUserColor(data.user_id);
        div.innerHTML = `
            <div class="chat-message-header">
                <span class="chat-username" style="color: ${color}">${data.username}</span>
                <span class="chat-timestamp">${data.timestamp}</span>
            </div>
            <div class="chat-message-text">${escapeHtml(data.message)}</div>`;
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
    
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    // --- Multi-cursor Logic ---
    const remoteCursors = new Map();
    
    function startCursorTracking() {
        let lastEmit = 0;
        d3.select("#map-container").on('mousemove', function (event) {
            const now = Date.now();
            if (now - lastEmit > 40 && sessionState.inSession) {
                const transform = d3.zoomTransform(svg.node());
                const [mx, my] = d3.pointer(event, svg.node());
                const mapX = (mx - transform.x) / transform.k;
                const mapY = (my - transform.y) / transform.k;
                socket.emit('cursor_move', {
                    session_id: sessionState.sessionId,
                    x: mapX,
                    y: mapY,
                    hover: currentHoveredCountry
                });
                lastEmit = now;
            }
        });
    }
    
    function updateRemoteCursorVisuals(userId) {
        const userData = sessionUsers.get(userId);
        if (!userData || userData.cursorX === undefined) return;
        let cursorEl = remoteCursors.get(userId);
        if (!cursorEl) {
            cursorEl = document.createElement('div');
            cursorEl.className = 'remote-cursor';
            const color = getUserColor(userId);
            cursorEl.innerHTML = `
                <div class="remote-cursor-dot" style="background: ${color}; border-color: ${color};"></div>
                <div class="remote-cursor-label" style="border-color: ${color}; color: ${color};">${userData.username}</div>
                <div class="remote-cursor-hover" style="display:none;"></div>`;
            multiCursorsContainer.appendChild(cursorEl);
            remoteCursors.set(userId, cursorEl);
        }
        const transform = d3.zoomTransform(svg.node());
        const screenX = (userData.cursorX * transform.k) + transform.x;
        const screenY = (userData.cursorY * transform.k) + transform.y;
        cursorEl.style.transform = `translate(${screenX}px, ${screenY}px)`;
        const hoverEl = cursorEl.querySelector('.remote-cursor-hover');
        if (userData.hover) {
            hoverEl.textContent = userData.hover;
            hoverEl.style.display = 'block';
        } else {
            hoverEl.style.display = 'none';
        }
    }
    
    function updateAllRemoteCursors() {
        sessionUsers.forEach((u, uid) => {
            if (uid !== sessionState.userId) updateRemoteCursorVisuals(uid);
        });
    }
    
    function removeRemoteCursor(userId) {
        const el = remoteCursors.get(userId);
        if (el) { el.remove(); remoteCursors.delete(userId); }
    }
    
    // --- D3 Map Setup ---
    const svg = d3.select("#map-container").append("svg"); //.style("display", "none");
    const g = svg.append("g");
    const projection = d3.geoEquirectangular()
        .scale(150)
        .translate([480, 250]);
    const path = d3.geoPath().projection(projection);
    
    let currentTransform = d3.zoomIdentity;
    let resetTransform = d3.zoomIdentity;
    let countriesData = null;
    let currentHoveredCountry = null;
    let minZoomScale = 1;
    
    const zoom = d3.zoom()
        .scaleExtent([1, 8])
        .on("zoom", function (event) {
            g.attr("transform", event.transform);
            currentTransform = event.transform;
            updateAllRemoteCursors();
        });
    
    svg.call(zoom);
    
    function createMapCopies(countries) {
        g.selectAll(".country")
            .data(countries.features, (d, i) => i)
            .join(
                enter => enter.append("path")
                    .attr("class", "country")
                    .attr("d", path)
                    .on("mouseover", function () {
                        tooltip.style("opacity", 1);
                        document.querySelector('.cursor')?.classList.add('active');
                    })
                    .on("mousemove", handleMouseMove)
                    .on("mouseout", handleMouseOut),
                update => update.attr("d", path)
            );
    }
    
    function handleMouseMove(event, d) {
        currentHoveredCountry = d.properties.name || 'Unknown';
        const metrics = d.metrics;
        let html = `<strong>${currentHoveredCountry}</strong>`;
        if (metrics && metrics.totalStreams > 0) {
            html += `<br/>streams: ${metrics.totalStreams.toLocaleString()}`;
            if (currentDisplayMode === 'artist') html += `<br/>artist: ${metrics.topArtist}`;
            else if (currentDisplayMode === 'genre') html += `<br/>genre: ${metrics.topGenre}`;
            else if (currentDisplayMode === 'song') html += `<br/>song: ${metrics.topSong}`;
        } else {
            html += "<br/>no data";
        }
        tooltip.html(html)
            .style("left", (event.pageX + 15) + "px")
            .style("top", (event.pageY - 28) + "px");
    }
    
    function handleMouseOut() {
        currentHoveredCountry = null;
        tooltip.style("opacity", 0);
        document.querySelector('.cursor')?.classList.remove('active');
    }
    
    // Data Loading
    function loadData(granularity) {
        loader.style.display = 'flex';
        loader.innerHTML = '<div class="loader-spinner"></div><div>fetching data...</div>';
        
        isPlaying = false;
        clearInterval(animationInterval);
        playBtn.classList.remove('playing');
        playBtn.querySelector('.play-icon').style.display = 'block';
        playBtn.querySelector('.pause-icon').style.display = 'none';
        
        fetch(`/api/choropleth-data?granularity=${granularity}`)
            .then(res => res.json())
            .then(response => {
                console.log("API Response:", response);
                if (response.error) throw new Error(response.error);
                
                // Update Colors
                GENRE_COLOR_MAP.clear();
                if (response.colors) {
                    Object.entries(response.colors).forEach(([group, rgb]) => {
                        GENRE_COLOR_MAP.set(group, rgb);
                    });
                }
                console.log("Genre color map:", GENRE_COLOR_MAP);
                
                // Process Data
                const dateSet = new Set();
                fullData = response.data.map(d => {
                    const code = d.country.toLowerCase();
                    let numId = codeToIdMap.get(code);
                    if (!numId && ISO_FALLBACK[code]) numId = ISO_FALLBACK[code];
                    if (numId) {
                        d.numeric_id = String(numId); // Keep as string to match TopoJSON IDs
                    }
                    dateSet.add(d.date);
                    return d;
                }).filter(d => d.numeric_id);
                
                console.log(`Processed ${fullData.length} data rows`);
                uniqueDates = Array.from(dateSet).sort();
                console.log(`Found ${uniqueDates.length} unique dates`);
                
                if (uniqueDates.length === 0) {
                    throw new Error("No valid dates found in data");
                }
                
                dateSlider.max = Math.max(0, uniqueDates.length - 1);
                dateSlider.value = 0;
                
                loader.style.display = 'none';
                svg.style.display = 'block';
                statsBar.style.display = 'flex';
                
                console.log("Calling resizeMap and updateMap");
                resizeMap();
                updateMap();
                console.log("Map updated");
            })
            .catch(err => {
                console.error("LoadData Error:", err);
                loader.innerHTML = `<div style="color:#ff4444;">Error: ${err.message}</div>`;
            });
    }
    
    let codeToIdMap = new Map();
    
    // Initial Load
    Promise.all([
        d3.json(DATA_PATHS.geoData),
        d3.json(DATA_PATHS.codesData).catch(err => {
            console.warn("Codes file not found, using fallback");
            return [];
        })
    ]).then(([geoData, codesData]) => {
        loader.innerHTML = '<div class="loader-spinner"></div><div>processing geo data...</div>';
        console.log("Geo data loaded:", geoData);
        
        countriesData = topojson.feature(geoData, geoData.objects.countries || geoData.objects.land);
        console.log("Countries data extracted:", countriesData.features.length, "countries");
        
        // Build ID map (code → numeric ID)
        if (codesData && codesData.length > 0) {
            codesData.forEach(c => {
                if (c.code && c.id) {
                    // Map both uppercase and lowercase 2-letter codes to numeric IDs
                    codeToIdMap.set(c.code.toLowerCase(), c.id.toString());
                    codeToIdMap.set(c.code.toLowerCase(), String(c.id));
                }
            });
            console.log("Built codeToIdMap from codesData:", codeToIdMap.size, "entries");
            console.log("Sample mappings:", Array.from(codeToIdMap.entries()).slice(0, 5));
        } else {
            Object.entries(ISO_FALLBACK).forEach(([code, id]) => {
                codeToIdMap.set(code, String(id));
            });
            console.log("Using ISO_FALLBACK for codeToIdMap:", codeToIdMap.size, "entries");
        }
        
        // Create map paths
        console.log("Creating map copies...");
        createMapCopies(countriesData);
        console.log("Map copies created");
        
        // Initial sizing
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                resizeMap();
                if (resetTransform) svg.call(zoom.transform, resetTransform);
            });
        });
        
        // Load the data
        console.log("Loading choropleth data from API...");
        loadData('30');
    }).catch(err => {
        console.error("Geo data load error:", err);
        loader.innerHTML = '<div style="color:#ff4444;">failed to load geo data</div>';
    });
    
    function updateMap() {
        if (uniqueDates.length === 0) return;
        
        const selectedDate = uniqueDates[dateSlider.value];
        currentDateLabel.textContent = selectedDate.replace(/-/g, '/');
        
        // Filter data for current date
        const dailyData = fullData.filter(d => d.date === selectedDate);
        const dataMap = new Map();
        let globalStreams = 0;
        const globalGenres = {};
        
        // Process API data - aggregate by numeric_id
        dailyData.forEach(d => {
            const numId = d.numeric_id; // This is now a string
            if (!dataMap.has(numId)) {
                dataMap.set(numId, {
                    totalStreams: 0,
                    topGenre: 'N/A',
                    topArtist: 'N/A',
                    topSong: 'N/A'
                });
            }
            const entry = dataMap.get(numId);
            entry.totalStreams += d.streams;
            entry.topGenre = d.top_genre || 'N/A';
            entry.topArtist = d.top_artist || 'N/A';
            entry.topSong = d.top_song || 'N/A';
            globalStreams += d.streams;
            if (d.top_genre && d.top_genre !== 'N/A') {
                globalGenres[d.top_genre] = (globalGenres[d.top_genre] || 0) + d.streams;
            }
        });
        
        // Attach metrics to country features by matching IDs
        g.selectAll(".country").each(function (d, i) {
            const feat = countriesData.features[i];
            if (feat && feat.id) {
                const stringId = String(feat.id); // Convert ID to string for matching
                d.metrics = dataMap.get(stringId);
            }
        });
        
        // Calculate top genre
        let topG = 'N/A';
        let max = -1;
        for (const [k, v] of Object.entries(globalGenres)) {
            if (v > max) { max = v; topG = k; }
        }
        
        // Update stats
        document.getElementById('stat-countries').textContent = dataMap.size;
        document.getElementById('stat-streams').textContent = (globalStreams / 1000000).toFixed(1) + 'M';
        document.getElementById('stat-genre').textContent = topG;
        
        updateMapColors();
    }
    
    function updateMapColors() {
        let fillFn;
        legend.classed('visible', false).html('');
        
        if (currentDisplayMode === 'streams') {
            statsBar.style.display = 'flex';
            let max = 0;
            g.selectAll(".country").each(d => {
                if (d.metrics) max = Math.max(max, d.metrics.totalStreams);
            });
            const colorScale = d3.scaleSequentialLog(d3.interpolateYlGnBu)
                .domain([1, max || 1000000]);
            fillFn = d => (d.metrics && d.metrics.totalStreams > 0)
                ? colorScale(d.metrics.totalStreams)
                : "rgba(255,255,255,0.05)";
        } else {
            statsBar.style.display = 'none';
            let colorScale, key, label;
            
            if (currentDisplayMode === 'genre') {
                key = 'topGenre';
                label = 'Top Genres';
                colorScale = (val) => GENRE_COLOR_MAP.get(val) || '#777';
            }
            else if (currentDisplayMode === 'artist') {
                key = 'topArtist';
                label = 'Top Artists';
                colorScale = ARTIST_COLORS;
            }
            else {
                key = 'topSong';
                label = 'Top Songs';
                colorScale = SONG_COLORS;
            }
            
            const counts = {};
            g.selectAll(".country").each(d => {
                if (d.metrics && d.metrics[key] && d.metrics[key] !== 'N/A') {
                    const val = d.metrics[key];
                    counts[val] = (counts[val] || 0) + d.metrics.totalStreams;
                }
            });
            
            if (Object.keys(counts).length > 0) {
                legend.classed('visible', true);
                legend.append('div').attr('class', 'legend-title').text(label);
                Object.entries(counts)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 15)
                    .forEach(([k, v]) => {
                        const item = legend.append('div').attr('class', 'legend-item');
                        item.append('div')
                            .attr('class', 'legend-color')
                            .style('background', colorScale(k));
                        item.append('div')
                            .attr('class', 'legend-label')
                            .text(k);
                    });
            }
            
            fillFn = d => (d.metrics && d.metrics[key] !== 'N/A')
                ? colorScale(d.metrics[key])
                : "rgba(255,255,255,0.05)";
        }
        
        g.selectAll(".country")
            .transition()
            .duration(300)
            .attr("fill", fillFn);
    }
    
    function updatePlayButtonUI() {
        playBtn.classList.toggle('playing', isPlaying);
        playBtn.querySelector('.play-icon').style.display = isPlaying ? 'none' : 'block';
        playBtn.querySelector('.pause-icon').style.display = isPlaying ? 'block' : 'none';
    }
    
    // --- RESIZE & LIMIT LOGIC ---
    function resizeMap() {
        const container = mapContainer.getBoundingClientRect();
        const newWidth = container.width || 960;
        const newHeight = container.height || 600;
        
        if (!countriesData || newWidth === 0 || newHeight === 0) {
            console.warn("Cannot resize: container empty or no geo data");
            return;
        }
        
        svg.attr("width", newWidth).attr("height", newHeight);
        
        // Map Geometry Bounds
        const [[x0, y0], [x1, y1]] = path.bounds(countriesData);
        const mapWidth = x1 - x0;
        const mapHeight = y1 - y0;
        
        // Calculate Fit Scale
        const scaleX = newWidth / mapWidth;
        const scaleY = newHeight / mapHeight;
        const newMinZoomScale = Math.min(scaleX, scaleY) * 0.95;
        
        // Calculate Centering Transform
        const tx = (newWidth - mapWidth * newMinZoomScale) / 2 - x0 * newMinZoomScale;
        const ty = (newHeight - mapHeight * newMinZoomScale) / 2 - y0 * newMinZoomScale;
        resetTransform = d3.zoomIdentity.translate(tx, ty).scale(newMinZoomScale);
        
        // Determine if we should snap to center
        const isAtMinimumZoom = Math.abs(currentTransform.k - minZoomScale) < 0.01;
        const isUninitialized = currentTransform.k === 1 && currentTransform.x === 0;
        
        // Update global minScale
        minZoomScale = newMinZoomScale;
        zoom.scaleExtent([minZoomScale, 8]);
        
        // Update Pan Limits
        const margin = 0;
        zoom.translateExtent([
            [x0 - margin, y0 - margin],
            [x1 + margin, y1 + margin]
        ]);
        
        // Apply Transform
        if (isAtMinimumZoom || isUninitialized) {
            svg.call(zoom.transform, resetTransform);
        } else {
            svg.call(zoom.transform, currentTransform);
        }
    }
    
    const resizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(() => resizeMap());
    });
    resizeObserver.observe(mapContainer);
    
    // UI Elements
    const tooltip = d3.select("#tooltip");
    const legend = d3.select("#legend");
    const loader = document.getElementById("loader");
    const dateSlider = document.getElementById('date-slider');
    const currentDateLabel = document.getElementById('current-date');
    const displayModeContainer = document.getElementById('display-mode');
    const statsBar = document.getElementById('stats-bar');
    
    let fullData = [], uniqueDates = [];
    let currentDisplayMode = 'streams';
    let isPlaying = false;
    let animationInterval = null;
    
    // Zoom Buttons
    document.getElementById('zoom-in').addEventListener('click', () => {
        svg.transition().duration(300).call(zoom.scaleBy, 1.5);
    });
    
    document.getElementById('zoom-out').addEventListener('click', () => {
        svg.transition().duration(300).call(zoom.scaleBy, 0.6);
    });
    
    document.getElementById('zoom-reset').addEventListener('click', () => {
        svg.transition().duration(500).call(zoom.transform, resetTransform);
    });
    
    // Display Mode
    displayModeContainer.querySelectorAll('.option-btn').forEach(btn => {
        btn.addEventListener('click', function () {
            if (!sessionState.isCreator && sessionState.inSession) return;
            displayModeContainer.querySelectorAll('.option-btn').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            currentDisplayMode = this.dataset.value;
            if (sessionState.inSession && sessionState.isCreator) {
                socket.emit('control_change', { session_id: sessionState.sessionId, display_mode: currentDisplayMode });
            }
            updateMap();
        });
    });
    
    // Play/Pause
    const playBtn = document.getElementById('play-btn');
    
    function togglePlayPause() {
        if (!sessionState.isCreator && sessionState.inSession) return;
        isPlaying = !isPlaying;
        playBtn.classList.toggle('playing', isPlaying);
        playBtn.querySelector('.play-icon').style.display = isPlaying ? 'none' : 'block';
        playBtn.querySelector('.pause-icon').style.display = isPlaying ? 'block' : 'none';
        
        if (isPlaying) {
            animationInterval = setInterval(() => {
                if (uniqueDates.length === 0) return;
                let val = parseInt(dateSlider.value);
                val = (val >= uniqueDates.length - 1) ? 0 : val + 1;
                dateSlider.value = val;
                if (sessionState.inSession && sessionState.isCreator) {
                    socket.emit('control_change', { session_id: sessionState.sessionId, date_index: val });
                }
                updateMap();
            }, 500);
        } else {
            clearInterval(animationInterval);
        }
    }
    
    playBtn.addEventListener('click', togglePlayPause);
    
    dateSlider.addEventListener('input', () => {
        if (!sessionState.isCreator && sessionState.inSession) {
            dateSlider.value = dateSlider.dataset.lastValue || 0;
            return;
        }
        if (isPlaying) togglePlayPause();
        if (sessionState.inSession && sessionState.isCreator) {
            socket.emit('control_change', { session_id: sessionState.sessionId, date_index: parseInt(dateSlider.value) });
        }
        dateSlider.dataset.lastValue = dateSlider.value;
        updateMap();
    });
    
    // Fullscreen
    const visFullpage = document.querySelector('.vis-fullpage');
    const cursor = document.querySelector('.cursor');
    
    document.getElementById('fullscreen-btn').addEventListener('click', () => {
        if (!document.fullscreenElement) {
            visFullpage.requestFullscreen().catch(console.error);
        } else {
            document.exitFullscreen();
        }
    });
    
    document.addEventListener('fullscreenchange', () => {
        const isFullscreen = !!document.fullscreenElement;
        if (isFullscreen) visFullpage.appendChild(cursor);
        else document.body.appendChild(cursor);
    });
});