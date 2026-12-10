import { reminders } from './actions.mjs'
import { database, transaction } from './db.mjs'
import { deliverOutbox } from './mailer.mjs'

/** Hourly background job: generates deduplicated reminders for every company. */
const pool = database(process.env.DATABASE_URL)
const interval = Number(process.env.HR_WORKER_INTERVAL_MS ?? 3_600_000)

async function tick() {
  const { rows } = await pool.query(
    'SELECT id AS company_id, tenant_id FROM hr.companies'
  )
  for (const scope of rows) {
    try {
      const result = await transaction(pool, scope, (db) =>
        reminders(db, scope)
      )
      if (result.created)
        console.log(`Company ${scope.company_id}: ${result.created} reminders`)
    } catch (error) {
      console.error('Reminder run failed', { code: error.code ?? error.name })
    }
  }
  try {
    const mail = await deliverOutbox(pool)
    if (mail.sent || mail.failed)
      console.log(`Email: ${mail.sent} sent, ${mail.failed} failed`)
  } catch (error) {
    console.error('Email run failed', { code: error.code ?? error.name })
  }
}

await tick()
if (process.argv.includes('--once')) await pool.end()
else {
  const timer = setInterval(() => void tick(), interval)
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      clearInterval(timer)
      void pool.end()
    })
  }
}
