import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { database, transaction } from './db.mjs'

const pool = database(process.env.DATABASE_ADMIN_URL)
const directory = new URL('./migrations/', import.meta.url)
try {
  await transaction(pool, null, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(731450508)')
    await db.query(`CREATE TABLE IF NOT EXISTS public.hr_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`)
    const files = (await readdir(directory))
      .filter((name) => name.endsWith('.sql'))
      .sort()
    for (const name of files) {
      const sql = await readFile(new URL(name, directory), 'utf8')
      const checksum = createHash('sha256').update(sql).digest('hex')
      const {
        rows: [previous],
      } = await db.query(
        'SELECT checksum FROM public.hr_migrations WHERE name = $1',
        [name]
      )
      if (previous) {
        if (previous.checksum !== checksum)
          throw new Error(`Applied migration was changed: ${name}`)
        continue
      }
      await db.query(sql)
      await db.query(
        'INSERT INTO public.hr_migrations (name, checksum) VALUES ($1, $2)',
        [name, checksum]
      )
      console.log(`Applied ${name}`)
    }
  })
} finally {
  await pool.end()
}
