import { useEffect, useRef } from 'react';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Flowing light ribbons behind the hero. */
export function Aurora() {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d');
    let raf, mx = 0.5;
    const move = (e) => { mx = e.clientX / innerWidth; };
    const draw = (t) => {
      const w = (c.width = c.clientWidth / 2), h = (c.height = c.clientHeight / 2);
      g.globalCompositeOperation = 'lighter';
      ['255,122,61', '111,76,255', '0,196,170'].forEach((rgb, i) => {
        for (let k = 0; k < 14; k++) {
          g.beginPath();
          for (let x = 0; x <= w; x += 8) {
            const y = h * (0.35 + i * 0.17) + Math.sin(x / (90 + i * 30) + t / (1400 + i * 500) + k * 0.12 + mx * 2) * h * 0.14 + k * 3;
            x ? g.lineTo(x, y) : g.moveTo(x, y);
          }
          g.strokeStyle = `rgba(${rgb},${0.07 - k * 0.004})`; g.lineWidth = 2; g.stroke();
        }
      });
      if (!still()) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    addEventListener('pointermove', move);
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', move); };
  }, []);
  return <canvas ref={ref} className="aurora" aria-hidden="true" />;
}

/** Fades and lifts children in on scroll. */
export function Reveal({ children, className = '', delay = 0 }) {
  const ref = useRef(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { ref.current.classList.add('in'); io.disconnect(); } }, { threshold: 0.08 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

export const tilt = {
  onPointerMove: (e) => {
    if (still() || e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    e.currentTarget.style.cssText = `--mx:${x * 100}%;--my:${y * 100}%;transform:perspective(900px) rotateX(${(0.5 - y) * 7}deg) rotateY(${(x - 0.5) * 9}deg) translateY(-4px)`;
  },
  onPointerLeave: (e) => { e.currentTarget.style.cssText = ''; },
};
