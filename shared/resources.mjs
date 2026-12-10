// Single source of truth for every HR resource: used by the API for validation,
// permissions and workflow, and by the frontend to render tables and forms.
// Field DSL: 'key|Label|type|flags|options'  flags: r=required l=list column
// f=filter s=sensitive(hidden from unauthorised readers). Types: text textarea
// number money date datetime select employee ref:<kind> bool email file list.

export const ROLES = [
  'super_administrator', 'company_administrator', 'hr_manager', 'hr_employee',
  'payroll_manager', 'finance_manager', 'department_manager', 'employee', 'recruiter',
]
const ADM = ['super_administrator', 'company_administrator']
const HRM = [...ADM, 'hr_manager']
const HR = [...HRM, 'hr_employee']
const PAY = [...ADM, 'payroll_manager']
const FIN = [...ADM, 'finance_manager']
const REC = [...HRM, 'recruiter']
export const ROLE_GROUPS = { ADM, HRM, HR, PAY, FIN, REC }

function field(spec) {
  const [key, label, type, flags = '', options = ''] = spec.split('|')
  return {
    key, label, type,
    required: flags.includes('r'), list: flags.includes('l'),
    filter: flags.includes('f'), sensitive: flags.includes('s'),
    options: options ? options.split(',') : undefined,
  }
}

const SUBMIT = [
  { to: 'submitted', label: 'Submit', from: ['draft'], roles: 'owner' },
  { to: 'approved', label: 'Approve', from: ['submitted'], roles: 'approver' },
  { to: 'rejected', label: 'Reject', from: ['submitted'], roles: 'approver', note: true },
  { to: 'cancelled', label: 'Cancel', from: ['draft', 'submitted'], roles: 'owner' },
]
const DECIDE = SUBMIT.map((a) => (a.to === 'submitted' ? { ...a, from: ['draft'] } : a))

/** @param {object} r */
const NEEDS_EMPLOYEE = new Set(['employee_detail', 'emergency_contact', 'bank_account', 'salary_record', 'custom_value', 'document', 'application_none'])
function resource(r) {
  const labelField = r.fields[0].split('|')[0]
  const fields = NEEDS_EMPLOYEE.has(r.kind) ? ['employee|Employee|employee|rl', ...r.fields] : r.fields
  return {
    plural: r.label + 's', labelField, statuses: [], actions: [],
    access: {}, ...r, fields: fields.map(field),
  }
}

export const RESOURCES = [
  // ───────── Organization
  resource({ kind: 'legal_entity', module: 'organization', label: 'Legal entity', plural: 'Legal entities',
    fields: ['name|Legal name|text|rl', 'registration_number|Registration no.|text|l', 'tax_id|Tax ID|text|s',
      'country|Country (ISO)|text|rl', 'currency|Currency|text|r', 'address|Address|textarea'],
    access: { all: HR, write: HRM } }),
  resource({ kind: 'team', module: 'organization', label: 'Team',
    fields: ['name|Team|text|rl', 'department|Department|text|l', 'lead|Team lead|employee|l', 'description|Description|textarea'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'branch', module: 'organization', label: 'Branch', plural: 'Branches',
    fields: ['name|Branch|text|rl', 'legal_entity|Legal entity|ref:legal_entity|l', 'city|City|text|l', 'country|Country|text|l', 'address|Address|textarea'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'work_location', module: 'organization', label: 'Work location',
    fields: ['name|Location|text|rl', 'branch|Branch|ref:branch|l', 'type|Type|select|rlf|office,remote,hybrid,site', 'address|Address|textarea', 'time_zone|Time zone|text'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'position', module: 'organization', label: 'Job position',
    fields: ['title|Position|text|rl', 'department|Department|text|l', 'reports_to|Reports to|ref:position|l', 'headcount|Approved headcount|number|l', 'cost_center|Cost center|ref:cost_center', 'grade|Grade|text', 'description|Description|textarea'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'cost_center', module: 'organization', label: 'Cost center',
    fields: ['code|Code|text|rl', 'name|Name|text|rl', 'owner|Budget owner|employee|l', 'budget|Annual budget|money|l'],
    access: { all: [...HR, ...FIN], write: [...HRM, 'finance_manager'] } }),
  resource({ kind: 'policy', module: 'organization', label: 'Company policy', plural: 'Company policies',
    fields: ['title|Title|text|rl', 'category|Category|select|rlf|conduct,security,leave,expenses,health_safety,other', 'effective_from|Effective from|date|l', 'summary|Summary|textarea|r', 'document|Document|file'],
    statuses: ['draft', 'published', 'archived'],
    actions: [{ to: 'published', label: 'Publish', from: ['draft', 'archived'], roles: HRM }, { to: 'archived', label: 'Archive', from: ['published'], roles: HRM }],
    access: { all: HR, write: HRM, readStatus: { everyone: ['published'] } } }),

  // ───────── Employee extras
  resource({ kind: 'employee_detail', module: 'employees', label: 'Personal details', plural: 'Personal details',
    fields: ['birth_date|Date of birth|date|', 'gender|Gender|text', 'nationality|Nationality|text', 'phone|Phone|text', 'personal_email|Personal email|email', 'address|Home address|textarea', 'national_id|National ID / tax code|text|s', 'location|Work location|ref:work_location', 'position|Position|ref:position', 'probation_end|Probation ends|date', 'employment_type|Employment type|select|f|full_time,part_time,contractor,intern'],
    unique: true, selfEdit: ['phone', 'personal_email', 'address', 'gender', 'nationality'],
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true } }),
  resource({ kind: 'emergency_contact', module: 'employees', label: 'Emergency contact',
    fields: ['name|Name|text|rl', 'relationship|Relationship|text|l', 'phone|Phone|text|rl', 'email|Email|email'],
    access: { all: HR, write: HR, own: true, selfWrite: true } }),
  resource({ kind: 'bank_account', module: 'employees', label: 'Bank account',
    fields: ['bank_name|Bank|text|rl', 'account_holder|Account holder|text|r', 'iban|IBAN / account no.|text|rls', 'swift|BIC / SWIFT|text'],
    sensitive: true, access: { all: PAY, write: PAY, own: true, selfWrite: true } }),
  resource({ kind: 'salary_record', module: 'employees', label: 'Salary record',
    fields: ['effective_from|Effective from|date|rl', 'amount|Base salary|money|rls', 'period|Period|select|rl|monthly,annual,hourly', 'currency|Currency|text|r', 'reason|Reason|text|l'],
    sensitive: true, access: { all: PAY, write: PAY, own: true } }),
  resource({ kind: 'custom_field', module: 'employees', label: 'Custom field definition',
    fields: ['name|Field name|text|rl', 'type|Type|select|rl|text,number,date,select', 'options|Options (comma separated)|text', 'applies_to|Applies to|select|l|employee'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'custom_value', module: 'employees', label: 'Custom field value',
    fields: ['field|Field|ref:custom_field|rl', 'value|Value|text|rl'],
    access: { all: HR, write: HR, own: true } }),
  resource({ kind: 'document', module: 'documents', label: 'Document',
    fields: ['title|Title|text|rl', 'category|Category|select|rlf|contract,certificate,identification,payslip,policy,other', 'file|File|file|r', 'expires_on|Expires on|date|l', 'visibility|Visibility|select|f|employee_and_hr,hr_only,company', 'version|Version|number|l', 'previous|Previous version|ref:document'],
    sensitive: true, statuses: ['active', 'archived'],
    actions: [{ to: 'archived', label: 'Archive', from: ['active'], roles: HR }, { to: 'active', label: 'Restore', from: ['archived'], roles: HR }],
    access: { all: HR, write: HR, own: true, selfWrite: true, companyVisibleField: 'visibility' } }),

  // ───────── Recruitment
  resource({ kind: 'job_opening', module: 'recruitment', label: 'Job opening',
    fields: ['title|Job title|text|rl', 'department|Department|text|lf', 'location|Location|text|l', 'employment_type|Type|select|lf|full_time,part_time,contractor,intern', 'openings|Positions|number|l', 'closes_on|Closes on|date|l', 'hiring_manager|Hiring manager|employee|l', 'description|Job description|textarea|r', 'requirements|Requirements|textarea'],
    statuses: ['draft', 'open', 'on_hold', 'closed'],
    actions: [{ to: 'open', label: 'Publish', from: ['draft', 'on_hold'], roles: REC }, { to: 'on_hold', label: 'Put on hold', from: ['open'], roles: REC }, { to: 'closed', label: 'Close', from: ['open', 'on_hold'], roles: REC }],
    access: { all: REC, write: REC } }),
  resource({ kind: 'candidate', module: 'recruitment', label: 'Candidate',
    fields: ['name|Full name|text|rl', 'email|Email|email|rl', 'phone|Phone|text|l', 'source|Source|select|lf|referral,job_board,linkedin,agency,website,other', 'cv|CV|file', 'notes|Notes|textarea', 'consent|GDPR consent recorded|bool|l'],
    sensitive: true, access: { all: REC, write: REC } }),
  resource({ kind: 'application', module: 'recruitment', label: 'Application',
    fields: ['candidate|Candidate|ref:candidate|rl', 'opening|Job opening|ref:job_opening|rl', 'applied_on|Applied on|date|l', 'rating|Rating (1–5)|number|l', 'notes|Notes|textarea'],
    statuses: ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'], stages: true,
    actions: ['screening', 'interview', 'offer', 'rejected'].map((to) => ({ to, label: to[0].toUpperCase() + to.slice(1), from: ['applied', 'screening', 'interview', 'offer'], roles: REC, note: to === 'rejected' })),
    access: { all: REC, write: REC } }),
  resource({ kind: 'interview', module: 'recruitment', label: 'Interview',
    fields: ['application|Application|ref:application|rl', 'scheduled_at|Date & time|datetime|rl', 'mode|Mode|select|lf|onsite,video,phone', 'interviewer|Interviewer|employee|rl', 'location|Location / link|text', 'score|Score (1–5)|number|l', 'feedback|Feedback|textarea', 'recommendation|Recommendation|select|l|strong_yes,yes,no,strong_no'],
    statuses: ['scheduled', 'completed', 'cancelled'],
    actions: [{ to: 'completed', label: 'Complete', from: ['scheduled'], roles: REC }, { to: 'cancelled', label: 'Cancel', from: ['scheduled'], roles: REC }],
    access: { all: REC, write: REC, ownerField: 'interviewer', selfWrite: false } }),
  resource({ kind: 'candidate_message', module: 'recruitment', label: 'Candidate message',
    fields: ['candidate|Candidate|ref:candidate|rl', 'subject|Subject|text|rl', 'body|Message|textarea|r', 'direction|Direction|select|l|outbound,inbound'],
    statuses: ['queued', 'sent'], access: { all: REC, write: REC } }),

  // ───────── Onboarding / offboarding
  resource({ kind: 'checklist_task', module: 'lifecycle', label: 'Lifecycle task',
    fields: ['title|Task|text|rl', 'employee|Employee|employee|rl', 'process|Process|select|rlf|onboarding,offboarding', 'category|Category|select|lf|documents,equipment,accounts,probation,training,asset_return,exit,other', 'assignee|Assignee|employee|l', 'due_on|Due on|date|l', 'notes|Notes|textarea'],
    statuses: ['todo', 'in_progress', 'done', 'blocked'],
    actions: [{ to: 'in_progress', label: 'Start', from: ['todo', 'blocked'], roles: HR }, { to: 'done', label: 'Complete', from: ['todo', 'in_progress', 'blocked'], roles: HR }, { to: 'blocked', label: 'Block', from: ['todo', 'in_progress'], roles: HR }],
    access: { all: HR, write: HR, own: true, team: true } }),
  resource({ kind: 'resignation', module: 'lifecycle', label: 'Resignation',
    fields: ['employee|Employee|employee|rl', 'notice_given_on|Notice given|date|rl', 'last_working_day|Last working day|date|rl', 'reason|Reason|textarea'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled'], actions: DECIDE,
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HRM } }),
  resource({ kind: 'termination', module: 'lifecycle', label: 'Termination',
    fields: ['employee|Employee|employee|rl', 'effective_on|Effective on|date|rl', 'type|Type|select|rl|dismissal,end_of_contract,redundancy,mutual_agreement,other', 'notes|Internal notes|textarea|s'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled'], actions: DECIDE, sensitive: true,
    access: { all: HRM, write: HRM, approve: ADM } }),
  resource({ kind: 'exit_interview', module: 'lifecycle', label: 'Exit interview',
    fields: ['employee|Employee|employee|rl', 'held_on|Held on|date|rl', 'interviewer|Interviewer|employee|l', 'primary_reason|Primary reason|select|lf|compensation,career,management,relocation,personal,other', 'would_return|Would return|bool|l', 'feedback|Feedback|textarea|s'],
    sensitive: true, access: { all: HRM, write: HRM } }),

  // ───────── Attendance
  resource({ kind: 'attendance_entry', module: 'attendance', label: 'Attendance entry', plural: 'Attendance entries',
    fields: ['employee|Employee|employee|rl', 'work_date|Date|date|rl', 'clock_in|Clock in|datetime|rl', 'clock_out|Clock out|datetime|l', 'break_minutes|Break (min)|number|l', 'source|Source|select|lf|web_clock,manual,device', 'location|Geolocation (opt-in)|text|s', 'note|Note|text'],
    statuses: ['open', 'pending', 'approved', 'rejected'],
    actions: [{ to: 'approved', label: 'Approve', from: ['pending'], roles: 'approver' }, { to: 'rejected', label: 'Reject', from: ['pending'], roles: 'approver', note: true }, { to: 'pending', label: 'Submit for approval', from: ['open'], roles: 'owner' }],
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HR } }),
  resource({ kind: 'attendance_correction', module: 'attendance', label: 'Attendance correction',
    fields: ['employee|Employee|employee|rl', 'work_date|Date|date|rl', 'proposed_in|Proposed clock in|datetime|r', 'proposed_out|Proposed clock out|datetime|r', 'reason|Reason|textarea|r'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled'], actions: SUBMIT,
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HR } }),
  resource({ kind: 'shift', module: 'attendance', label: 'Shift',
    fields: ['name|Shift|text|rl', 'starts_at|Starts (HH:MM)|text|rl', 'ends_at|Ends (HH:MM)|text|rl', 'break_minutes|Break (min)|number|l', 'color|Colour|select|l|blue,green,amber,red,violet'],
    access: { all: HR, write: HR, public: true } }),
  resource({ kind: 'shift_assignment', module: 'attendance', label: 'Shift assignment',
    fields: ['employee|Employee|employee|rl', 'shift|Shift|ref:shift|rl', 'work_date|Date|date|rlf'],
    access: { all: HR, write: [...HR, 'department_manager'], own: true, team: true, teamWrite: true } }),
  resource({ kind: 'work_schedule', module: 'attendance', label: 'Work schedule',
    fields: ['name|Schedule|text|rl', 'hours_per_day|Hours per day|number|rl', 'days|Working days|text|l', 'overtime_after_hours|Overtime after (h/day)|number|l', 'grace_minutes|Late grace (min)|number|l'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'holiday', module: 'attendance', label: 'Holiday',
    fields: ['name|Holiday|text|rl', 'date|Date|date|rl', 'country|Country|text|l', 'optional|Optional|bool|l'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'timesheet', module: 'attendance', label: 'Timesheet',
    fields: ['employee|Employee|employee|rl', 'week_start|Week starting|date|rl', 'project|Project / cost center|text|l', 'mon|Mon h|number', 'tue|Tue h|number', 'wed|Wed h|number', 'thu|Thu h|number', 'fri|Fri h|number', 'sat|Sat h|number', 'sun|Sun h|number', 'total|Total h|number|l'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled'], actions: SUBMIT,
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HR } }),

  // ───────── Leave
  resource({ kind: 'leave_type', module: 'leave', label: 'Leave type',
    fields: ['name|Leave type|text|rl', 'category|Category|select|rlf|annual,sick,parental,unpaid,special,custom', 'paid|Paid|bool|l', 'annual_days|Annual entitlement (days)|number|l', 'accrual|Accrual|select|l|none,monthly,annual', 'carry_forward_max|Carry forward max (days)|number|l', 'requires_document|Requires document|bool'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'leave_allocation', module: 'leave', label: 'Leave allocation',
    fields: ['employee|Employee|employee|rl', 'leave_type|Leave type|ref:leave_type|rl', 'year|Year|number|rl', 'days|Days|number|rl', 'source|Source|select|l|manual,accrual,carry_forward', 'note|Note|text'],
    access: { all: HR, write: HRM, own: true } }),
  resource({ kind: 'leave_request', module: 'leave', label: 'Leave request',
    fields: ['employee|Employee|employee|rl', 'leave_type|Leave type|ref:leave_type|rlf', 'from_date|From|date|rl', 'to_date|To|date|rl', 'days|Days|number|l', 'half_day|Half day|bool', 'reason|Reason|textarea', 'attachment|Attachment|file'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled'], actions: SUBMIT, calendar: true,
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HR } }),

  // ───────── Payroll
  resource({ kind: 'regulatory_package', module: 'payroll', label: 'Regulatory package',
    fields: ['country|Country (ISO)|text|rlf', 'name|Package|text|rl', 'version|Regulatory version|text|rl', 'effective_from|Effective from|date|rl', 'effective_to|Effective to|date|l', 'sources|Authoritative sources|textarea|r', 'engine|Calculation engine|text', 'notes|Notes|textarea'],
    statuses: ['draft', 'under_review', 'verified', 'retired'],
    actions: [{ to: 'under_review', label: 'Send for review', from: ['draft'], roles: PAY }, { to: 'verified', label: 'Mark verified', from: ['under_review'], roles: ADM, note: true }, { to: 'retired', label: 'Retire', from: ['verified'], roles: ADM }],
    access: { all: PAY, write: PAY } }),
  resource({ kind: 'salary_component', module: 'payroll', label: 'Salary component',
    fields: ['name|Component|text|rl', 'type|Type|select|rlf|earning,allowance,bonus,deduction,employer_contribution,employee_contribution,overtime', 'calculation|Calculation|select|rl|fixed,percent_of_base', 'amount|Amount / percent|number|rl', 'variable|Variable pay|bool|l', 'taxable|Taxable (company flag)|bool'],
    access: { all: PAY, write: PAY, public: false } }),
  resource({ kind: 'salary_structure', module: 'payroll', label: 'Salary structure',
    fields: ['name|Structure|text|rl', 'country|Country (ISO)|text|rl', 'currency|Currency|text|rl', 'components|Components (names, comma separated)|text|r', 'description|Description|textarea'],
    access: { all: PAY, write: PAY } }),
  resource({ kind: 'compensation', module: 'payroll', label: 'Employee compensation', plural: 'Employee compensation',
    fields: ['employee|Employee|employee|rl', 'structure|Salary structure|ref:salary_structure|rl', 'base_salary|Monthly base salary|money|rls', 'effective_from|Effective from|date|rl', 'country_fields|Country-specific fields (JSON)|textarea|s'],
    sensitive: true, access: { all: PAY, write: PAY, own: true } }),
  resource({ kind: 'payroll_period', module: 'payroll', label: 'Payroll period',
    fields: ['name|Period|text|rl', 'starts_on|Starts|date|rl', 'ends_on|Ends|date|rl', 'pay_date|Pay date|date|l', 'country|Country (ISO)|text|rl', 'totals|Totals|textarea'],
    statuses: ['draft', 'calculated', 'in_review', 'approved', 'paid', 'cancelled'], sensitive: true,
    actions: [{ to: 'in_review', label: 'Send for approval', from: ['calculated'], roles: PAY }, { to: 'approved', label: 'Approve', from: ['in_review'], roles: ADM, note: true }, { to: 'draft', label: 'Return to draft', from: ['calculated', 'in_review'], roles: PAY, note: true }, { to: 'paid', label: 'Mark paid', from: ['approved'], roles: [...PAY, 'finance_manager'] }],
    access: { all: [...PAY, 'finance_manager'], write: PAY } }),
  resource({ kind: 'payroll_entry', module: 'payroll', label: 'Payroll entry', plural: 'Payroll entries',
    fields: ['period|Period|ref:payroll_period|rl', 'employee|Employee|employee|rl', 'gross|Gross|money|rls', 'deductions|Company deductions|money|ls', 'statutory|Statutory status|text|l', 'net|Net (pre-statutory)|money|rls', 'breakdown|Breakdown|textarea|s'],
    sensitive: true, readonlyApi: true, access: { all: [...PAY, 'finance_manager'] } }),
  resource({ kind: 'payroll_adjustment', module: 'payroll', label: 'Payroll adjustment',
    fields: ['period|Period|ref:payroll_period|rl', 'employee|Employee|employee|rl', 'type|Type|select|rl|bonus,deduction,correction,overtime', 'amount|Amount|money|rls', 'reason|Reason|text|r'],
    sensitive: true, access: { all: PAY, write: PAY } }),
  resource({ kind: 'payslip', module: 'payroll', label: 'Payslip',
    fields: ['period|Period|ref:payroll_period|rl', 'employee|Employee|employee|rl', 'gross|Gross|money|ls', 'deductions|Deductions|money|ls', 'net|Net|money|ls', 'statutory|Statutory status|text|l', 'breakdown|Breakdown|textarea|s'],
    sensitive: true, readonlyApi: true, access: { all: PAY, own: true } }),
  resource({ kind: 'payment', module: 'payroll', label: 'Payment record',
    fields: ['period|Period|ref:payroll_period|rl', 'employee|Employee|employee|rl', 'amount|Amount|money|rls', 'method|Method|select|l|bank_transfer,cash,other', 'reference|Bank reference|text|l', 'paid_on|Paid on|date|l'],
    statuses: ['pending', 'paid', 'failed'], sensitive: true,
    actions: [{ to: 'paid', label: 'Mark paid', from: ['pending', 'failed'], roles: [...PAY, 'finance_manager'] }, { to: 'failed', label: 'Mark failed', from: ['pending'], roles: [...PAY, 'finance_manager'], note: true }],
    access: { all: [...PAY, 'finance_manager'], write: [...PAY, 'finance_manager'], own: true } }),

  // ───────── Expenses
  resource({ kind: 'expense_category', module: 'expenses', label: 'Expense category', plural: 'Expense categories',
    fields: ['name|Category|text|rl', 'gl_code|Accounting code|text|l', 'limit|Per-claim limit|money|l', 'receipt_required|Receipt required|bool|l', 'mileage_rate|Mileage rate per km|number'],
    access: { all: [...HR, ...FIN], write: FIN, public: true } }),
  resource({ kind: 'expense_claim', module: 'expenses', label: 'Expense claim',
    fields: ['employee|Employee|employee|rl', 'category|Category|ref:expense_category|rlf', 'expense_date|Date|date|rl', 'amount|Amount|money|rl', 'currency|Currency|text|r', 'merchant|Merchant|text|l', 'description|Description|textarea', 'receipt|Receipt|file'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled', 'reimbursed'],
    actions: [...SUBMIT, { to: 'reimbursed', label: 'Mark reimbursed', from: ['approved'], roles: FIN }],
    access: { all: FIN, write: FIN, own: true, team: true, selfWrite: true, approve: FIN } }),
  resource({ kind: 'mileage_claim', module: 'expenses', label: 'Mileage claim',
    fields: ['employee|Employee|employee|rl', 'trip_date|Date|date|rl', 'origin|From|text|r', 'destination|To|text|r', 'distance_km|Distance (km)|number|rl', 'rate|Rate per km|number|r', 'amount|Amount|money|l', 'purpose|Purpose|text'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled', 'reimbursed'],
    actions: [...SUBMIT, { to: 'reimbursed', label: 'Mark reimbursed', from: ['approved'], roles: FIN }],
    access: { all: FIN, write: FIN, own: true, team: true, selfWrite: true, approve: FIN } }),

  // ───────── Performance
  resource({ kind: 'review_cycle', module: 'performance', label: 'Review cycle',
    fields: ['name|Cycle|text|rl', 'starts_on|Starts|date|rl', 'ends_on|Ends|date|rl', 'type|Type|select|l|annual,mid_year,probation,360'],
    statuses: ['planned', 'active', 'closed'],
    actions: [{ to: 'active', label: 'Launch', from: ['planned'], roles: HRM }, { to: 'closed', label: 'Close', from: ['active'], roles: HRM }],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'review', module: 'performance', label: 'Performance review',
    fields: ['employee|Employee|employee|rl', 'cycle|Cycle|ref:review_cycle|rlf', 'reviewer|Reviewer|employee|l', 'self_rating|Self rating (1–5)|number|l', 'self_comments|Self assessment|textarea', 'manager_rating|Manager rating (1–5)|number|l', 'manager_comments|Manager evaluation|textarea', 'outcome|Outcome|select|l|exceeds,meets,partially_meets,below'],
    statuses: ['draft', 'self_review', 'manager_review', 'completed'],
    actions: [{ to: 'self_review', label: 'Open self review', from: ['draft'], roles: HRM }, { to: 'manager_review', label: 'Submit self review', from: ['self_review'], roles: 'owner' }, { to: 'completed', label: 'Complete review', from: ['manager_review'], roles: 'approver' }],
    access: { all: HR, write: HRM, own: true, team: true, approve: HRM, teamWrite: true } }),
  resource({ kind: 'objective', module: 'performance', label: 'Objective',
    fields: ['title|Objective|text|rl', 'employee|Employee|employee|rl', 'type|Type|select|lf|goal,okr', 'key_results|Key results|textarea', 'progress|Progress %|number|l', 'due_on|Due on|date|l', 'cycle|Cycle|ref:review_cycle'],
    statuses: ['active', 'achieved', 'missed', 'cancelled'],
    actions: [{ to: 'achieved', label: 'Mark achieved', from: ['active'], roles: 'owner' }, { to: 'missed', label: 'Mark missed', from: ['active'], roles: 'approver' }, { to: 'cancelled', label: 'Cancel', from: ['active'], roles: 'owner' }],
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HR, teamWrite: true } }),
  resource({ kind: 'competency', module: 'performance', label: 'Competency', plural: 'Competencies',
    fields: ['name|Competency|text|rl', 'category|Category|text|l', 'description|Description|textarea'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'competency_assessment', module: 'performance', label: 'Competency assessment',
    fields: ['employee|Employee|employee|rl', 'competency|Competency|ref:competency|rl', 'level|Level (1–5)|number|rl', 'cycle|Cycle|ref:review_cycle|l', 'comment|Comment|textarea'],
    access: { all: HR, write: HRM, own: true, team: true, teamWrite: true } }),
  resource({ kind: 'feedback', module: 'performance', label: 'Feedback', plural: 'Feedback',
    fields: ['employee|About employee|employee|rl', 'type|Type|select|lf|praise,constructive,360', 'message|Message|textarea|r'],
    access: { all: HRM, write: HR, own: true, team: true, selfWrite: true, teamWrite: true, authorOnly: true } }),

  // ───────── Training
  resource({ kind: 'training_provider', module: 'training', label: 'Training provider',
    fields: ['name|Provider|text|rl', 'contact|Contact|text|l', 'email|Email|email', 'website|Website|text'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'course', module: 'training', label: 'Course',
    fields: ['title|Course|text|rl', 'provider|Provider|ref:training_provider|l', 'category|Category|text|lf', 'duration_hours|Duration (h)|number|l', 'cost|Cost|money|l', 'description|Description|textarea'],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'training_session', module: 'training', label: 'Training session',
    fields: ['course|Course|ref:course|rl', 'starts_at|Starts|datetime|rl', 'ends_at|Ends|datetime|l', 'location|Location|text|l', 'capacity|Capacity|number|l'],
    statuses: ['scheduled', 'completed', 'cancelled'],
    actions: [{ to: 'completed', label: 'Complete', from: ['scheduled'], roles: HRM }, { to: 'cancelled', label: 'Cancel', from: ['scheduled'], roles: HRM }],
    access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'enrolment', module: 'training', label: 'Enrolment',
    fields: ['employee|Employee|employee|rl', 'session|Session|ref:training_session|rl', 'note|Note|text'],
    statuses: ['requested', 'approved', 'rejected', 'completed', 'cancelled'],
    actions: [{ to: 'approved', label: 'Approve', from: ['requested'], roles: 'approver' }, { to: 'rejected', label: 'Reject', from: ['requested'], roles: 'approver', note: true }, { to: 'completed', label: 'Mark completed', from: ['approved'], roles: HRM }, { to: 'cancelled', label: 'Cancel', from: ['requested', 'approved'], roles: 'owner' }],
    initial: 'requested', access: { all: HR, write: HR, own: true, team: true, selfWrite: true, approve: HR } }),
  resource({ kind: 'certification', module: 'training', label: 'Certification',
    fields: ['employee|Employee|employee|rl', 'name|Certification|text|rl', 'issuer|Issuer|text|l', 'issued_on|Issued|date|l', 'expires_on|Expires|date|rl', 'file|Certificate|file'],
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true } }),
  resource({ kind: 'skill', module: 'training', label: 'Skill',
    fields: ['name|Skill|text|rl', 'category|Category|text|lf'], access: { all: HR, write: HRM, public: true } }),
  resource({ kind: 'employee_skill', module: 'training', label: 'Employee skill',
    fields: ['employee|Employee|employee|rl', 'skill|Skill|ref:skill|rl', 'level|Level (1–5)|number|rl'],
    access: { all: HR, write: HR, own: true, team: true, selfWrite: true } }),
  resource({ kind: 'development_plan', module: 'training', label: 'Development plan',
    fields: ['employee|Employee|employee|rl', 'title|Plan|text|rl', 'goals|Development goals|textarea|r', 'target_date|Target date|date|l'],
    statuses: ['active', 'completed', 'cancelled'],
    actions: [{ to: 'completed', label: 'Complete', from: ['active'], roles: HR }, { to: 'cancelled', label: 'Cancel', from: ['active'], roles: HR }],
    access: { all: HR, write: HR, own: true, team: true, teamWrite: true } }),
  resource({ kind: 'training_budget', module: 'training', label: 'Training budget',
    fields: ['name|Budget|text|rl', 'year|Year|number|rl', 'department|Department|text|l', 'amount|Budget|money|rl', 'currency|Currency|text'],
    access: { all: [...HR, ...FIN], write: HRM } }),

  // ───────── Assets
  resource({ kind: 'asset', module: 'assets', label: 'Asset',
    fields: ['tag|Asset tag|text|rl', 'name|Name|text|rl', 'type|Type|select|rlf|computer,phone,vehicle,monitor,furniture,other', 'serial|Serial no.|text|l', 'purchase_date|Purchased|date|l', 'cost|Cost|money', 'location|Location|text|l'],
    statuses: ['available', 'assigned', 'maintenance', 'retired'],
    actions: [{ to: 'maintenance', label: 'Send to maintenance', from: ['available'], roles: HR }, { to: 'available', label: 'Mark available', from: ['maintenance'], roles: HR }, { to: 'retired', label: 'Retire', from: ['available', 'maintenance'], roles: HR }],
    initial: 'available', access: { all: HR, write: HR, public: true } }),
  resource({ kind: 'asset_assignment', module: 'assets', label: 'Asset assignment',
    fields: ['asset|Asset|ref:asset|rl', 'employee|Employee|employee|rl', 'assigned_on|Assigned on|date|rl', 'returned_on|Returned on|date|l', 'condition_out|Condition at hand-out|text', 'condition_in|Condition at return|text'],
    statuses: ['assigned', 'return_requested', 'returned'],
    actions: [{ to: 'return_requested', label: 'Request return', from: ['assigned'], roles: HR }, { to: 'returned', label: 'Confirm return', from: ['assigned', 'return_requested'], roles: HR }],
    initial: 'assigned', access: { all: HR, write: HR, own: true, team: true } }),
  resource({ kind: 'asset_maintenance', module: 'assets', label: 'Maintenance record',
    fields: ['asset|Asset|ref:asset|rl', 'performed_on|Date|date|rl', 'description|Work performed|textarea|r', 'cost|Cost|money|l', 'next_due|Next due|date|l'],
    access: { all: HR, write: HR } }),

  // ───────── Self-service
  resource({ kind: 'hr_request', module: 'portal', label: 'HR request',
    fields: ['subject|Subject|text|rl', 'category|Category|select|rlf|employment_certificate,address_change,payslip_copy,equipment,benefits,other', 'details|Details|textarea|r'],
    statuses: ['draft', 'submitted', 'approved', 'rejected', 'cancelled'], actions: DECIDE,
    access: { all: HR, write: HR, own: true, selfWrite: true, approve: HR } }),

  // ───────── Workflow, notifications
  resource({ kind: 'approval_chain', module: 'workflow', label: 'Approval chain',
    fields: ['resource|Applies to|select|rlf|leave_request,expense_claim,mileage_claim,timesheet,attendance_correction,resignation|', 'steps|Approver roles in order (comma separated)|text|rl', 'description|Description|textarea'],
    access: { all: HRM, write: ADM } }),
]

export const BY_KIND = Object.fromEntries(RESOURCES.map((r) => [r.kind, r]))
export const initialStatus = (r) => r.initial ?? r.statuses[0] ?? null
export const MODULES = {
  organization: 'Organization', employees: 'Employees', documents: 'Documents', recruitment: 'Recruitment',
  lifecycle: 'Onboarding & offboarding', attendance: 'Attendance', leave: 'Leave', payroll: 'Payroll',
  portal: 'Self-service', expenses: 'Expenses', performance: 'Performance', training: 'Training', assets: 'Assets', workflow: 'Workflow',
}
export function enumOptions(f) {
  return f.options?.filter(Boolean) ?? []
}
