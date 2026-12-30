import { useEffect, useMemo, useState } from 'react';

export interface WorldLanguage {
  code: string;
  name: string;
  nativeName: string;
}

/** 105+ World Languages supported by Google Translate */
export const WORLD_LANGUAGES: WorldLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල' },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्' },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली' },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'tl', name: 'Filipino (Tagalog)', nativeName: 'Filipino' },
  { code: 'ceb', name: 'Cebuano', nativeName: 'Cebuano' },
  { code: 'jv', name: 'Javanese', nativeName: 'Basa Jawa' },
  { code: 'su', name: 'Sundanese', nativeName: 'Basa Sunda' },
  { code: 'my', name: 'Burmese', nativeName: 'မြန်မာ' },
  { code: 'km', name: 'Khmer', nativeName: 'ខ្មែរ' },
  { code: 'lo', name: 'Lao', nativeName: 'ລາວ' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی' },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو' },
  { code: 'ku', name: 'Kurdish', nativeName: 'Kurdî' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ' },
  { code: 'ti', name: 'Tigrinya', nativeName: 'ትግርኛ' },
  { code: 'om', name: 'Oromo', nativeName: 'Afaan Oromoo' },
  { code: 'so', name: 'Somali', nativeName: 'Soomaali' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu' },
  { code: 'xh', name: 'Xhosa', nativeName: 'isiXhosa' },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa' },
  { code: 'ig', name: 'Igbo', nativeName: 'Igbo' },
  { code: 'sn', name: 'Shona', nativeName: 'chiShona' },
  { code: 'ny', name: 'Chichewa', nativeName: 'Chichewa' },
  { code: 'mg', name: 'Malagasy', nativeName: 'Malagasy' },
  { code: 'rw', name: 'Kinyarwanda', nativeName: 'Ikinyarwanda' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'sk', name: 'Slovak', nativeName: 'Slovenčina' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'is', name: 'Icelandic', nativeName: 'Íslenska' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български' },
  { code: 'hr', name: 'Croatian', nativeName: 'Hrvatski' },
  { code: 'sr', name: 'Serbian', nativeName: 'Српски' },
  { code: 'bs', name: 'Bosnian', nativeName: 'Bosanski' },
  { code: 'sl', name: 'Slovenian', nativeName: 'Slovenščina' },
  { code: 'mk', name: 'Macedonian', nativeName: 'Македонски' },
  { code: 'sq', name: 'Albanian', nativeName: 'Shqip' },
  { code: 'lt', name: 'Lithuanian', nativeName: 'Lietuvių' },
  { code: 'lv', name: 'Latvian', nativeName: 'Latviešu' },
  { code: 'et', name: 'Estonian', nativeName: 'Eesti' },
  { code: 'ka', name: 'Georgian', nativeName: 'ქართული' },
  { code: 'hy', name: 'Armenian', nativeName: 'Հայերեն' },
  { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan' },
  { code: 'kk', name: 'Kazakh', nativeName: 'Қазақ' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbek' },
  { code: 'tg', name: 'Tajik', nativeName: 'Тоҷикӣ' },
  { code: 'ky', name: 'Kyrgyz', nativeName: 'Кыргызча' },
  { code: 'tk', name: 'Turkmen', nativeName: 'Türkmençe' },
  { code: 'mn', name: 'Mongolian', nativeName: 'Монгол' },
  { code: 'ug', name: 'Uyghur', nativeName: 'ئۇيغۇرچە' },
  { code: 'ca', name: 'Catalan', nativeName: 'Català' },
  { code: 'eu', name: 'Basque', nativeName: 'Euskara' },
  { code: 'gl', name: 'Galician', nativeName: 'Galego' },
  { code: 'cy', name: 'Welsh', nativeName: 'Cymraeg' },
  { code: 'ga', name: 'Irish', nativeName: 'Gaeilge' },
  { code: 'gd', name: 'Scottish Gaelic', nativeName: 'Gàidhlig' },
  { code: 'mt', name: 'Maltese', nativeName: 'Malti' },
  { code: 'lb', name: 'Luxembourgish', nativeName: 'Lëtzebuergesch' },
  { code: 'be', name: 'Belarusian', nativeName: 'Беларуская' },
  { code: 'ht', name: 'Haitian Creole', nativeName: 'Kreyòl Ayisyen' },
  { code: 'eo', name: 'Esperanto', nativeName: 'Esperanto' },
  { code: 'la', name: 'Latin', nativeName: 'Latina' },
  { code: 'mi', name: 'Maori', nativeName: 'Māori' },
  { code: 'sm', name: 'Samoan', nativeName: 'Gagana Samoa' },
  { code: 'haw', name: 'Hawaiian', nativeName: 'ʻŌlelo Hawaiʻi' },
];

const LANG_KEY = 'care_code_lang';
const CACHE_PREFIX = 'care_tr_v1_';
const LANG_EVENT = 'care:code-lang-changed';

export function getCodeLang(): string {
  try {
    return localStorage.getItem(LANG_KEY) || 'en';
  } catch {
    return 'en';
  }
}

export function setCodeLang(code: string): void {
  try {
    localStorage.setItem(LANG_KEY, code);
  } catch {}
  window.dispatchEvent(new CustomEvent<string>(LANG_EVENT, { detail: code }));
}

export function useCodeLang(): [string, (code: string) => void] {
  const [lang, setLangState] = useState<string>(getCodeLang);
  useEffect(() => {
    const onChange = (e: Event) => {
      setLangState((e as CustomEvent<string>).detail || 'en');
    };
    window.addEventListener(LANG_EVENT, onChange);
    return () => window.removeEventListener(LANG_EVENT, onChange);
  }, []);
  return [lang, setCodeLang];
}

// In-memory cache backed by localStorage for instant 0ms swaps
const memoryCache = new Map<string, Record<string, string>>();

function loadLangCache(lang: string): Record<string, string> {
  const mem = memoryCache.get(lang);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${lang}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      memoryCache.set(lang, parsed);
      return parsed;
    }
  } catch {}
  const empty: Record<string, string> = {};
  memoryCache.set(lang, empty);
  return empty;
}

function saveLangCache(lang: string, map: Record<string, string>): void {
  memoryCache.set(lang, map);
  try {
    localStorage.setItem(`${CACHE_PREFIX}${lang}`, JSON.stringify(map));
  } catch {}
}

/**
 * Silently translates an array of English phrases into target language in a single fast batch.
 * Never throws or shows errors; keeps cached strings at 0ms.
 */
async function translateMissingBatch(lang: string, missing: string[]): Promise<Record<string, string>> {
  const existing = { ...loadLangCache(lang) };
  if (missing.length === 0) return existing;

  // Chunk modestly (~35 phrases per request) so URL length stays safe and fast
  const CHUNK = 35;
  const SEP = '\n';

  for (let i = 0; i < missing.length; i += CHUNK) {
    const slice = missing.slice(i, i + CHUNK);
    const joined = slice.join(SEP);
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
        lang
      )}&dt=t&q=${encodeURIComponent(joined)}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = (await res.json()) as unknown[];
      const parts = Array.isArray(json?.[0]) ? (json[0] as [string][]) : [];
      const fullText = parts.map((p) => (Array.isArray(p) ? p[0] : '')).join('');
      const lines = fullText.split('\n');
      if (lines.length === slice.length) {
        slice.forEach((src, idx) => {
          const tr = (lines[idx] || '').trim();
          if (tr) existing[src] = tr;
        });
      } else {
        // Fallback: translate individually in parallel if line count differed
        await Promise.all(
          slice.map(async (src) => {
            try {
              const singleUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
                lang
              )}&dt=t&q=${encodeURIComponent(src)}`;
              const sr = await fetch(singleUrl);
              if (!sr.ok) return;
              const sj = (await sr.json()) as unknown[];
              const sp = Array.isArray(sj?.[0]) ? (sj[0] as [string][]) : [];
              const tr = sp.map((p) => (Array.isArray(p) ? p[0] : '')).join('').trim();
              if (tr) existing[src] = tr;
            } catch {}
          })
        );
      }
    } catch {
      // Quietly keep English if offline / blocked
    }
  }

  saveLangCache(lang, existing);
  return existing;
}

/**
 * React hook returning a silent `t(text)` function.
 * Words swap IMMEDIATELY with ZERO "Translating..." text or spinners!
 */
export function useCodeTranslator(texts: string[]): {
  lang: string;
  t: (text: string) => string;
} {
  const [lang] = useCodeLang();
  const [dict, setDict] = useState<Record<string, string>>(() =>
    lang === 'en' ? {} : loadLangCache(lang)
  );

  // Dedupe input text key cleanly
  const uniqueTexts = useMemo(
    () => Array.from(new Set(texts.map((x) => (x || '').trim()).filter(Boolean))),
    [texts]
  );
  const sig = uniqueTexts.join('\u0001');

  useEffect(() => {
    if (lang === 'en') {
      setDict({});
      return;
    }
    const cached = loadLangCache(lang);
    setDict({ ...cached });

    const missing = uniqueTexts.filter((str) => !cached[str]);
    if (missing.length === 0) return;

    let cancelled = false;
    void translateMissingBatch(lang, missing).then((updated) => {
      if (!cancelled) setDict({ ...updated });
    });
    return () => {
      cancelled = true;
    };
  }, [lang, sig]);

  const t = (text: string): string => {
    if (lang === 'en' || !text) return text;
    const key = text.trim();
    return dict[key] || text;
  };

  return { lang, t };
}
