import { useEffect, useState } from 'react';

const ISLAND_ENABLED_KEY = 'scd:dynamic-island-enabled:v1';
const ISLAND_EVENT = 'scd:dynamic-island-changed';

export function readIslandEnabled(): boolean {
  try {
    return window.localStorage.getItem(ISLAND_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setIslandEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ISLAND_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(ISLAND_EVENT, { detail: enabled }));
}

export function useIslandEnabled(): boolean {
  const [enabled, setEnabled] = useState(readIslandEnabled);
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      setEnabled(typeof detail === 'boolean' ? detail : readIslandEnabled());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ISLAND_ENABLED_KEY) {
        setEnabled(readIslandEnabled());
      }
    };
    window.addEventListener(ISLAND_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ISLAND_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return enabled;
}
