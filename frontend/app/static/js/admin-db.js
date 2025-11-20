document.addEventListener('DOMContentLoaded', () => {
    // --- GLOBAL STATE ---
    const state = {
        currentTable: null,
        columns: [], // [{name: 'id', type: 'INTEGER'}, ...]
        rows: [],
        limit: 100,
        offset: 0,
        sortBy: null, // { col: 'name', dir: 'ASC' }
        filters: [], // [{ col: 'genre', op: 'ILIKE', val: 'jazz' }]
        activeTab: 'explorer'
    };

    // --- DOM ELEMENTS ---
    const els = {
        tabs: document.querySelectorAll('.tab-btn'),
        contents: document.querySelectorAll('.tab-content'),
        tableList: document.getElementById('tableList'),
        tableSearch: document.getElementById('tableSearch'),
        refreshBtn: document.getElementById('refreshTablesBtn'),
        
        // Explorer Elements
        activeTableName: document.getElementById('activeTableName'),
        schemaBadge: document.getElementById('tableSchemaInfo'),
        limitSelect: document.getElementById('limitSelect'),
        btnStats: document.getElementById('btnStats'),
        btnExport: document.getElementById('btnExport'),
        
        // Filter Elements
        filterContainer: document.getElementById('filterContainer'),
        filterCol: document.getElementById('filterCol'),
        filterOp: document.getElementById('filterOp'),
        filterVal: document.getElementById('filterVal'),
        btnAddFilter: document.getElementById('btnAddFilter'),
        btnClearFilters: document.getElementById('btnClearFilters'),
        activeFilters: document.getElementById('activeFilters'),

        // Results
        expTableHead: document.getElementById('explorerHead'),
        expTableBody: document.getElementById('explorerBody'),
        expPrevBtn: document.getElementById('expPrevBtn'),
        expNextBtn: document.getElementById('expNextBtn'),
        expPageInfo: document.getElementById('explorerPageInfo'),

        // Modal
        modal: document.getElementById('rowModal'),
        modalBody: document.getElementById('modalBody'),
        closeModal: document.querySelector('.close-modal'),

        // Console
        sqlInput: document.getElementById('sqlInput'),
        executeBtn: document.getElementById('executeBtn'),
        consoleResults: document.getElementById('consoleResults'),
        statusMsg: document.getElementById('statusMsg')
    };

    // --- INITIALIZATION ---
    fetchTableList();

    // --- EVENT LISTENERS ---

    // Tab Switching
    els.tabs.forEach(btn => {
        btn.addEventListener('click', () => {
            els.tabs.forEach(b => b.classList.remove('active'));
            els.contents.forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
            state.activeTab = btn.dataset.tab;
        });
    });

    // Table Search in Sidebar
    els.tableSearch.addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        document.querySelectorAll('.db-table-nav li').forEach(li => {
            const txt = li.textContent.toLowerCase();
            li.style.display = txt.includes(term) ? 'block' : 'none';
        });
    });

    els.refreshBtn.addEventListener('click', fetchTableList);

    // Explorer Controls
    els.limitSelect.addEventListener('change', (e) => {
        state.limit = parseInt(e.target.value);
        state.offset = 0;
        loadTableData();
    });

    els.expPrevBtn.addEventListener('click', () => {
        if(state.offset >= state.limit) {
            state.offset -= state.limit;
            loadTableData();
        }
    });

    els.expNextBtn.addEventListener('click', () => {
        state.offset += state.limit;
        loadTableData();
    });

    // Filter Logic
    els.btnAddFilter.addEventListener('click', addFilter);
    els.btnClearFilters.addEventListener('click', () => {
        state.filters = [];
        renderFilters();
        state.offset = 0;
        loadTableData();
    });

    // Stats & Export
    els.btnStats.addEventListener('click', () => {
        if(!state.currentTable) return;
        const sql = `SUMMARIZE SELECT * FROM ${state.currentTable};`;
        // Switch to console to show stats
        document.querySelector('[data-tab="console"]').click();
        els.sqlInput.value = sql;
        executeConsoleQuery(sql);
    });

    els.btnExport.addEventListener('click', exportCSV);

    // Modal
    els.closeModal.addEventListener('click', () => els.modal.classList.add('hidden'));
    els.modal.addEventListener('click', (e) => {
        if(e.target === els.modal) els.modal.classList.add('hidden');
    });

    // Console
    els.executeBtn.addEventListener('click', () => executeConsoleQuery());


    // --- CORE FUNCTIONS ---

    async function fetchTableList() {
        els.tableList.innerHTML = '<div class="loading-spinner">Loading...</div>';
        const query = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main' ORDER BY table_name;";
        
        try {
            const data = await runApi(query);
            renderSidebar(data);
        } catch (err) {
            els.tableList.innerHTML = `<div class="error-text">Error: ${err.message}</div>`;
        }
    }

    function renderSidebar(data) {
        els.tableList.innerHTML = '';
        if (!data.rows || !data.rows.length) {
            els.tableList.innerHTML = '<div>No tables found</div>';
            return;
        }

        const ul = document.createElement('ul');
        ul.className = 'db-table-nav';

        data.rows.forEach(row => {
            const name = row[0];
            const li = document.createElement('li');
            li.textContent = name;
            li.onclick = () => initTableExplorer(name);
            ul.appendChild(li);
        });
        els.tableList.appendChild(ul);
    }

    async function initTableExplorer(tableName) {
        // UI Updates
        document.querySelectorAll('.db-table-nav li').forEach(li => li.classList.remove('active'));
        event.target.classList.add('active');
        
        // Ensure we are on Explorer tab
        if (state.activeTab !== 'explorer') {
            document.querySelector('[data-tab="explorer"]').click();
        }

        // Reset State
        state.currentTable = tableName;
        state.offset = 0;
        state.sortBy = null;
        state.filters = [];
        state.rows = [];
        state.columns = [];

        els.activeTableName.textContent = tableName;
        els.filterContainer.classList.remove('disabled');
        renderFilters();

        // 1. Get Schema (for filter dropdown)
        await fetchSchema(tableName);
        
        // 2. Get Data
        await loadTableData();
    }

    async function fetchSchema(tableName) {
        // DuckDB: PRAGMA table_info('table') returns cid, name, type, notnull, dflt_value, pk
        try {
            const res = await runApi(`PRAGMA table_info('${tableName}');`);
            // map rows to easier object
            // col 1 is name, col 2 is type
            state.columns = res.rows.map(r => ({ name: r[1], type: r[2] }));
            
            // Populate Filter Dropdown
            els.filterCol.innerHTML = '<option value="">Select Column</option>';
            state.columns.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.name;
                opt.textContent = c.name; // could add (${c.type})
                els.filterCol.appendChild(opt);
            });

            els.schemaBadge.textContent = `${state.columns.length} columns`;

        } catch (e) {
            console.error("Schema fetch failed", e);
        }
    }

    async function loadTableData() {
        if (!state.currentTable) return;

        // Build SQL
        let sql = `SELECT * FROM ${state.currentTable}`;
        
        // Add Filters
        if (state.filters.length > 0) {
            const conditions = state.filters.map(f => {
                // Safe-ish handling: Cast to VARCHAR for LIKE comparisons to be generic
                if (f.op === 'ILIKE') {
                    return `CAST("${f.col}" AS VARCHAR) ILIKE '%${f.val}%'`;
                }
                // Basic number handling (risky if val is not number, but this is admin tool)
                const val = isNaN(f.val) ? `'${f.val}'` : f.val;
                return `"${f.col}" ${f.op} ${val}`;
            });
            sql += ` WHERE ${conditions.join(' AND ')}`;
        }

        // Add Sort
        if (state.sortBy) {
            sql += ` ORDER BY "${state.sortBy.col}" ${state.sortBy.dir}`;
        }

        // Add Limit/Offset
        sql += ` LIMIT ${state.limit} OFFSET ${state.offset};`;

        // Execute
        try {
            els.expTableBody.innerHTML = '<tr><td colspan="100%">Loading...</td></tr>';
            const data = await runApi(sql);
            
            state.rows = data.rows || [];
            renderExplorerTable(data);
            updatePagination();
        } catch (err) {
            els.expTableBody.innerHTML = `<tr><td colspan="100%" class="text-danger">Error: ${err.message}</td></tr>`;
        }
    }

    function renderExplorerTable(data) {
        els.expTableHead.innerHTML = '';
        els.expTableBody.innerHTML = '';

        if (!data.rows || data.rows.length === 0) {
            els.expTableBody.innerHTML = '<tr><td colspan="100%">No records found</td></tr>';
            return;
        }

        const cols = data.columns;

        // Render Head with Sort Clicks
        const tr = document.createElement('tr');
        cols.forEach(colName => {
            const th = document.createElement('th');
            th.textContent = colName;
            // Sort Indicator
            if(state.sortBy && state.sortBy.col === colName) {
                th.textContent += state.sortBy.dir === 'ASC' ? ' ▲' : ' ▼';
            }
            th.onclick = () => handleSort(colName);
            tr.appendChild(th);
        });
        els.expTableHead.appendChild(tr);

        // Render Body
        data.rows.forEach((row, rowIdx) => {
            const tr = document.createElement('tr');
            tr.onclick = () => openRowModal(cols, row); // Row Details
            
            row.forEach(cell => {
                const td = document.createElement('td');
                if (cell === null) {
                    td.textContent = 'NULL';
                    td.style.color = '#666';
                } else if (typeof cell === 'object') {
                    td.textContent = JSON.stringify(cell).substring(0, 50) + '...';
                } else {
                    // Truncate long text
                    const txt = String(cell);
                    td.textContent = txt.length > 50 ? txt.substring(0, 50) + '...' : txt;
                }
                tr.appendChild(td);
            });
            els.expTableBody.appendChild(tr);
        });
    }

    function handleSort(colName) {
        if (state.sortBy && state.sortBy.col === colName) {
            // Toggle direction
            state.sortBy.dir = state.sortBy.dir === 'ASC' ? 'DESC' : 'ASC';
        } else {
            state.sortBy = { col: colName, dir: 'ASC' };
        }
        loadTableData();
    }

    function addFilter() {
        const col = els.filterCol.value;
        const op = els.filterOp.value;
        const val = els.filterVal.value.trim();

        if (!col || !val) return;

        state.filters.push({ col, op, val });
        els.filterVal.value = '';
        renderFilters();
        state.offset = 0; // reset page
        loadTableData();
    }

    function renderFilters() {
        els.activeFilters.innerHTML = '';
        state.filters.forEach((f, idx) => {
            const tag = document.createElement('span');
            tag.className = 'filter-tag';
            tag.innerHTML = `${f.col} ${f.op} "${f.val}" <span class="filter-remove">×</span>`;
            tag.querySelector('.filter-remove').onclick = () => {
                state.filters.splice(idx, 1);
                renderFilters();
                loadTableData();
            };
            els.activeFilters.appendChild(tag);
        });
    }

    function updatePagination() {
        const cnt = state.rows.length;
        els.expPageInfo.textContent = `Offset ${state.offset} - Showing ${cnt}`;
        
        els.expPrevBtn.disabled = state.offset === 0;
        // Naive check: if we got less rows than limit, we are at end
        els.expNextBtn.disabled = cnt < state.limit;
    }

    function openRowModal(cols, rowData) {
        els.modalBody.innerHTML = '';
        cols.forEach((col, idx) => {
            const div = document.createElement('div');
            div.className = 'detail-row';
            
            const key = document.createElement('div');
            key.className = 'detail-key';
            key.textContent = col;
            
            const val = document.createElement('div');
            val.className = 'detail-val';
            const d = rowData[idx];
            val.textContent = (d === null) ? 'NULL' : (typeof d === 'object' ? JSON.stringify(d, null, 2) : d);

            div.appendChild(key);
            div.appendChild(val);
            els.modalBody.appendChild(div);
        });
        els.modal.classList.remove('hidden');
    }

    function exportCSV() {
        if (!state.rows.length) return;
        
        // Simple CSV Generator
        const header = state.columns.map(c => c.name).join(',');
        const rows = state.rows.map(r => r.map(cell => {
            if (cell === null) return '';
            // Escape quotes
            return `"${String(cell).replace(/"/g, '""')}"`;
        }).join(',')).join('\n');
        
        const blob = new Blob([header + '\n' + rows], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${state.currentTable}_export.csv`;
        a.click();
    }

    // --- HELPER: API CALL ---
    async function runApi(sql) {
        const res = await fetch('/api/db/execute', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sql })
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'DB Error');
        return json;
    }

    // --- HELPER: CONSOLE EXECUTION (LEGACY SUPPORT) ---
    async function executeConsoleQuery(sqlOverride = null) {
        const sql = sqlOverride || els.sqlInput.value.trim();
        if(!sql) return;

        els.executeBtn.disabled = true;
        els.executeBtn.textContent = 'Running...';
        els.statusMsg.textContent = '';

        try {
            const data = await runApi(sql);
            els.statusMsg.textContent = `Success (${data.rows ? data.rows.length : 0} rows)`;
            els.statusMsg.className = 'status-msg success';
            renderConsoleTable(data);
            els.consoleResults.classList.remove('hidden');
        } catch (e) {
            els.statusMsg.textContent = e.message;
            els.statusMsg.className = 'status-msg error';
        } finally {
            els.executeBtn.disabled = false;
            els.executeBtn.textContent = 'Execute Query';
        }
    }

    function renderConsoleTable(data) {
        const thead = document.getElementById('consoleHead');
        const tbody = document.getElementById('consoleBody');
        thead.innerHTML = ''; tbody.innerHTML = '';
        
        if(data.columns) {
            const tr = document.createElement('tr');
            data.columns.forEach(c => {
                const th = document.createElement('th');
                th.textContent = c;
                tr.appendChild(th);
            });
            thead.appendChild(tr);
        }

        if(data.rows) {
            data.rows.forEach(r => {
                const tr = document.createElement('tr');
                r.forEach(c => {
                    const td = document.createElement('td');
                    td.textContent = c === null ? 'NULL' : c;
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
        }
    }
});