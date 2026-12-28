/** Rooms that are only seen as reflections: they give lacquer and metal something to mirror. */
import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, type Texture, type WebGLRenderer } from 'three';

interface Panel { at: [number, number, number]; size: [number, number]; color: string; power: number }

function room(renderer: WebGLRenderer, wall: string, floor: string, panels: Panel[]): Texture {
  const scene = new Scene();
  const box = new BoxGeometry(1, 1, 1);
  const walls = new Mesh(box, new MeshBasicMaterial({ color: wall, side: BackSide }));
  walls.scale.set(12, 7, 12);
  const ground = new Mesh(box, new MeshBasicMaterial({ color: floor }));
  ground.scale.set(12, 0.1, 12);
  ground.position.y = -2.4;
  scene.add(walls, ground);
  for (const p of panels) {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(p.color).multiplyScalar(p.power) }));
    m.position.set(...p.at);
    m.scale.set(p.size[0], p.size[1], 0.05);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }
  const maker = new PMREMGenerator(renderer);
  const texture = maker.fromScene(scene, 0.025).texture;
  maker.dispose();
  scene.traverse((o) => { if (o instanceof Mesh) (o.material as MeshBasicMaterial).dispose(); });
  box.dispose();
  return texture;
}

/** A photo studio: long soft boxes above and beside, dark behind the camera. */
export const studio = (renderer: WebGLRenderer): Texture => room(renderer, '#1a1b1e', '#26241f', [
  { at: [-1.5, 3.2, 2.2], size: [5.5, 0.9], color: '#fff6ea', power: 9 },
  { at: [-4.6, 0.6, 2.2], size: [0.7, 3.6], color: '#eef3ff', power: 6 },
  { at: [4.8, 0.8, 1.2], size: [0.7, 3.4], color: '#fff0dc', power: 5 },
  { at: [0.5, -2.1, 3.6], size: [4.5, 0.5], color: '#dfe6f2', power: 1.6 },
  { at: [0, 2.6, -4], size: [6, 0.8], color: '#dbe6ff', power: 3 },
  // Pale cloths behind the camera: chrome facing us shows them, lacquer hardly does.
  { at: [-2.2, 0.9, 5], size: [2.6, 3], color: '#e9edf2', power: 0.95 },
  { at: [1.2, 0.4, 5.2], size: [2.4, 2.4], color: '#e6e2da', power: 0.5 },
  { at: [3.6, 1.2, 4.4], size: [1.4, 3], color: '#f3ece0', power: 1.1 },
]);

/** A dark club with rows of lamps. */
export const club = (renderer: WebGLRenderer): Texture => room(renderer, '#0e0d10', '#17120e', [
  { at: [-2.4, 3, 1.6], size: [0.9, 0.5], color: '#ffd9a8', power: 30 },
  { at: [0, 3.1, 2.4], size: [0.9, 0.5], color: '#fff0da', power: 34 },
  { at: [2.4, 3, 1.6], size: [0.9, 0.5], color: '#ffd9a8', power: 30 },
  { at: [-3.4, 2.4, -3], size: [0.8, 0.5], color: '#6f9bff', power: 26 },
  { at: [3.4, 2.4, -3], size: [0.8, 0.5], color: '#ff8a5c', power: 24 },
  { at: [0, 0.4, 5.4], size: [7, 0.7], color: '#51607e', power: 1.6 },
  { at: [-1.6, 1.6, 5], size: [3, 1.6], color: '#c9b79c', power: 0.8 },
  { at: [2.2, 1.2, 5], size: [2, 2], color: '#8d97ad', power: 0.6 },
]);
