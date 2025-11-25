document.addEventListener('DOMContentLoaded', () => {
    // --- GLOBAL STATE ---
    const state = {
        currentTable: null,
        columns: [], // [{name: 'id', type: 'INTEGER'}, ...]
        rows: [],
        totalRows: 0,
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

        // Pagination Elements
        paginationControls: document.getElementById('paginationControls'),
        expPageInfo: document.getElementById('explorerPageInfo'),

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
        if (state.offset >= state.limit) {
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
        if (!state.currentTable) return;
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
        if (e.target === els.modal) els.modal.classList.add('hidden');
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
        if (event && event.target) event.target.classList.add('active');

        // Reset State
        state.currentTable = tableName;
        state.offset = 0;
        state.totalRows = 0; // Reset count on table switch
        state.sortBy = null;
        state.filters = [];
        state.rows = [];

        els.activeTableName.textContent = tableName;
        els.filterContainer.classList.remove('disabled');
        renderFilters();

        await fetchSchema(tableName);
        await loadTableData(true);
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

    async function loadTableData(shouldRefreshCount = false) {
        if (!state.currentTable) return;

        els.expTableBody.innerHTML = '<tr><td colspan="100%">Loading...</td></tr>';

        // 1. Build Where Clause
        let whereClause = "";
        if (state.filters.length > 0) {
            const conditions = state.filters.map(f => {
                if (f.op === 'ILIKE') return `CAST("${f.col}" AS VARCHAR) ILIKE '%${f.val}%'`;
                const val = isNaN(f.val) ? `'${f.val}'` : f.val;
                return `"${f.col}" ${f.op} ${val}`;
            });
            whereClause = `WHERE ${conditions.join(' AND ')}`;
        }

        try {
            // 2. Fetch Total Count (Only if necessary)
            // We run this parallel to the main query if needed, or skip if we already know it
            if (shouldRefreshCount || state.totalRows === 0) {
                const countSql = `SELECT COUNT(*) as c FROM ${state.currentTable} ${whereClause}`;
                runApi(countSql).then(res => {
                    if (res.rows && res.rows[0]) {
                        state.totalRows = parseInt(res.rows[0][0]);
                        renderPagination(); // Re-render pagination once count arrives
                    }
                });
            }

            // 3. Build Data Query
            let sql = `SELECT * FROM ${state.currentTable} ${whereClause}`;
            if (state.sortBy) {
                sql += ` ORDER BY "${state.sortBy.col}" ${state.sortBy.dir}`;
            }
            sql += ` LIMIT ${state.limit} OFFSET ${state.offset};`;

            // 4. Execute Data Query
            const data = await runApi(sql);

            state.rows = data.rows || [];
            renderExplorerTable(data);

            // Render pagination immediately (might use old count temporarily until count query returns)
            renderPagination();

        } catch (err) {
            els.expTableBody.innerHTML = `<tr><td colspan="100%" class="text-danger">Error: ${err.message}</td></tr>`;
        }
    }

    function renderPagination() {
        els.paginationControls.innerHTML = '';

        const total = state.totalRows;
        const limit = state.limit;
        const currentOffset = state.offset;

        // Calculate Pages
        const totalPages = Math.ceil(total / limit);
        const currentPage = Math.floor(currentOffset / limit) + 1;

        els.expPageInfo.textContent = `Page ${currentPage} of ${totalPages || 1} (${total} rows)`;

        if (totalPages <= 1) return; // No pagination needed

        // Helper to create buttons
        const createBtn = (text, pageNum, isActive = false, isDisabled = false) => {
            const btn = document.createElement('button');
            btn.className = `page-btn ${isActive ? 'active' : ''}`;
            btn.textContent = text;
            btn.disabled = isDisabled;
            if (!isDisabled && !isActive) {
                btn.onclick = () => goToPage(pageNum);
            }
            els.paginationControls.appendChild(btn);
        };

        const createDots = () => {
            const span = document.createElement('span');
            span.className = 'page-dots';
            span.textContent = '...';
            els.paginationControls.appendChild(span);
        };

        // 1. Previous Button
        createBtn('Prev', currentPage - 1, false, currentPage === 1);

        // 2. Page Numbers Logic
        // We want: [1] ... [current-2] [current-1] [current] [current+1] [current+2] ... [last]

        const siblingCount = 2; // How many neighbors on each side
        const totalNumbers = siblingCount * 2 + 5; // Total buttons to show ideally (1 + ... + 2 + current + 2 + ... + last)

        // Case 1: Total pages is small, show all
        if (totalPages <= totalNumbers) {
            for (let i = 1; i <= totalPages; i++) {
                createBtn(i, i, i === currentPage);
            }
        } else {
            // Case 2: Complex Range
            const leftSiblingIndex = Math.max(currentPage - siblingCount, 1);
            const rightSiblingIndex = Math.min(currentPage + siblingCount, totalPages);

            const showLeftDots = leftSiblingIndex > 2;
            const showRightDots = rightSiblingIndex < totalPages - 1;

            // Always show First Page
            createBtn(1, 1, 1 === currentPage);

            if (showLeftDots) createDots();

            // Sibling Range
            // Adjust loop to avoid duplicating 1 or Last
            let start = showLeftDots ? leftSiblingIndex : 2;
            let end = showRightDots ? rightSiblingIndex : totalPages - 1;

            for (let i = start; i <= end; i++) {
                createBtn(i, i, i === currentPage);
            }

            if (showRightDots) createDots();

            // Always show Last Page
            createBtn(totalPages, totalPages, totalPages === currentPage);
        }

        // 3. Next Button
        createBtn('Next', currentPage + 1, false, currentPage === totalPages);
    }

    function goToPage(pageNum) {
        state.offset = (pageNum - 1) * state.limit;
        // false here because we don't need to recalc Total Count when just changing pages
        loadTableData(false);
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
            if (state.sortBy && state.sortBy.col === colName) {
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
        loadTableData(true);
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
        if (!sql) return;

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

        if (data.columns) {
            const tr = document.createElement('tr');
            data.columns.forEach(c => {
                const th = document.createElement('th');
                th.textContent = c;
                tr.appendChild(th);
            });
            thead.appendChild(tr);
        }

        if (data.rows) {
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