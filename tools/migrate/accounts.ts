export type Queryable = { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }

export type AccountsResult = { toCopy: string[]; skippedExisting: string[]; copied: number }

type Row = Record<string, unknown>

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`

/** Columns of auth.<table> in the new project that accept an explicit value. */
async function writableColumns(db: Queryable, table: string): Promise<string[]> {
  const { rows } = await db.query(
    `select column_name from information_schema.columns
      where table_schema = 'auth' and table_name = $1
        and is_generated = 'NEVER' and coalesce(identity_generation, '') <> 'ALWAYS'
      order by ordinal_position`,
    [table],
  )
  return rows.map((r: Row) => String(r.column_name))
}

async function insertRow(db: Queryable, table: string, writable: string[], row: Row): Promise<void> {
  // only columns present in the source row: a missing key would become an explicit NULL
  const cols = writable.filter((c) => Object.prototype.hasOwnProperty.call(row, c))
  const list = cols.map(quote).join(', ')
  await db.query(
    `insert into auth.${table} (${list}) select ${list} from jsonb_populate_record(null::auth.${table}, $1::jsonb)`,
    [JSON.stringify(row)],
  )
}

/**
 * Copy auth.users + auth.identities from the old project into the new one.
 * The old DB only ever receives `select`. Users whose id or email already exists
 * in the new DB are skipped. Writes run in one transaction and only with `write`.
 * `profiles` rows come from the handle_new_user trigger, not from here.
 */
export async function copyAccounts(oldDb: Queryable, newDb: Queryable, opts: { write: boolean }): Promise<AccountsResult> {
  // Postgres serialises every value (timestamps keep microseconds and their zone), so rows never pass through JS Dates.
  const users = (await oldDb.query('select to_jsonb(u) as j from auth.users u order by u.created_at')).rows.map((r: Row) => r.j as Row)
  const identities = (await oldDb.query('select to_jsonb(i) as j from auth.identities i')).rows.map((r: Row) => r.j as Row)
  const existing = (await newDb.query('select id, email from auth.users')).rows as Row[]

  const ids = new Set(existing.map((r) => String(r.id)))
  const emails = new Set(existing.filter((r) => r.email).map((r) => String(r.email).toLowerCase()))

  const copy: Row[] = []
  const toCopy: string[] = []
  const skippedExisting: string[] = []
  for (const u of users) {
    const email = u.email ? String(u.email) : ''
    const label = email || String(u.id)
    if (ids.has(String(u.id)) || (email && emails.has(email.toLowerCase()))) skippedExisting.push(label)
    else {
      copy.push(u)
      toCopy.push(label)
    }
  }

  if (!opts.write || copy.length === 0) return { toCopy, skippedExisting, copied: 0 }

  const copyIds = new Set(copy.map((u) => String(u.id)))
  const copyIdentities = identities.filter((i) => copyIds.has(String(i.user_id)))
  const userCols = await writableColumns(newDb, 'users')
  const identityCols = await writableColumns(newDb, 'identities')

  await newDb.query('begin')
  try {
    for (const u of copy) await insertRow(newDb, 'users', userCols, u)
    for (const i of copyIdentities) await insertRow(newDb, 'identities', identityCols, i)
    await newDb.query('commit')
  } catch (e) {
    await newDb.query('rollback')
    throw e
  }
  return { toCopy, skippedExisting, copied: copy.length }
}
