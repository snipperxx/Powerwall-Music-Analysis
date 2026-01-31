class IAMA {
    constructor() {
        this.lenis = null;
        this.init();
    }

    init() {
        // Only init smooth scroll if specifically required and libraries present.
        // Index page handles its own Lenis instance inline.
        // this.initSmoothScroll(); 

        this.setupEventListeners();
        this.initScrollEffects();
    }

    initSmoothScroll() {
        if (typeof Lenis === 'undefined') return;

        this.lenis = new Lenis({
            duration: 1.5, // Slightly smoother
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
            direction: 'vertical',
            gestureDirection: 'vertical',
            smooth: true,
            mouseMultiplier: 1,
            smoothTouch: false,
            touchMultiplier: 2,
        });

        // Main Animation Loop
        const raf = (time) => {
            this.lenis.raf(time);
            this.handleScrollAnimations(); // Custom check every frame
            requestAnimationFrame(raf);
        };
        requestAnimationFrame(raf);
    }

    // Logic to drive CSS transforms based on scroll position
    handleScrollAnimations() {
        const scrollY = window.scrollY;
        const viewportHeight = window.innerHeight;

        // 1. Hero Parallax
        const hero = document.querySelector('.hero');
        const heroText = document.querySelector('.hero-main-text');
        const heroBg = document.querySelector('.hero-bg-text');

        if (hero) {
            const progress = Math.min(1, scrollY / viewportHeight);
            heroText.style.transform = `translateY(${scrollY * 0.3}px) scale(${1 + progress * 0.2})`;
            heroText.style.opacity = 1 - progress * 1.5;
            heroBg.style.transform = `translate(-50%, -50%) scale(${1 + progress * 0.5})`;
        }

        // 2. Horizontal Scroll Section Logic
        const hWrapper = document.querySelector('.horizontal-section-wrapper');
        const hContainer = document.querySelector('.horizontal-container');

        if (hWrapper && hContainer && window.innerWidth > 768) {
            const rect = hWrapper.getBoundingClientRect();
            // Distance from top of viewport
            const offsetTop = rect.top;
            // Total scrollable distance (wrapper height - viewport height)
            const maxScroll = rect.height - viewportHeight;

            // If section is in view (roughly)
            if (offsetTop <= 0 && Math.abs(offsetTop) < maxScroll) {
                // Percentage scrolled within the wrapper
                const percentage = Math.abs(offsetTop) / maxScroll;
                // Move container left based on percentage
                // We want to move 2 full viewport widths (since it's 300vw wide)
                const moveAmount = percentage * (window.innerWidth * 2);
                hContainer.style.transform = `translateX(-${moveAmount}px)`;
            }
        }

        // 3. Clip Path Reveal Logic
        const clipSection = document.querySelector('.clip-feature');
        const clipBg = document.querySelector('.clip-bg');

        if (clipSection && clipBg) {
            const rect = clipSection.getBoundingClientRect();
            const progress = 1 - (rect.top / viewportHeight);

            if (progress > 0 && progress < 2) {
                // inset(top right bottom left)
                // We start at 10% and expand to 0% (full screen)
                const insetVal = Math.max(0, 20 - (progress * 20));
                clipBg.style.clipPath = `inset(${insetVal}% ${insetVal}% ${insetVal}% ${insetVal}%)`;
            }
        }

        // 4. Visual Parallax for Standard Elements
        document.querySelectorAll('[data-scroll-speed]').forEach(el => {
            const speed = parseFloat(el.dataset.scrollSpeed);
            const rect = el.parentElement.getBoundingClientRect();
            const distanceFromCenter = rect.top - (viewportHeight / 2);

            // Apply transform if in view
            if (rect.top < viewportHeight && rect.bottom > 0) {
                el.style.transform = `translateY(${distanceFromCenter * speed}px)`;
            }
        });
    }

    initScrollEffects() {
        // Observer for simple fade-ins
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-in-view');
                }
            });
        }, { threshold: 0.1 });

        document.querySelectorAll('.reveal-on-scroll, .h-panel h2, .feature-col h2').forEach(el => observer.observe(el));
    }

    setupEventListeners() {
        const scrollIndicator = document.querySelector('.scroll-indicator');
        if (scrollIndicator && this.lenis) {
            scrollIndicator.addEventListener('click', () => {
                this.lenis.scrollTo('#genre-classification');
            });
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new IAMA());
} else {
    new IAMA();
}