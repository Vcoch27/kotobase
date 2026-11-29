'use client';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

const STORAGE_KEY = 'kotobase_hide_furigana';
const CHANGE_EVENT = 'kotobase:furigana-change';

function readHiddenPreference() {
  try { return localStorage.getItem(STORAGE_KEY) === 'true'; }
  catch { return false; }
}

function setHiddenPreference(hidden: boolean) {
  document.documentElement.dataset.furiganaHidden = String(hidden);
  try { localStorage.setItem(STORAGE_KEY, String(hidden)); } catch { /* storage may be unavailable */ }
  window.dispatchEvent(new CustomEvent<boolean>(CHANGE_EVENT, { detail: hidden }));
}

/** Keep page controls consistent with the site-wide keyboard shortcut and CSS. */
export function useFuriganaVisibility() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(!readHiddenPreference());
    const onChange = (event: Event) => setVisible(!(event as CustomEvent<boolean>).detail);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);
  const setVisibility = useCallback((value: boolean) => {
    setHiddenPreference(!value);
  }, []);
  return [visible, setVisibility] as const;
}

export function GlobalFuriganaShortcut() {
  useEffect(() => {
    setHiddenPreference(readHiddenPreference());

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || !event.altKey || !event.shiftKey || event.code !== 'KeyF') return;
      event.preventDefault();
      const hidden = document.documentElement.dataset.furiganaHidden !== 'true';
      setHiddenPreference(hidden);
      toast(hidden ? 'Đã ẩn furigana · Alt + Shift + F để hiện lại' : 'Đã hiện furigana');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
  return null;
}
