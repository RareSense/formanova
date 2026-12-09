import languages from '@/lib/ruby-call/languages.json';

/** The Ruby language code for a browser language such as "fr-FR"; English when unknown. */
export function callLanguage(browser: string | undefined): string {
  const wanted = (browser ?? '').toLowerCase();
  const codes = languages.map((l) => l.code);
  const base = wanted.split('-')[0];
  return codes.find((c) => c === wanted) ?? codes.find((c) => c === base) ?? 'en';
}
