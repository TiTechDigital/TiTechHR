import { DepartmentsPanel } from '../departments'
import { trf } from '../i18n/translate'
import { ModuleTabs } from '../kit/module-tabs'
import { useSession } from '../kit/session'
import { OrgChart } from './org-chart'

export function OrganizationPage() {
  const session = useSession()
  return (
    <ModuleTabs
      title='Organization'
      description={trf('Structure, locations and policies for {name}.', {
        name: session.company_name,
      })}
      tabs={[
        {
          id: 'departments',
          label: 'Departments',
          content: <DepartmentsPanel session={session} />,
          visible: session.access.employee_write,
        },
        {
          id: 'chart',
          label: 'Org chart',
          content: <OrgChart />,
          visible: session.access.employee_read,
        },
        { id: 'entities', label: 'Legal entities', kind: 'legal_entity' },
        { id: 'branches', label: 'Branches', kind: 'branch' },
        { id: 'locations', label: 'Work locations', kind: 'work_location' },
        { id: 'teams', label: 'Teams', kind: 'team' },
        { id: 'positions', label: 'Job positions', kind: 'position' },
        { id: 'cost', label: 'Cost centers', kind: 'cost_center' },
        { id: 'policies', label: 'Policies', kind: 'policy' },
      ]}
    />
  )
}

export function ExpensesPage() {
  return (
    <ModuleTabs
      title='Expenses'
      description='Claims, mileage, receipts and reimbursements.'
      tabs={[
        { id: 'claims', label: 'Expense claims', kind: 'expense_claim' },
        { id: 'mileage', label: 'Mileage', kind: 'mileage_claim' },
        { id: 'categories', label: 'Categories', kind: 'expense_category' },
      ]}
    />
  )
}

export function PerformancePage() {
  return (
    <ModuleTabs
      title='Performance'
      description='Review cycles, objectives, competencies and feedback.'
      tabs={[
        { id: 'reviews', label: 'Reviews', kind: 'review' },
        { id: 'objectives', label: 'Objectives & OKRs', kind: 'objective' },
        { id: 'cycles', label: 'Review cycles', kind: 'review_cycle' },
        {
          id: 'assessments',
          label: 'Competency assessments',
          kind: 'competency_assessment',
        },
        { id: 'competencies', label: 'Competencies', kind: 'competency' },
        { id: 'feedback', label: 'Feedback', kind: 'feedback' },
      ]}
    />
  )
}

export function TrainingPage() {
  return (
    <ModuleTabs
      title='Training & development'
      description='Courses, sessions, enrolments, certifications, skills and plans.'
      tabs={[
        { id: 'courses', label: 'Courses', kind: 'course' },
        { id: 'sessions', label: 'Schedule', kind: 'training_session' },
        { id: 'enrolments', label: 'Enrolments', kind: 'enrolment' },
        {
          id: 'certifications',
          label: 'Certifications',
          kind: 'certification',
        },
        { id: 'skills', label: 'Skills', kind: 'skill' },
        {
          id: 'employee-skills',
          label: 'Employee skills',
          kind: 'employee_skill',
        },
        { id: 'plans', label: 'Development plans', kind: 'development_plan' },
        { id: 'providers', label: 'Providers', kind: 'training_provider' },
        { id: 'budgets', label: 'Budgets', kind: 'training_budget' },
      ]}
    />
  )
}

export function AssetsPage() {
  return (
    <ModuleTabs
      title='Assets'
      description='Company equipment, assignments, maintenance and returns.'
      tabs={[
        { id: 'inventory', label: 'Inventory', kind: 'asset' },
        { id: 'assignments', label: 'Assignments', kind: 'asset_assignment' },
        { id: 'maintenance', label: 'Maintenance', kind: 'asset_maintenance' },
      ]}
    />
  )
}
