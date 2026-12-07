'use client';

import { useEffect, useState } from 'react';
import {
  getSavedLanguage,
  setSavedLanguage,
  SupportedLanguage,
  t as translateKey,
  TranslationKey,
} from './i18n';

export function useTranslation(userId?: string) {
  const [lang, setLang] = useState<SupportedLanguage>(() => getSavedLanguage(userId));

  useEffect(() => {
    const sync = () => setLang(getSavedLanguage(userId));
    sync();
    window.addEventListener('yatra_language_updated', sync);
    window.addEventListener('yatra_profile_updated', sync);
    return () => {
      window.removeEventListener('yatra_language_updated', sync);
      window.removeEventListener('yatra_profile_updated', sync);
    };
  }, [userId]);

  return {
    lang,
    setLang: (next: SupportedLanguage) => {
      setSavedLanguage(next, userId);
      setLang(next);
    },
    t: (key: TranslationKey) => translateKey(key, lang),
  };
}
