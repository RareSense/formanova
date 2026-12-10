/**
 * The call's language, shared by the sales call and Improve My CAD: the list
 * Ruby speaks and the one picked (the browser's by default).
 */
import { useEffect, useRef, useState } from 'react';
import { getLanguages, type CallLanguage } from './sales-call-api';

/** The language a call starts in: the browser's when Ruby speaks it, else English. */
export function pickDefaultLanguage(languages: CallLanguage[], browserLang?: string): string {
  const base = (browserLang || '').toLowerCase().split('-')[0];
  const match = languages.find((l) => l.code.toLowerCase() === base);
  if (match) return match.code;
  return languages.find((l) => l.code === 'en')?.code ?? languages[0]?.code ?? 'en';
}

/**
 * Ruby's languages, loaded each time `open` turns true, and the one picked. The
 * browser's language is picked by default; a pick the user made is never replaced.
 */
export function useCallLanguages(open: boolean, fallback: CallLanguage[]) {
  const [languages, setLanguages] = useState<CallLanguage[]>(fallback);
  const [language, setPicked] = useState(() => pickDefaultLanguage(fallback, navigator.language));
  const touched = useRef(false);
  const fallbackRef = useRef(fallback);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getLanguages()
      .then((list) => {
        if (cancelled || !list.length) return;
        setLanguages(list);
        if (!touched.current) setPicked(pickDefaultLanguage(list, navigator.language));
      })
      .catch(() => {
        if (!cancelled && !touched.current) setPicked(pickDefaultLanguage(fallbackRef.current, navigator.language));
      });
    return () => { cancelled = true; };
  }, [open]);
  const setLanguage = (code: string) => { touched.current = true; setPicked(code); };
  return { languages, language, setLanguage };
}

