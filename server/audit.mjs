export async function audit(db, session, action, resourceId) {
  await db.query(
    `INSERT INTO hr.audit_events (tenant_id, company_id, actor_id, action, resource_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [session.tenant_id, session.company_id, session.user_id, action, resourceId]
  )
}
