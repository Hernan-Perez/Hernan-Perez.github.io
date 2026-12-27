// Loops play only while visible, and never for people who ask for reduced motion.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const loops = document.querySelectorAll('video[data-loop]');
if (still) loops.forEach(v => { v.controls = !v.closest('a'); });
else {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) e.target.play().catch(() => {}); else e.target.pause();
  }), { threshold: .25 });
  loops.forEach(v => io.observe(v));
}

// YouTube loads only after a click.
document.querySelectorAll('button.yt').forEach(b => b.addEventListener('click', () => {
  const f = document.createElement('iframe');
  f.className = 'yt';
  f.src = `https://www.youtube-nocookie.com/embed/${b.dataset.id}?autoplay=1`;
  f.title = b.dataset.title;
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  f.allowFullscreen = true;
  b.replaceWith(f);
  f.focus();
}));

// Switching language keeps the reader at the same point of the page.
const KEY = 'lang-scroll';
document.querySelectorAll('.lang a').forEach(a => a.addEventListener('click', () => {
  try { sessionStorage.setItem(KEY, scrollY / document.documentElement.scrollHeight); } catch {}
}));
try {
  const at = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  if (at) scrollTo({ top: at * document.documentElement.scrollHeight, behavior: 'instant' });
} catch {}
