// Custom Cursor Logic
class CustomCursor {
    constructor() {
        this.cursor = document.querySelector('.cursor');
        this.cursorNote = document.querySelector('.cursor-note');
        this.cursorPos = { x: 0, y: 0 };
        this.cursorNotePos = { x: 0, y: 0 };
        
        this.init();
    }

    init() {
        document.addEventListener('mousemove', (e) => {
            this.cursorPos.x = e.clientX;
            this.cursorPos.y = e.clientY;
            this.cursorNotePos.x = e.clientX;
            this.cursorNotePos.y = e.clientY;
        });

        // Animate cursor position using transform for performance
        const animateCursor = () => {
            this.cursor.style.transform = `translate(${this.cursorPos.x}px, ${this.cursorPos.y}px)`;
            this.cursorNote.style.transform = `translate(${this.cursorNotePos.x}px, ${this.cursorNotePos.y}px)`;
            requestAnimationFrame(animateCursor);
        };
        animateCursor();

        // Hover effects for general interactive elements
        const interactiveElements = document.querySelectorAll('h1, h2, .tag, .scroll-indicator');
        interactiveElements.forEach(el => {
            el.addEventListener('mouseenter', () => this.cursor.classList.add('active'));
            el.addEventListener('mouseleave', () => this.cursor.classList.remove('active'));
        });

        // Specific logic for visual areas to show/hide the note cursor
        const visualAreas = document.querySelectorAll('.visual-placeholder');
        visualAreas.forEach(el => {
            el.addEventListener('mouseenter', () => {
                this.cursor.classList.add('hidden');
                this.cursorNote.classList.add('visible');
            });
            el.addEventListener('mouseleave', () => {
                this.cursor.classList.remove('hidden');
                this.cursorNote.classList.remove('visible');
            });
        });
    }
}

// Initialize cursor when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        new CustomCursor();
    });
} else {
    new CustomCursor();
}