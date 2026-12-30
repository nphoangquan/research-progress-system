import { useEffect, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';

const DELAY = 300; // A quick answer needs no sign

/** A moving line under the top bar while anything is being fetched */
export default function BusyLine() {
  const isFetching = useIsFetching() > 0;
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    if (!isFetching) return setIsShown(false);
    const timer = setTimeout(() => setIsShown(true), DELAY);
    return () => clearTimeout(timer);
  }, [isFetching]);

  return isShown && <div aria-hidden className="busy" />;
}
