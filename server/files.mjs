import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { BY_KIND } from '../shared/resources.mjs'
import { HttpError, json } from './http.mjs'
import { audit, readScope } from './records.mjs'

const MAX = 5 * 1024 * 1024
const ALLOWED = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'text/plain': null,
  'text/csv': null,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
    0x50, 0x4b,
  ],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
    0x50, 0x4b,
  ],
}
const storage = () => path.resolve(process.env.HR_STORAGE_DIR ?? 'storage')

export async function upload(db, session, request) {
  const mime = (request.headers['content-type'] ?? '').split(';')[0]
  if (!(mime in ALLOWED))
    throw new HttpError(
      415,
      'Allowed files: PDF, PNG, JPEG, DOCX, XLSX, TXT, CSV'
    )
  const name =
    decodeURIComponent(String(request.headers['x-file-name'] ?? 'file'))
      .replace(/[^\w.\- ]/g, '_')
      .slice(0, 120) || 'file'
  const chunks = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > MAX) {
      request.resume()
      throw new HttpError(413, 'Files are limited to 5 MB')
    }
    chunks.push(chunk)
  }
  const buffer = Buffer.concat(chunks)
  if (!buffer.length) throw new HttpError(400, 'The file is empty')
  const magic = ALLOWED[mime]
  if (magic && !magic.every((b, i) => buffer[i] === b))
    throw new HttpError(415, 'File content does not match its type')
  const key = randomBytes(24).toString('hex')
  await mkdir(storage(), { recursive: true, mode: 0o700 })
  await writeFile(path.join(storage(), key), buffer, { mode: 0o600 })
  const { rows } = await db.query(
    `INSERT INTO hr.files (tenant_id, company_id, name, mime, size, sha256, storage_key, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, name, size`,
    [
      session.tenant_id,
      session.company_id,
      name,
      mime,
      buffer.length,
      createHash('sha256').update(buffer).digest('hex'),
      key,
      session.user_id,
    ]
  )
  await audit(db, session, 'file.uploaded', rows[0].id)
  return rows[0]
}

export async function download(db, session, id, response) {
  const { rows } = await db.query('SELECT * FROM hr.files WHERE id = $1', [id])
  const file = rows[0]
  if (!file) throw new HttpError(404, 'File not found')
  let allowed = file.uploaded_by === session.user_id
  for (const resource of Object.values(BY_KIND)) {
    if (allowed || !resource.fields.some((f) => f.type === 'file')) continue
    const values = [id]
    const scope = await readScope(db, session, resource, values)
    const found = await db.query(
      `SELECT 1 FROM hr.records r WHERE r.kind = $${values.push(resource.kind)} AND ${scope} AND r.data::text LIKE '%' || $1 || '%' LIMIT 1`,
      values
    )
    allowed = found.rowCount > 0
  }
  if (!allowed) throw new HttpError(404, 'File not found')
  await audit(db, session, 'file.downloaded', id)
  const body = await readFile(path.join(storage(), file.storage_key))
  response.writeHead(200, {
    'Content-Type': file.mime,
    'Content-Length': body.length,
    'Content-Disposition': `attachment; filename="${file.name.replace(/"/g, '')}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  })
  response.end(body)
}
export { json }
