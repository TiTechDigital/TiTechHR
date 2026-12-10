import nodemailer from 'nodemailer'
import { transaction } from './db.mjs'

/** Sends queued outbox messages over SMTP when SMTP_URL is configured. */
export async function deliverOutbox(pool) {
  if (!process.env.SMTP_URL) return { skipped: 'SMTP_URL not configured' }
  const transport = nodemailer.createTransport(process.env.SMTP_URL)
  const from = process.env.HR_MAIL_FROM ?? 'TiTech HRMS <no-reply@localhost>'
  const { rows: companies } = await pool.query(
    'SELECT id AS company_id, tenant_id FROM hr.companies'
  )
  let sent = 0
  let failed = 0
  for (const scope of companies) {
    await transaction(pool, scope, async (db) => {
      const { rows } = await db.query(
        `SELECT o.id, o.subject, o.body, u.email FROM hr.email_outbox o JOIN hr.users u ON u.id = o.user_id
         WHERE o.status = 'queued' ORDER BY o.created_at LIMIT 50 FOR UPDATE OF o SKIP LOCKED`
      )
      for (const message of rows) {
        try {
          await transport.sendMail({
            from,
            to: message.email,
            subject: message.subject,
            text: message.body,
          })
          await db.query(
            "UPDATE hr.email_outbox SET status = 'sent' WHERE id = $1",
            [message.id]
          )
          sent += 1
        } catch (error) {
          console.error('Email delivery failed', {
            code: error.code ?? error.name,
          })
          await db.query(
            "UPDATE hr.email_outbox SET status = 'failed' WHERE id = $1",
            [message.id]
          )
          failed += 1
        }
      }
    })
  }
  return { sent, failed }
}
