import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { api } from '@/features/hrms/api'
import { tr } from '@/features/hrms/i18n/translate'
import {
  LANGUAGES,
  type Language,
  type Preferences,
  preferencesKey,
  usePreferences,
  T,
} from '@/features/hrms/kit/i18n'
import { useSession } from '@/features/hrms/kit/session'
import { ContentSection } from '../components/content-section'

const LOCALES = [
  { value: 'default', label: 'Follow language' },
  { value: 'en-GB', label: '31/12/2026 · 1,234.50 (English, UK)' },
  { value: 'en-US', label: '12/31/2026 · 1,234.50 (English, US)' },
  { value: 'it-IT', label: '31/12/2026 · 1.234,50 (Italiano)' },
  { value: 'sq-AL', label: '31.12.2026 · 1 234,50 (Shqip)' },
  { value: 'de-DE', label: '31.12.2026 · 1.234,50 (Deutsch)' },
  { value: 'fr-FR', label: '31/12/2026 · 1 234,50 (Français)' },
]

function timeZones(): string[] {
  try {
    return (
      Intl as unknown as { supportedValuesOf(key: string): string[] }
    ).supportedValuesOf('timeZone')
  } catch {
    return ['UTC', 'Europe/Rome', 'Europe/Tirane']
  }
}

export function SettingsPreferences() {
  const session = useSession()
  const { prefs, t } = usePreferences()
  const queryClient = useQueryClient()
  const [language, setLanguage] = useState<Language>(prefs.language ?? 'en')
  const [locale, setLocale] = useState(prefs.locale ?? 'default')
  const [zone, setZone] = useState(prefs.time_zone ?? session.time_zone)
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    try {
      const body: Preferences = { language, time_zone: zone }
      if (locale !== 'default') body.locale = locale
      const saved = await api<Preferences>('/preferences', 'PUT', body)
      // "Follow language" clears the explicit locale the merge kept.
      if (locale === 'default' && saved.locale) delete saved.locale
      queryClient.setQueryData(preferencesKey, {
        ...saved,
        ...(locale === 'default' ? { locale: undefined } : {}),
      })
      toast.success(tr('Preferences saved'))
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ContentSection
      title={t('Preferences')}
      desc='Applied to menus, dates, numbers and times for your account on every device.'
    >
      <div className='space-y-6'>
        <div className='space-y-2'>
          <Label>{t('Language')}</Label>
          <Select
            value={language}
            onValueChange={(v) => setLanguage(v as Language)}
          >
            <SelectTrigger aria-label={t('Language')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => (
                <SelectItem key={l.value} value={l.value}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-xs text-muted-foreground'>
            <T>
              Navigation, common actions and statuses are translated. Record
              content entered by people is never translated.
            </T>
          </p>
        </div>
        <div className='space-y-2'>
          <Label>{t('Date and number format')}</Label>
          <Select value={locale} onValueChange={setLocale}>
            <SelectTrigger aria-label={t('Date and number format')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LOCALES.map((l) => (
                <SelectItem key={l.value} value={l.value}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-2'>
          <Label>{t('Time zone')}</Label>
          <Select value={zone} onValueChange={setZone}>
            <SelectTrigger aria-label={t('Time zone')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className='max-h-72'>
              {timeZones().map((z) => (
                <SelectItem key={z} value={z}>
                  {z}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-xs text-muted-foreground'>
            <T>Company default:</T> {session.time_zone}.
          </p>
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? tr('Saving…') : t('Save')}
        </Button>
      </div>
    </ContentSection>
  )
}
