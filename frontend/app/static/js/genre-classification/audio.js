/**
 * Music Universe - Audio Module
 * 音频播放和可视化
 */

class AudioManager {
    constructor() {
        this.audioElement = document.getElementById('audio-element');
        this.playButton = document.getElementById('play-btn');
        this.visualizerContainer = document.getElementById('audio-visualizer');
        
        this.audioContext = null;
        this.analyser = null;
        this.source = null;
        this.dataArray = null;
        this.isPlaying = false;
        this.currentSongIndex = -1;
        
        // 创建可视化条
        this.createVisualizerBars();
        
        // 绑定事件
        this.bindEvents();
    }
    
    createVisualizerBars() {
        const barCount = 20;
        this.visualizerContainer.innerHTML = '';
        
        for (let i = 0; i < barCount; i++) {
            const bar = document.createElement('div');
            bar.className = 'visualizer-bar';
            bar.style.height = '3px';
            this.visualizerContainer.appendChild(bar);
        }
    }
    
    bindEvents() {
        this.playButton.addEventListener('click', () => this.togglePlay());
        
        this.audioElement.addEventListener('ended', () => {
            this.stop();
        });
        
        this.audioElement.addEventListener('error', (e) => {
            console.warn('Audio error:', e);
            this.stop();
        });
    }
    
    async initAudioContext() {
        if (this.audioContext) return;
        
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 64;
        
        this.source = this.audioContext.createMediaElementSource(this.audioElement);
        this.source.connect(this.analyser);
        this.analyser.connect(this.audioContext.destination);
        
        this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    }
    
    async play(url, songIndex) {
        try {
            // 初始化 AudioContext（需要用户交互后）
            await this.initAudioContext();
            
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }
            
            // 如果是不同的歌，重新加载
            if (songIndex !== this.currentSongIndex) {
                this.audioElement.src = url;
                this.currentSongIndex = songIndex;
            }
            
            await this.audioElement.play();
            this.isPlaying = true;
            this.playButton.classList.add('playing');
            
            // 开始可视化
            this.visualize();
            
        } catch (error) {
            console.warn('Could not play audio:', error);
            // 音频可能不存在，显示模拟可视化
            this.simulateVisualization();
        }
    }
    
    pause() {
        this.audioElement.pause();
        this.isPlaying = false;
        this.playButton.classList.remove('playing');
    }
    
    stop() {
        this.audioElement.pause();
        this.audioElement.currentTime = 0;
        this.isPlaying = false;
        this.playButton.classList.remove('playing');
        this.resetVisualizerBars();
    }
    
    togglePlay() {
        if (this.isPlaying) {
            this.pause();
        } else if (this.currentSongIndex >= 0) {
            this.play(this.audioElement.src, this.currentSongIndex);
        }
    }
    
    visualize() {
        if (!this.isPlaying) return;
        
        requestAnimationFrame(() => this.visualize());
        
        if (!this.analyser || !this.dataArray) return;
        
        this.analyser.getByteFrequencyData(this.dataArray);
        
        const bars = this.visualizerContainer.children;
        const barCount = bars.length;
        const step = Math.floor(this.dataArray.length / barCount);
        
        for (let i = 0; i < barCount; i++) {
            const value = this.dataArray[i * step] || 0;
            const height = Math.max(3, (value / 255) * 40);
            bars[i].style.height = `${height}px`;
        }
    }
    
    simulateVisualization() {
        // 模拟音频可视化（当没有实际音频时）
        const bars = this.visualizerContainer.children;
        
        const animate = () => {
            if (!this.isPlaying) {
                this.resetVisualizerBars();
                return;
            }
            
            for (let i = 0; i < bars.length; i++) {
                const height = Math.max(3, Math.random() * 35 + 5);
                bars[i].style.height = `${height}px`;
            }
            
            requestAnimationFrame(animate);
        };
        
        this.isPlaying = true;
        this.playButton.classList.add('playing');
        animate();
    }
    
    resetVisualizerBars() {
        const bars = this.visualizerContainer.children;
        for (let i = 0; i < bars.length; i++) {
            bars[i].style.height = '3px';
        }
    }
    
    /**
     * 获取当前音频强度 (0-1)，用于粒子脉动
     */
    getIntensity() {
        if (!this.isPlaying || !this.analyser || !this.dataArray) {
            return 0;
        }
        
        this.analyser.getByteFrequencyData(this.dataArray);
        
        // 计算平均强度
        let sum = 0;
        for (let i = 0; i < this.dataArray.length; i++) {
            sum += this.dataArray[i];
        }
        
        return (sum / this.dataArray.length) / 255;
    }
}

// 全局实例
let audioManager;

document.addEventListener('DOMContentLoaded', () => {
    audioManager = new AudioManager();
});
