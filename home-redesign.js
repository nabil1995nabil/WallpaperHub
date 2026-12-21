/* Home redesign: reveal-on-scroll for sections. Safe no-op if unsupported. */
(() => {
  'use strict';
  const targets = document.querySelectorAll(
    '.wall-section, .home-categories-block, .community-spotlight, .home-events-atlas, .categories-section, .community-creations-section'
  );
  if (!('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('rd-in');
        io.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.04 });
  targets.forEach((el) => { el.classList.add('rd-reveal'); io.observe(el); });
})();
