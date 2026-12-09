import pg from 'pg'

export function database(connectionString) {
  if (!connectionString) throw new Error('Database connection URL is required')
  return new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  })
}

export async function transaction(pool, scope, work) {
  const client = await pool.connect()
  let discard = false
  try {
    await client.query('BEGIN')
    if (scope) {
      await client.query(
        "SELECT set_config('app.tenant_id', $1, true), set_config('app.company_id', $2, true)",
        [scope.tenant_id, scope.company_id]
      )
    }
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      discard = true
    }
    throw error
  } finally {
    client.release(discard)
  }
}
