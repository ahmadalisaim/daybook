import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { native } from './notes';
export function useTheme() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem('daybook-theme', dark ? 'dark' : 'light');
    } catch {
      /* Appearance still works if preference storage is unavailable. */
    }
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#1d241e' : '#faf9f5');
    if (native)
      void invoke('set_app_theme', { dark }).catch((error) =>
        console.error('Native appearance:', error),
      );
  }, [dark]);
  return { dark, toggleTheme: () => setDark((value) => !value) };
}
