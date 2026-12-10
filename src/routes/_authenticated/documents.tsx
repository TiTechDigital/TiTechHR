import { createFileRoute } from '@tanstack/react-router'
import { DocumentsPage } from '@/features/hrms/modules/documents'

export const Route = createFileRoute('/_authenticated/documents')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: DocumentsPage,
})
