import { Building2 } from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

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
            <p className='font-semibold'>TiTech HRMS</p>
            <p className='text-sm text-muted-foreground'>TiTech Digital</p>
          </div>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className='text-xl'>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </main>
  )
}
