import { Building2 } from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { tr } from '../i18n/translate'
import { T } from '../kit/i18n'

export function AuthShell({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <main className='grid min-h-svh place-items-center bg-muted/40 p-4'>
      <div className='w-full max-w-md space-y-6'>
        <div className='flex items-center gap-3'>
          <div className='grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground'>
            <Building2 className='size-5' aria-hidden />
          </div>
          <div>
            <p className='font-semibold'>
              <T>TiTech HRMS</T>
            </p>
            <p className='text-sm text-muted-foreground'>
              <T>TiTech Digital</T>
            </p>
          </div>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className='text-xl'>{tr(title)}</CardTitle>
            <CardDescription>{tr(description)}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </main>
  )
}
