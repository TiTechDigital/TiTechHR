import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, api } from './api'

export function HrSignIn() {
  const navigate = useNavigate()
  const router = useRouter()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [mfa, setMfa] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (!values.code) delete values.code
    setError('')
    setPending(true)
    try {
      await api('/session', 'POST', values)
      await router.invalidate()
      await navigate({ to: '/', replace: true })
    } catch (failure) {
      if (failure instanceof ApiError && failure.extra.mfa_required) {
        setMfa(true)
        setError(mfa ? failure.message : '')
        return
      }
      setError(failure instanceof Error ? failure.message : 'Sign-in failed.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className='grid min-h-svh place-items-center bg-muted/40 p-4'>
      <div className='w-full max-w-md space-y-6'>
        <div className='flex items-center gap-3'>
          <div className='grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground'>
            <Building2 className='size-5' aria-hidden />
          </div>
          <div>
            <p className='font-semibold'>TiTech HRMS</p>
            <p className='text-sm text-muted-foreground'>TiTech Digital</p>
          </div>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className='text-xl'>Sign in</CardTitle>
            <CardDescription>
              Use the tenant and company codes provided by your administrator.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className='space-y-4'>
              <div className='grid gap-4 sm:grid-cols-2'>
                <div className='space-y-2'>
                  <Label htmlFor='tenant'>Tenant code</Label>
                  <Input
                    id='tenant'
                    name='tenant'
                    required
                    maxLength={63}
                    autoCapitalize='none'
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor='company'>Company code</Label>
                  <Input
                    id='company'
                    name='company'
                    required
                    maxLength={63}
                    autoCapitalize='none'
                  />
                </div>
              </div>
              <div className='space-y-2'>
                <Label htmlFor='email'>Work email</Label>
                <Input
                  id='email'
                  name='email'
                  type='email'
                  autoComplete='username'
                  required
                  maxLength={254}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='password'>Password</Label>
                <Input
                  id='password'
                  name='password'
                  type='password'
                  autoComplete='current-password'
                  required
                  maxLength={256}
                />
              </div>
              {mfa && (
                <div className='space-y-2'>
                  <Label htmlFor='code'>Authenticator code</Label>
                  <Input
                    id='code'
                    name='code'
                    inputMode='numeric'
                    autoComplete='one-time-code'
                    pattern='[0-9]{6}'
                    maxLength={6}
                    required
                    autoFocus
                  />
                  <p className='text-xs text-muted-foreground'>
                    Enter the 6-digit code from your authenticator app.
                  </p>
                </div>
              )}
              {error && (
                <p role='alert' className='text-sm text-destructive'>
                  {error}
                </p>
              )}
              <Button className='w-full' disabled={pending}>
                {pending ? 'Signing in…' : 'Sign in'}
              </Button>
              <p className='text-center text-sm'>
                <Link
                  to='/forgot-password'
                  className='text-muted-foreground underline underline-offset-4 hover:text-foreground'
                >
                  Forgot your password?
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
