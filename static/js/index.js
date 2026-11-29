window.HELP_IMPROVE_VIDEOJS = false;

// More Works Dropdown Functionality
function toggleMoreWorks() {
    const dropdown = document.getElementById('moreWorksDropdown');
    const button = document.querySelector('.more-works-btn');
    
    if (dropdown.classList.contains('show')) {
        dropdown.classList.remove('show');
        button.classList.remove('active');
    } else {
        dropdown.classList.add('show');
        button.classList.add('active');
    }
}

// Close dropdown when clicking outside
document.addEventListener('click', function(event) {
    const container = document.querySelector('.more-works-container');
    const dropdown = document.getElementById('moreWorksDropdown');
    const button = document.querySelector('.more-works-btn');
    
    if (container && !container.contains(event.target)) {
        dropdown.classList.remove('show');
        button.classList.remove('active');
    }
});

// Close dropdown on escape key
document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') {
        const dropdown = document.getElementById('moreWorksDropdown');
        const button = document.querySelector('.more-works-btn');
        dropdown.classList.remove('show');
        button.classList.remove('active');
    }
});

// Copy BibTeX to clipboard
function copyBibTeX() {
    const bibtexElement = document.getElementById('bibtex-code');
    const button = document.querySelector('.copy-bibtex-btn');
    const copyText = button.querySelector('.copy-text');
    
    if (bibtexElement) {
        navigator.clipboard.writeText(bibtexElement.textContent).then(function() {
            // Success feedback
            button.classList.add('copied');
            copyText.textContent = 'Cop';
            
            setTimeout(function() {
                button.classList.remove('copied');
                copyText.textContent = 'Copy';
            }, 2000);
        }).catch(function(err) {
            console.error('Failed to copy: ', err);
            // Fallback for older browsers
            const textArea = document.createElement('textarea');
            textArea.value = bibtexElement.textContent;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            
            button.classList.add('copied');
            copyText.textContent = 'Cop';
            setTimeout(function() {
                button.classList.remove('copied');
                copyText.textContent = 'Copy';
            }, 2000);
        });
    }
}

// Scroll to top functionality
function scrollToTop() {
    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });
}

// Show/hide scroll to top button
window.addEventListener('scroll', function() {
    const scrollButton = document.querySelector('.scroll-to-top');
    if (window.pageYOffset > 300) {
        scrollButton.classList.add('visible');
    } else {
        scrollButton.classList.remove('visible');
    }
});

// Mechanism tabs
function setupMechanismTabs() {
    const tabs = document.querySelectorAll('.mech-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => {
                t.classList.remove('is-active');
                t.setAttribute('aria-selected', 'false');
                const panel = document.getElementById(t.dataset.target);
                if (panel) panel.classList.remove('is-active');
            });
            tab.classList.add('is-active');
            tab.setAttribute('aria-selected', 'true');
            const panel = document.getElementById(tab.dataset.target);
            if (panel) panel.classList.add('is-active');
        });
    });
}

// Click-to-zoom lightbox for figures
function setupLightbox() {
    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    if (!lightbox || !lightboxImg) return;

    const close = () => {
        lightbox.classList.remove('is-open');
        lightbox.setAttribute('aria-hidden', 'true');
    };

    document.querySelectorAll('img.zoomable').forEach(img => {
        img.addEventListener('click', () => {
            lightboxImg.src = img.src;
            lightboxImg.alt = img.alt;
            lightbox.classList.add('is-open');
            lightbox.setAttribute('aria-hidden', 'false');
        });
    });

    lightbox.addEventListener('click', close);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') close();
    });
}

// Render LaTeX with KaTeX (macros mirror the paper's math_commands.tex)
function renderMath() {
    if (typeof renderMathInElement !== 'function') return;
    renderMathInElement(document.body, {
        delimiters: [
            { left: '\\[', right: '\\]', display: true },
            { left: '\\(', right: '\\)', display: false }
        ],
        macros: {
            '\\mA': '\\boldsymbol{A}',
            '\\mB': '\\boldsymbol{B}',
            '\\mG': '\\boldsymbol{G}',
            '\\mI': '\\boldsymbol{I}',
            '\\mK': '\\boldsymbol{K}',
            '\\mP': '\\boldsymbol{P}',
            '\\mQ': '\\boldsymbol{Q}',
            '\\mR': '\\boldsymbol{R}',
            '\\mS': '\\boldsymbol{S}',
            '\\mV': '\\boldsymbol{V}',
            '\\mW': '\\boldsymbol{W}',
            '\\mX': '\\boldsymbol{X}',
            '\\mY': '\\boldsymbol{Y}',
            '\\mLambda': '\\boldsymbol{\\Lambda}',
            '\\mZeros': '\\boldsymbol{0}',
            '\\vone': '\\boldsymbol{1}',
            '\\vv': '\\boldsymbol{v}',
            '\\vw': '\\boldsymbol{w}',
            '\\vx': '\\boldsymbol{x}',
            '\\A': '\\operatorname{A}',
            '\\SA': '\\operatorname{SA}',
            '\\LN': '\\operatorname{LN}'
        },
        throwOnError: false
    });
}

// Highlight the current section in the sticky nav
function setupTocHighlight() {
    const links = Array.from(document.querySelectorAll('.toc-nav a'));
    const sections = links
        .map(a => document.querySelector(a.getAttribute('href')))
        .filter(Boolean);
    if (!sections.length || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const id = '#' + entry.target.id;
                links.forEach(a => a.classList.toggle('is-current', a.getAttribute('href') === id));
            }
        });
    }, { rootMargin: '-40% 0px -55% 0px' });

    sections.forEach(s => observer.observe(s));
}

document.addEventListener('DOMContentLoaded', function() {
    setupMechanismTabs();
    setupLightbox();
    setupTocHighlight();
    renderMath();
});
