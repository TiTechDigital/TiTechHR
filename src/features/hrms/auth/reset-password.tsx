import { useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '../api'
import { tr } from '../i18n/translate'
import { T } from '../kit/i18n'
import { AuthShell } from './auth-shell'

export function ResetPasswordPage({ token }: { token: string }) {
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password'))
    if (password !== data.get('confirm')) {
      setError('The two passwords do not match.')
      return
    }
    setPending(true)
    setError('')
    try {
      await api('/password/reset', 'POST', { token, password })
      setDone(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Reset failed.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell
      title='Choose a new password'
      description='Use at least 14 characters. Other sessions are signed out.'
    >
      {done ? (
        <div className='space-y-4 text-sm'>
          <p role='status'>
            <T>Your password was changed.</T>
          </p>
          <Link to='/sign-in' className='underline underline-offset-4'>
            <T>Sign in</T>
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className='space-y-4'>
          <div className='space-y-2'>
            <Label htmlFor='password'>
              <T>New password</T>
            </Label>
            <Input
              id='password'
              name='password'
              type='password'
              autoComplete='new-password'
              required
              minLength={14}
              maxLength={256}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor='confirm'>
              <T>Confirm password</T>
            </Label>
            <Input
              id='confirm'
              name='confirm'
              type='password'
              autoComplete='new-password'
              required
              minLength={14}
              maxLength={256}
            />
          </div>
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <Button className='w-full' disabled={pending}>
            {pending ? tr('Saving…') : tr('Change password')}
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
