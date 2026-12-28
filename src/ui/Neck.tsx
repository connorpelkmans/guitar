import { useEffect, useRef, type ReactNode } from 'react';

/** Six strings across the welcome screen. Sweep the pointer over them and they swing; just for show, no sound. */
export function Neck(): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = getComputedStyle(c);
    const v = (n: string): string => css.getPropertyValue(n).trim();
    const [bg, well, line, cream, pilot] = ['--bg', '--well', '--line', '--cream', '--pilot'].map(v);
    /** Swing of each string, and where it was touched (0 to 1). */
    const swing = Array.from({ length: 6 }, () => ({ size: 0, at: 0.5, since: 0 }));
    let raf = 0;
    let lastY: number | null = null;
    /** The nut lines up with the left edge of the text above. */
    const left = (): number => c.getBoundingClientRect().left + (document.querySelector('.welcome h1')?.getBoundingClientRect().left ?? 40);
    const yOf = (s: number, h: number): number => h * (0.14 + (0.72 * s) / 5);

    const draw = (now: number): void => {
      raf = 0;
      const dpr = Math.min(2, devicePixelRatio);
      const w = Math.round(c.clientWidth * dpr);
      const h = Math.round(c.clientHeight * dpr);
      if (w === 0 || h === 0) return;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const g = c.getContext('2d')!;
      g.fillStyle = well;
      g.fillRect(0, 0, w, h);
      // Frets sit closer together up the neck, as on the real thing.
      const nut = left() * dpr + 5 * dpr;
      const wire = (n: number): number => nut + w * 1.75 * (1 - Math.pow(2, -n / 12));
      g.fillStyle = line;
      for (let n = 1; wire(n) < w; n++) g.fillRect(wire(n), 0, 2 * dpr, h);
      g.fillStyle = cream;
      g.globalAlpha = 0.1;
      for (const n of [3, 5, 7, 9, 12]) {
        const x = (wire(n - 1) + wire(n)) / 2;
        for (const y of n === 12 ? [0.32, 0.68] : [0.5]) {
          g.beginPath();
          g.arc(x, h * y, h * 0.05, 0, 7);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      g.fillRect(wire(0) - 5 * dpr, 0, 5 * dpr, h);
      g.fillStyle = bg;
      g.fillRect(0, 0, wire(0) - 5 * dpr, h);

      let alive = false;
      // High e on top, as the player sees it.
      for (let s = 0; s < 6; s++) {
        const { size, at, since } = swing[s];
        const t = (now - since) / 1000;
        const a = size * Math.exp(-t * (0.9 + (5 - s) * 0.22));
        const y = yOf(s, h);
        if (a > 0.004) alive = true;
        const bend = Math.sin(t * (46 - s * 4)) * a * h * 0.045;
        g.lineWidth = (1.6 + s * 0.85) * dpr;
        const path = (): void => {
          g.beginPath();
          for (let i = 0; i <= 80; i++) {
            const u = i / 80;
            const near = u < at ? u / at : (1 - u) / (1 - at);
            // It starts as the corner made by the pick and rounds off.
            const shape = near + (Math.sin(Math.PI * u) - near) * Math.min(1, t * 3);
            g.lineTo(u * w, y + bend * shape);
          }
          g.stroke();
        };
        g.strokeStyle = cream;
        g.globalAlpha = 0.72;
        path();
        g.strokeStyle = pilot;
        g.globalAlpha = Math.min(1, a * 1.4);
        path();
        g.globalAlpha = 1;
      }
      raf = alive ? requestAnimationFrame(draw) : 0;
    };
    const wake = (): void => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const pluck = (s: number, at: number, size: number): void => {
      if (calm) return;
      swing[s] = { size, at: Math.max(0.08, Math.min(0.92, at)), since: performance.now() };
      wake();
    };
    const move = (e: PointerEvent): void => {
      const box = c.getBoundingClientRect();
      const y = e.clientY - box.top;
      if (lastY !== null) {
        for (let s = 0; s < 6; s++) {
          const line = yOf(s, box.height);
          if ((lastY - line) * (y - line) <= 0 && lastY !== y) pluck(s, (e.clientX - box.left) / box.width, Math.min(1, 0.35 + Math.abs(y - lastY) / 60));
        }
      }
      lastY = y;
    };
    const leave = (): void => void (lastY = null);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerleave', leave);
    const size = new ResizeObserver(wake);
    size.observe(c);
    // One slow strum to say hello.
    const timers = calm ? [] : [5, 4, 3, 2, 1, 0].map((s, i) => setTimeout(() => pluck(s, 0.72, 0.8), 500 + i * 70));
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      size.disconnect();
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerleave', leave);
    };
  }, []);
  return <div className="neck" aria-hidden><canvas ref={canvas} /></div>;
}
