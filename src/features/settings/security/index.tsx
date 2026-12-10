import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import QRCode from 'qrcode'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/features/hrms/api'
import { useT } from '@/features/hrms/kit/i18n'
import { useSession } from '@/features/hrms/kit/session'
import { ContentSection } from '../components/content-section'

function ChangePassword() {
  const session = useSession()
  const router = useRouter()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (data.get('new_password') !== data.get('confirm')) {
      setError('The two new passwords do not match.')
      return
    }
    setPending(true)
    setError('')
    try {
      await api('/me/password', 'POST', {
        current_password: data.get('current_password'),
        new_password: data.get('new_password'),
      })
      form.reset()
      toast.success('Password changed. Other devices were signed out.')
      await router.invalidate()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Failed')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className='space-y-4'>
      <h4 className='font-medium'>Password</h4>
      {session.must_change_password && (
        <p
          role='alert'
          className='rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm'
        >
          An administrator reset your password. Choose a new one to continue.
        </p>
      )}
      <div className='space-y-2'>
        <Label htmlFor='current_password'>Current password</Label>
        <Input
          id='current_password'
          name='current_password'
          type='password'
          autoComplete='current-password'
          required
        />
      </div>
      <div className='space-y-2'>
        <Label htmlFor='new_password'>New password</Label>
        <Input
          id='new_password'
          name='new_password'
          type='password'
          autoComplete='new-password'
          minLength={14}
          required
        />
        <p className='text-xs text-muted-foreground'>At least 14 characters.</p>
      </div>
      <div className='space-y-2'>
        <Label htmlFor='confirm'>Confirm new password</Label>
        <Input
          id='confirm'
          name='confirm'
          type='password'
          autoComplete='new-password'
          minLength={14}
          required
        />
      </div>
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      <Button disabled={pending}>
        {pending ? 'Saving…' : 'Change password'}
      </Button>
    </form>
  )
}

function TwoFactor() {
  const session = useSession()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(
    null
  )
  const [disabling, setDisabling] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function start() {
    setError('')
    try {
      const res = await api<{ secret: string; uri: string }>(
        '/me/mfa/setup',
        'POST'
      )
      setSetup({ secret: res.secret, qr: await QRCode.toDataURL(res.uri) })
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Could not start setup'
      )
    }
  }

  async function done(path: string, body: unknown, message: string) {
    setPending(true)
    setError('')
    try {
      await api(path, 'POST', body)
      toast.success(message)
      setSetup(null)
      setDisabling(false)
      queryClient.clear()
      await router.invalidate()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Failed')
    } finally {
      setPending(false)
    }
  }

  const enable = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const code = new FormData(event.currentTarget).get('code')
    return done('/me/mfa/enable', { code }, 'Two-factor authentication is on')
  }
  const disable = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    return done(
      '/me/mfa/disable',
      { password: data.get('password'), code: data.get('code') },
      'Two-factor authentication is off'
    )
  }

  return (
    <div className='space-y-4'>
      <h4 className='font-medium'>Two-factor authentication</h4>
      <p className='text-sm text-muted-foreground'>
        {session.mfa_enabled
          ? 'On. Sign-in asks for a 6-digit code from your authenticator app.'
          : 'Off. Add a time-based code from an authenticator app for a second sign-in step.'}
      </p>
      {!session.mfa_enabled && !setup && (
        <Button type='button' variant='outline' onClick={start}>
          Set up authenticator
        </Button>
      )}
      {setup && (
        <form onSubmit={enable} className='space-y-3'>
          <img
            src={setup.qr}
            alt='QR code for your authenticator app'
            className='size-44 rounded-md border bg-white p-2'
          />
          <p className='text-xs text-muted-foreground'>
            Scan the code, or enter this key manually:{' '}
            <code className='font-mono break-all'>{setup.secret}</code>
          </p>
          <div className='space-y-2'>
            <Label htmlFor='code'>Code from the app</Label>
            <Input
              id='code'
              name='code'
              inputMode='numeric'
              pattern='[0-9]{6}'
              maxLength={6}
              autoComplete='one-time-code'
              required
            />
          </div>
          <div className='flex gap-2'>
            <Button disabled={pending}>Turn on</Button>
            <Button
              type='button'
              variant='ghost'
              onClick={() => setSetup(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {session.mfa_enabled && !disabling && (
        <Button
          type='button'
          variant='outline'
          onClick={() => setDisabling(true)}
        >
          Turn off
        </Button>
      )}
      {session.mfa_enabled && disabling && (
        <form onSubmit={disable} className='space-y-3'>
          <div className='space-y-2'>
            <Label htmlFor='mfa_password'>Password</Label>
            <Input
              id='mfa_password'
              name='password'
              type='password'
              autoComplete='current-password'
              required
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor='mfa_code'>Authenticator code</Label>
            <Input
              id='mfa_code'
              name='code'
              inputMode='numeric'
              pattern='[0-9]{6}'
              maxLength={6}
              required
            />
          </div>
          <div className='flex gap-2'>
            <Button variant='destructive' disabled={pending}>
              Turn off
            </Button>
            <Button
              type='button'
              variant='ghost'
              onClick={() => setDisabling(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
    </div>
  )
}

export function SettingsSecurity() {
  const t = useT()
  return (
    <ContentSection
      title={t('Security')}
      desc='Protect your sign-in with a strong password and a second step.'
    >
      <div className='space-y-10'>
        <ChangePassword />
        <TwoFactor />
      </div>
    </ContentSection>
  )
}
