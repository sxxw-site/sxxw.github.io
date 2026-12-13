import catalog from './languages.json';

export type Dictionary = Record<string, string>;

export type Language = {
  code: string;
  normalizedCode: string;
  htmlLang: string;
  label: string;
};

type CatalogEntry = {
  code: string;
  asc_code?: string;
  displayName?: string;
  name?: string;
};


export const DEFAULT_LANGUAGE = 'zh-hans';
const RTL_LANGUAGES = new Set(['ar', 'fa', 'he']);

export function normalizeLanguageCode(code: string | null | undefined): string {
  return (code ?? '').trim().replace(/_/g, '-').toLowerCase();
}

export const languages: Language[] = (catalog as CatalogEntry[]).map((entry) => ({
  code: entry.code,
  normalizedCode: normalizeLanguageCode(entry.code),
  htmlLang: normalizeLanguageCode(entry.code) === 'en' ? 'en'
    : normalizeLanguageCode(entry.code) === 'zh-hk' ? 'zh-HK' : entry.asc_code || entry.code,
  label: entry.displayName || entry.name || entry.code,
}));

// App WebViews and browsers can send regional or legacy codes outside the URL catalog.
const languageAliases = new Map([['iw', 'he'], ['in', 'id'], ['no', 'nb'], ['nn', 'nb'], ['pt', 'pt-pt']]);
export function matchLanguage(code: string): string | undefined {
  const normalized = normalizeLanguageCode(code);
  if (languages.some((language) => language.normalizedCode === normalized)) return normalized;
  const base = normalized.split('-')[0];
  if (normalized === 'zh-yue' || normalized.startsWith('zh-yue-')) return 'yue';
  if (base === 'zh') return /-(hant|tw|hk|mo)(-|$)/.test(normalized) ? 'zh-hant' : DEFAULT_LANGUAGE;
  return languageAliases.get(base) ?? languages.find((language) => language.normalizedCode === base)?.normalizedCode;
}

// Feedback and migration share a smaller catalog without regional variants.
export function utilityLanguage(code: string): string {
  if (!code) return DEFAULT_LANGUAGE;
  const language = matchLanguage(code) ?? 'en';
  if (language === DEFAULT_LANGUAGE) return language;
  if (language === 'zh-hant' || language === 'zh-hk' || language === 'yue') return 'zh-hant';
  return language.split('-')[0];
}

export function isRtl(language: string): boolean {
  return RTL_LANGUAGES.has(normalizeLanguageCode(language).split('-')[0]);
}
