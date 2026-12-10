import { it } from './it'
import { sq } from './sq'

export type Language = 'en' | 'it' | 'sq'

const dictionaries: Record<Language, Record<string, string>> = {
  en: {},
  it,
  sq,
}

let activeLanguage: Language = 'en'
export function setActiveLanguage(language: Language) {
  activeLanguage = language
}
/** Translate outside React (toasts, formatters). English text is the key. */
export function tr(text: string) {
  return dictionaries[activeLanguage][text] ?? text
}

/** Translate a template such as "Search {name}" and fill in already-translated values. */
export function trf(template: string, values: Record<string, string | number>) {
  return tr(template).replace(/\{(\w+)\}/g, (_, key: string) =>
    String(values[key] ?? '')
  )
}
/** Lower-cased translated name for use inside a sentence. */
export const low = (text: string) => tr(text).toLowerCase()
