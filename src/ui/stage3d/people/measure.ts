/** Finds the surface of a person's clothes, so guitars and straps lie on it and not in it. */
export interface Torso { front(x: number, y: number): number; back(x: number, y: number): number; shoulder(x: number): number }

export function measure(position: ArrayLike<number>): Torso {
  const points: number[] = [];
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
    if (Math.abs(x) < 0.21 && y > 0.75 && y < 1.62) points.push(x, y, z);
  }
  const edge = (x: number, y: number, sign: 1 | -1): number => {
    let best = -9;
    for (let i = 0; i < points.length; i += 3) if (Math.hypot(points[i] - x, points[i + 1] - y) < 0.045) best = Math.max(best, points[i + 2] * sign);
    return best < -1 ? 0.12 * sign : best * sign;
  };
  return {
    front: (x, y) => edge(x, y, 1),
    back: (x, y) => edge(x, y, -1),
    shoulder: (x) => {
      let best = 0;
      for (let i = 0; i < points.length; i += 3) if (Math.abs(points[i] - x) < 0.02 && Math.abs(points[i + 2]) < 0.05) best = Math.max(best, points[i + 1]);
      return best || 1.48;
    },
  };
}
