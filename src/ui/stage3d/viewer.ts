/** One guitar on a turntable. Draws only when something changes. */
import { ACESFilmicToneMapping, Color, DirectionalLight, Group, PerspectiveCamera, Scene, WebGLRenderer, type Texture } from 'three';
import { buildGuitar, type Built } from './guitars/build';
import type { GuitarChoice } from './guitars/models';
import { studio } from './light';
import { free } from './venue/batch';

const REST = { turn: 0.24, tilt: -0.1 };

export class Viewer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(22, 2, 0.05, 20);
  private readonly table = new Group();
  private readonly room: Texture;
  private built: Built | null = null;
  private turn = -0.5;
  private tilt = REST.tilt;
  private goal: number | null = null;
  private near = 0;
  private nearGoal = 0;
  private raf = 0;
  private last = 0;
  private readonly watch: ResizeObserver;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  frames = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.room = studio(this.renderer);
    this.scene.environment = this.room;
    const sun = new DirectionalLight('#fff2dd', 2.4);
    sun.position.set(-1.6, 2.6, 2);
    const back = new DirectionalLight(new Color('#a9c4ff'), 1.2);
    back.position.set(2, 1.5, -2.5);
    this.scene.add(sun, back, this.table);
    this.watch = new ResizeObserver(() => this.draw());
    this.watch.observe(canvas);
    canvas.addEventListener('pointerdown', this.grab);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
  }

  show(choice: GuitarChoice): void {
    const fresh = this.built?.model.id !== choice.model;
    const next = buildGuitar(choice, 1024);
    this.built?.dispose();
    this.table.clear();
    this.built = next;
    this.table.add(next.group);
    if (fresh) {
      // A new guitar turns into view.
      if (this.calm) this.turn = REST.turn;
      else {
        this.turn = REST.turn - 0.75;
        this.goal = REST.turn;
      }
      this.tilt = REST.tilt;
    }
    this.draw();
  }

  /** By this many radians, gently. */
  spin(by: number): void {
    const to = (this.goal ?? this.turn) + by;
    if (this.calm) this.turn = to;
    else this.goal = to;
    this.draw();
  }

  /** 0 shows the whole guitar, 1 the body up close. */
  zoom(near: number): void {
    this.nearGoal = Math.max(0, Math.min(1, near));
    if (this.calm) this.near = this.nearGoal;
    this.draw();
  }

  private readonly grab = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const { canvas } = this;
    canvas.setPointerCapture(e.pointerId);
    this.goal = null;
    let { clientX: x, clientY: y } = e;
    const move = (m: PointerEvent): void => {
      this.turn += (m.clientX - x) * 0.008;
      this.tilt = Math.max(-1.3, Math.min(1.3, this.tilt + (m.clientY - y) * 0.006));
      x = m.clientX;
      y = m.clientY;
      this.draw();
    };
    const drop = (): void => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', drop);
      canvas.removeEventListener('pointercancel', drop);
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
  };
  private readonly wheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoom(this.nearGoal - e.deltaY * 0.0015);
  };

  private draw(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame((now) => {
      this.raf = 0;
      const k = 1 - Math.exp(-Math.min(0.05, (now - this.last) / 1000) * 7);
      this.last = now;
      let more = false;
      if (this.goal !== null) {
        this.turn += (this.goal - this.turn) * k;
        if (Math.abs(this.goal - this.turn) < 0.002) this.goal = null;
        else more = true;
      }
      if (Math.abs(this.nearGoal - this.near) > 0.002) {
        this.near += (this.nearGoal - this.near) * k;
        more = true;
      }
      this.paint();
      if (more) this.draw();
    });
  }

  private paint(): void {
    const { canvas, built, camera, renderer, table } = this;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!built || w === 0 || h === 0) return;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    // From the strap button to the end of the headstock.
    const [x0, , bw] = built.shape.area;
    const left = x0 / 1000;
    const right = (built.model.scale + (built.model.head === 'none' ? 40 : 205)) / 1000;
    const middle = (left + right) / 2;
    const body = left + bw / 2000;
    built.group.position.set(-(middle + (body + 0.05 - middle) * this.near), 0, 0);
    // In a wide picture it lies, in a tall one it hangs from corner to corner: as large as it goes.
    const lean = camera.aspect > 1.9 ? 0.045 : Math.min(1.1, Math.atan(0.92 / camera.aspect));
    table.rotation.set(this.tilt, this.turn, lean, 'XYZ');
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const long = (right - left) / 2;
    const across = long * Math.cos(lean) + 0.13 * Math.sin(lean);
    const up = long * Math.sin(lean) + 0.19 * Math.cos(lean);
    const whole = Math.max(across / half / camera.aspect, up / half) * 1.06;
    const close = 0.225 / half;
    camera.position.set(0, 0, whole + (close - whole) * this.near + 0.05);
    renderer.render(this.scene, camera);
    this.frames++;
    canvas.dataset.frames = String(this.frames);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    this.canvas.removeEventListener('pointerdown', this.grab);
    this.canvas.removeEventListener('wheel', this.wheel);
    this.built?.dispose();
    free(this.scene);
    this.room.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
