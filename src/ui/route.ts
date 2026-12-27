import { useSyncExternalStore } from 'react';

export function go(path: string): void {
  if (location.hash === `#${path}`) return;
  location.hash = path;
  scrollTo(0, 0);
}

export function useRoute(): string[] {
  const hash = useSyncExternalStore(
    (l) => {
      addEventListener('hashchange', l);
      return () => removeEventListener('hashchange', l);
    },
    () => location.hash,
  );
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}
