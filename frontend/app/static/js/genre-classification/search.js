/**
 * Music Universe - Search Module
 * 歌曲标题搜索
 */

class SearchManager {
    constructor(universe, controlsManager) {
        this.universe = universe;
        this.controlsManager = controlsManager;
        
        this.searchInput = document.getElementById('search-input');
        this.searchResults = document.getElementById('search-results');
        
        this.debounceTimer = null;
        this.searchIndex = [];  // 预处理的搜索索引
        
        this.bindEvents();
    }
    
    /**
     * 建立搜索索引
     */
    buildIndex(songs) {
        this.searchIndex = songs.map((song, index) => ({
            index,
            title: song.title || '',
            titleLower: (song.title || '').toLowerCase(),
            genre: song.predicted_genre,
            year: song.year
        }));
    }
    
    bindEvents() {
        // 输入事件（防抖）
        this.searchInput.addEventListener('input', (e) => {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = setTimeout(() => {
                this.search(e.target.value);
            }, CONFIG.SEARCH.DEBOUNCE_MS);
        });
        
        // 聚焦时显示结果
        this.searchInput.addEventListener('focus', () => {
            if (this.searchInput.value.trim()) {
                this.search(this.searchInput.value);
            }
        });
        
        // 点击外部隐藏结果
        document.addEventListener('click', (e) => {
            if (!this.searchInput.contains(e.target) && !this.searchResults.contains(e.target)) {
                this.hideResults();
            }
        });
        
        // 键盘导航
        this.searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.hideResults();
                this.searchInput.blur();
            } else if (e.key === 'Enter') {
                const firstResult = this.searchResults.querySelector('.search-result-item');
                if (firstResult) {
                    firstResult.click();
                }
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                this.navigateResults(e.key === 'ArrowDown' ? 1 : -1);
            }
        });
    }
    
    /**
     * 执行搜索
     */
    search(query) {
        const trimmed = query.trim().toLowerCase();
        
        if (!trimmed) {
            this.hideResults();
            return;
        }
        
        // 搜索匹配
        const matches = [];
        const queryWords = trimmed.split(/\s+/);
        
        for (const item of this.searchIndex) {
            // 检查所有查询词都在标题中
            const allMatch = queryWords.every(word => item.titleLower.includes(word));
            
            if (allMatch) {
                // 计算匹配度分数
                let score = 0;
                
                // 精确匹配加分
                if (item.titleLower === trimmed) {
                    score += 1000;
                }
                // 开头匹配加分
                if (item.titleLower.startsWith(trimmed)) {
                    score += 500;
                }
                // 包含完整词组加分
                if (item.titleLower.includes(trimmed)) {
                    score += 100;
                }
                // 标题越短越好（更精确的匹配）
                score -= item.title.length;
                
                matches.push({ ...item, score });
            }
            
            if (matches.length >= CONFIG.SEARCH.MAX_RESULTS * 2) {
                break; // 早停优化
            }
        }
        
        // 按分数排序
        matches.sort((a, b) => b.score - a.score);
        
        // 显示结果
        this.showResults(matches.slice(0, CONFIG.SEARCH.MAX_RESULTS), query);
    }
    
    /**
     * 显示搜索结果
     */
    showResults(results, query) {
        if (results.length === 0) {
            this.searchResults.innerHTML = `
                <div class="search-result-item" style="opacity: 0.5; cursor: default;">
                    No results found for "${query}"
                </div>
            `;
            this.searchResults.classList.remove('hidden');
            return;
        }
        
        this.searchResults.innerHTML = results.map((item, i) => `
            <div class="search-result-item" data-index="${item.index}" data-result-index="${i}">
                <div class="search-result-title">${this.highlightMatch(item.title, query)}</div>
                <div class="search-result-meta">
                    <span style="color: ${getGenreColor(item.genre)}">${item.genre}</span>
                    ${item.year > 0 ? ` • ${item.year}` : ''}
                </div>
            </div>
        `).join('');
        
        // 绑定点击事件
        this.searchResults.querySelectorAll('.search-result-item').forEach(item => {
            const index = parseInt(item.dataset.index);
            if (!isNaN(index)) {
                item.addEventListener('click', () => {
                    this.selectResult(index);
                });
            }
        });
        
        this.searchResults.classList.remove('hidden');
        this.currentResultIndex = -1;
    }
    
    /**
     * 高亮匹配文本
     */
    highlightMatch(text, query) {
        if (!query) return text;
        
        const words = query.toLowerCase().split(/\s+/);
        let result = text;
        
        words.forEach(word => {
            if (word) {
                const regex = new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
                result = result.replace(regex, '<strong style="color: var(--accent)">$1</strong>');
            }
        });
        
        return result;
    }
    
    /**
     * 选择搜索结果
     */
    selectResult(songIndex) {
        this.hideResults();
        
        const song = this.universe.songs[songIndex];
        if (song) {
            this.searchInput.value = song.title;
        }
        
        this.controlsManager.navigateToSong(songIndex);
    }
    
    /**
     * 键盘导航结果
     */
    navigateResults(direction) {
        const items = this.searchResults.querySelectorAll('.search-result-item[data-index]');
        if (items.length === 0) return;
        
        // 移除当前高亮
        items.forEach(item => item.style.backgroundColor = '');
        
        // 计算新索引
        this.currentResultIndex = this.currentResultIndex || 0;
        this.currentResultIndex += direction;
        
        if (this.currentResultIndex < 0) {
            this.currentResultIndex = items.length - 1;
        } else if (this.currentResultIndex >= items.length) {
            this.currentResultIndex = 0;
        }
        
        // 高亮当前项
        const currentItem = items[this.currentResultIndex];
        currentItem.style.backgroundColor = 'rgba(0, 212, 255, 0.2)';
        currentItem.scrollIntoView({ block: 'nearest' });
        
        // Enter 键选择
        this.searchInput.onkeydown = (e) => {
            if (e.key === 'Enter') {
                const index = parseInt(currentItem.dataset.index);
                if (!isNaN(index)) {
                    this.selectResult(index);
                }
            }
        };
    }
    
    hideResults() {
        this.searchResults.classList.add('hidden');
        this.currentResultIndex = -1;
    }
    
    /**
     * 清空搜索
     */
    clear() {
        this.searchInput.value = '';
        this.hideResults();
    }
}

// 全局实例
let searchManager;
