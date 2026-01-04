/**
 * Music Universe - UI Utilities
 * 加载状态、通知等 UI 辅助功能
 */

class UIManager {
    constructor() {
        this.loadingScreen = document.getElementById('loading-screen');
        this.loadProgress = document.getElementById('load-progress');
        this.loadCount = document.getElementById('load-count');
        this.loaderStatus = document.querySelector('.loader-status');
    }
    
    /**
     * 更新加载进度
     */
    updateLoadProgress(percent, message = null) {
        if (this.loadProgress) {
            this.loadProgress.style.width = `${percent}%`;
        }
        
        if (message && this.loaderStatus) {
            this.loaderStatus.textContent = message;
        }
    }
    
    /**
     * 更新加载计数
     */
    updateLoadCount(loaded, total) {
        if (this.loadCount) {
            this.loadCount.textContent = `${formatNumber(loaded)} / ${formatNumber(total)} songs`;
        }
    }
    
    /**
     * 隐藏加载屏幕
     */
    hideLoadingScreen() {
        if (this.loadingScreen) {
            this.loadingScreen.classList.add('hidden');
        }
    }
    
    /**
     * 显示加载屏幕
     */
    showLoadingScreen() {
        if (this.loadingScreen) {
            this.loadingScreen.classList.remove('hidden');
        }
    }
    
    /**
     * 显示临时通知
     */
    showNotification(message, duration = 3000) {
        // 移除现有通知
        const existing = document.querySelector('.notification');
        if (existing) {
            existing.remove();
        }
        
        const notification = document.createElement('div');
        notification.className = 'notification';
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(0, 212, 255, 0.9);
            color: #000;
            padding: 12px 24px;
            border-radius: 8px;
            font-size: 0.9rem;
            font-weight: 600;
            z-index: 9999;
            animation: slideDown 0.3s ease;
        `;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.animation = 'slideUp 0.3s ease forwards';
            setTimeout(() => notification.remove(), 300);
        }, duration);
    }
    
    /**
     * 显示错误
     */
    showError(message) {
        console.error(message);
        
        if (this.loaderStatus) {
            this.loaderStatus.textContent = `Error: ${message}`;
            this.loaderStatus.style.color = '#F94144';
        }
    }
}

// 添加动画样式
const style = document.createElement('style');
style.textContent = `
    @keyframes slideDown {
        from { opacity: 0; transform: translateX(-50%) translateY(-20px); }
        to { opacity: 1; transform: translateX(-50%) translateY(0); }
    }
    @keyframes slideUp {
        from { opacity: 1; transform: translateX(-50%) translateY(0); }
        to { opacity: 0; transform: translateX(-50%) translateY(-20px); }
    }
`;
document.head.appendChild(style);

// 全局实例
let uiManager;
