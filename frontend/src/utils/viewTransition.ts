import { flushSync } from 'react-dom';
import type { NavigateFunction } from 'react-router-dom';

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Opens a page whose track is already on this one: the track moves there instead of being redrawn */
export const openWithTransition = (navigate: NavigateFunction, path: string) => {
  if (!document.startViewTransition || isStill()) return navigate(path);

  const open = async () => {
    flushSync(() => void navigate(path));
    // The page is held still until this ends: wait for the new one, but never for long
    for (let waited = 0; waited < 300 && !document.querySelector('.track-big'); waited += 10) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    window.scrollTo(0, 0);
  };
  document.startViewTransition(open).ready.catch(() => {}); // Skipped, for example in a hidden tab
};
