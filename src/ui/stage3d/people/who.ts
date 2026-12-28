/** The people of the band: names and looks only, no 3D code. */
export interface PersonInfo { id: string; name: string; about: string; hair: boolean; height: number }
export const PEOPLE: readonly PersonInfo[] = [
  { id: 'kai', name: 'Kai', about: 'Long dark hair, black T-shirt, jeans', hair: true, height: 1.82 },
  { id: 'mara', name: 'Mara', about: 'Grey printed T-shirt, ripped jeans', hair: true, height: 1.73 },
  { id: 'theo', name: 'Theo', about: 'Denim jacket, short hair', hair: false, height: 1.81 },
  { id: 'robin', name: 'Robin', about: 'Short blond hair, vest, jeans', hair: true, height: 1.75 },
  { id: 'luca', name: 'Luca', about: 'Red henley shirt, jeans', hair: true, height: 1.83 },
  { id: 'dre', name: 'Dre', about: 'Black jacket, big curls', hair: true, height: 1.87 },
  { id: 'finn', name: 'Finn', about: 'Dark shirt, jeans', hair: false, height: 1.8 },
  { id: 'zoe', name: 'Zoe', about: 'Curly hair, short dress', hair: true, height: 1.79 },
];
/** Who you can be on stage. The others stay in the band. */
export const PLAYERS = ['kai', 'mara', 'theo', 'robin'] as const;
export const personOf = (id: string): PersonInfo => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];
