import { createContext, useContext, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { setFormatPrefs } from './format'

export type Language = 'en' | 'it' | 'sq'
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

/** English text is the key; a missing entry falls back to the English text. */
const it: Record<string, string> = {
  Home: 'Home',
  Dashboard: 'Cruscotto',
  'My space': 'Il mio spazio',
  Approvals: 'Approvazioni',
  'My team': 'Il mio team',
  People: 'Persone',
  Employees: 'Dipendenti',
  Organization: 'Organizzazione',
  Documents: 'Documenti',
  Recruitment: 'Selezione',
  'Onboarding & exit': 'Inserimento e uscita',
  Time: 'Tempo',
  Attendance: 'Presenze',
  Leave: 'Assenze',
  Finance: 'Finanza',
  Payroll: 'Paghe',
  Expenses: 'Spese',
  Growth: 'Crescita',
  Performance: 'Performance',
  Training: 'Formazione',
  Assets: 'Beni aziendali',
  'Insights & control': 'Analisi e controllo',
  Reports: 'Report',
  Workflow: 'Flussi approvativi',
  Administration: 'Amministrazione',
  Settings: 'Impostazioni',
  Security: 'Sicurezza',
  Preferences: 'Preferenze',
  Appearance: 'Aspetto',
  Display: 'Visualizzazione',
  'Sign out': 'Esci',
  Search: 'Cerca',
  'Search pages and people…': 'Cerca pagine e persone…',
  'No results found.': 'Nessun risultato.',
  Pages: 'Pagine',
  Company: 'Azienda',
  Save: 'Salva',
  Cancel: 'Annulla',
  Delete: 'Elimina',
  Edit: 'Modifica',
  Create: 'Crea',
  Add: 'Aggiungi',
  Close: 'Chiudi',
  Export: 'Esporta',
  Import: 'Importa',
  Submit: 'Invia',
  Approve: 'Approva',
  Reject: 'Rifiuta',
  Status: 'Stato',
  Actions: 'Azioni',
  Name: 'Nome',
  Notifications: 'Notifiche',
  Language: 'Lingua',
  'Date and number format': 'Formato di data e numeri',
  'Time zone': 'Fuso orario',
  Draft: 'Bozza',
  Submitted: 'Inviato',
  Pending: 'In attesa',
  Approved: 'Approvato',
  Rejected: 'Rifiutato',
  Cancelled: 'Annullato',
  Active: 'Attivo',
  Inactive: 'Non attivo',
  Onboarding: 'In inserimento',
  Probation: 'In prova',
  'On leave': 'In assenza',
  'Notice period': 'In preavviso',
  Terminated: 'Cessato',
  Open: 'Aperto',
  Closed: 'Chiuso',
  Paid: 'Pagato',
  Completed: 'Completato',
  Scheduled: 'Pianificato',
  'In progress': 'In corso',
  Available: 'Disponibile',
  Assigned: 'Assegnato',
}
const sq: Record<string, string> = {
  Dashboard: 'Paneli',
  'My space': 'Hapësira ime',
  Approvals: 'Miratimet',
  'My team': 'Ekipi im',
  People: 'Njerëzit',
  Employees: 'Punonjësit',
  Organization: 'Organizata',
  Documents: 'Dokumentet',
  Recruitment: 'Rekrutimi',
  'Onboarding & exit': 'Pranimi dhe largimi',
  Time: 'Koha',
  Attendance: 'Prania',
  Leave: 'Pushimet',
  Finance: 'Financat',
  Payroll: 'Pagat',
  Expenses: 'Shpenzimet',
  Growth: 'Zhvillimi',
  Performance: 'Performanca',
  Training: 'Trajnimi',
  Assets: 'Pasuritë',
  'Insights & control': 'Analiza dhe kontroll',
  Reports: 'Raportet',
  Workflow: 'Rrjedhat e miratimit',
  Administration: 'Administrimi',
  Settings: 'Cilësimet',
  Security: 'Siguria',
  Preferences: 'Preferencat',
  Appearance: 'Pamja',
  Display: 'Shfaqja',
  'Sign out': 'Dil',
  Search: 'Kërko',
  'Search pages and people…': 'Kërko faqe dhe persona…',
  'No results found.': 'Asnjë rezultat.',
  Pages: 'Faqet',
  Company: 'Kompania',
  Save: 'Ruaj',
  Cancel: 'Anulo',
  Delete: 'Fshi',
  Edit: 'Ndrysho',
  Create: 'Krijo',
  Add: 'Shto',
  Close: 'Mbyll',
  Export: 'Eksporto',
  Import: 'Importo',
  Submit: 'Dërgo',
  Approve: 'Mirato',
  Reject: 'Refuzo',
  Status: 'Statusi',
  Actions: 'Veprime',
  Name: 'Emri',
  Notifications: 'Njoftimet',
  Language: 'Gjuha',
  'Date and number format': 'Formati i datës dhe numrave',
  'Time zone': 'Zona kohore',
  Draft: 'Draft',
  Submitted: 'Dërguar',
  Pending: 'Në pritje',
  Approved: 'Miratuar',
  Rejected: 'Refuzuar',
  Cancelled: 'Anuluar',
  Active: 'Aktiv',
  Inactive: 'Joaktiv',
  Onboarding: 'Në pranim',
  Probation: 'Provë',
  'On leave': 'Në pushim',
  'Notice period': 'Njoftim largimi',
  Terminated: 'Përfunduar',
  Open: 'Hapur',
  Closed: 'Mbyllur',
  Paid: 'Paguar',
  Completed: 'Përfunduar',
  Scheduled: 'Planifikuar',
  'In progress': 'Në vazhdim',
  Available: 'I lirë',
  Assigned: 'Caktuar',
}
const dictionaries: Record<Language, Record<string, string>> = {
  en: {},
  it,
  sq,
}

function translate(language: Language, text: string) {
  return dictionaries[language][text] ?? text
}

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
    // Format helpers are plain functions, so they read these before children render.
    setFormatPrefs(
      prefs.locale ?? (language === 'en' ? undefined : language),
      prefs.time_zone ?? fallbackTimeZone
    )
    return { prefs, language, t: (text) => translate(language, text) }
  }, [data, fallbackTimeZone])
  return <Ctx value={value}>{children}</Ctx>
}

// eslint-disable-next-line react-refresh/only-export-components
export const usePreferences = () => useContext(Ctx)
// eslint-disable-next-line react-refresh/only-export-components
export const useT = () => useContext(Ctx).t
