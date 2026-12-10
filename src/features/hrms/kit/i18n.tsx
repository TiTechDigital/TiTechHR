import { Fragment, createContext, useContext, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { type Language, setActiveLanguage, tr } from '../i18n/translate'
import { setFormatPrefs } from './format'

export type { Language }
export type Preferences = {
  language?: Language
  locale?: string
  time_zone?: string
  dashboard?: { order: string[]; hidden: string[] }
}

export const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'it', label: 'Italiano' },
  { value: 'sq', label: 'Shqip' },
]

type PrefsContext = {
  prefs: Preferences
  language: Language
  t: (text: string) => string
}
const Ctx = createContext<PrefsContext>({
  prefs: {},
  language: 'en',
  t: (text) => text,
})

export const preferencesKey = ['preferences'] as const

export function PreferencesProvider({
  children,
  fallbackTimeZone,
}: {
  children: React.ReactNode
  fallbackTimeZone: string
}) {
  const { data } = useQuery({
    queryKey: preferencesKey,
    queryFn: () => api<Preferences>('/preferences'),
    staleTime: 5 * 60_000,
  })
  const language = data?.language ?? 'en'
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  const value = useMemo<PrefsContext>(() => {
    const prefs = data ?? {}
    const language = prefs.language ?? 'en'
    setActiveLanguage(language)
    // Format helpers are plain functions, so they read these before children render.
    setFormatPrefs(
      prefs.locale ?? (language === 'en' ? undefined : language),
      prefs.time_zone ?? fallbackTimeZone
    )
    return { prefs, language, t: tr }
  }, [data, fallbackTimeZone])
  // A new language remounts the tree so every plain (non-subscribing) component re-renders.
  return (
    <Ctx value={value}>
      <Fragment key={value.language}>{children}</Fragment>
    </Ctx>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const usePreferences = () => useContext(Ctx)
// eslint-disable-next-line react-refresh/only-export-components
export const useT = () => useContext(Ctx).t

/** Translated static text. `<T>Save</T>` renders the user's language. */
export function T({ children }: { children: string }) {
  useContext(Ctx)
  return <>{tr(children)}</>
}
