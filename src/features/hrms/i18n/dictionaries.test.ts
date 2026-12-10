import { describe, expect, it } from 'vitest'
import { it as italian } from './it'
import { sq as albanian } from './sq'
import { setActiveLanguage, tr, trf } from './translate'

describe('translation dictionaries', () => {
  it('have the same keys in Italian and Albanian', () => {
    expect(Object.keys(albanian).sort()).toEqual(Object.keys(italian).sort())
  })

  it('never leave a translation empty and keep placeholders intact', () => {
    for (const dictionary of [italian, albanian]) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), key).not.toBe('')
        const placeholders = (text: string) =>
          (text.match(/\{\w+\}/g) ?? []).sort().join()
        expect(placeholders(value), key).toBe(placeholders(key))
      }
    }
  })

  it('falls back to English and fills templates', () => {
    setActiveLanguage('en')
    expect(tr('Save')).toBe('Save')
    expect(trf('New {name}', { name: 'asset' })).toBe('New asset')
    setActiveLanguage('it')
    expect(tr('Save')).not.toBe('Save')
    setActiveLanguage('en')
  })
})
