import { useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '../api'
import { AuthShell } from './auth-shell'

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setPending(true)
    setError('')
    try {
      await api('/password/forgot', 'POST', values)
      setSent(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Request failed.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell
      title='Reset your password'
      description='We will email you a link that is valid for one hour.'
    >
      {sent ? (
        <div className='space-y-4 text-sm'>
          <p role='status'>
            If that account exists, a reset link is on its way. Check your
            inbox, then follow the link to choose a new password.
          </p>
          <Link to='/sign-in' className='underline underline-offset-4'>
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className='space-y-4'>
          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-2'>
              <Label htmlFor='tenant'>Tenant code</Label>
              <Input id='tenant' name='tenant' required maxLength={63} />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='company'>Company code</Label>
              <Input id='company' name='company' required maxLength={63} />
            </div>
          </div>
          <div className='space-y-2'>
            <Label htmlFor='email'>Work email</Label>
            <Input id='email' name='email' type='email' required />
          </div>
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <Button className='w-full' disabled={pending}>
            {pending ? 'Sending…' : 'Send reset link'}
          </Button>
          <p className='text-center text-sm'>
            <Link to='/sign-in' className='underline underline-offset-4'>
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  )
}
