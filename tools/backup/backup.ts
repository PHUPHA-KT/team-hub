import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, posix } from 'node:path'
import { pathToFileURL } from 'node:url'
import { dumpAll } from '../../src/lib/backup/dump'
import { bkkToday } from '../../src/lib/newstory/schedule'

export type BackupEnv = {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  BACKUP_EMAIL?: string
  BACKUP_PASSWORD?: string
  BACKUP_REPO_DIR?: string
}

export type BackupIo = {
  connect(url: string, anonKey: string): SupabaseClient
  writeFile(path: string, content: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  mkdir(path: string): Promise<void>
  print(s: string): void
  now(): Date
}

async function writeAtomic(io: BackupIo, path: string, content: string): Promise<void> {
  await io.mkdir(dirname(path))
  const tmp = `${path}.tmp`
  await io.writeFile(tmp, content)
  await io.rename(tmp, path)
}

/** Signs in as the backup account, dumps every table, writes the files, then reports to the app. */
export async function runBackup(env: BackupEnv, io: BackupIo): Promise<number> {
  try {
    const { SUPABASE_URL, SUPABASE_ANON_KEY, BACKUP_EMAIL, BACKUP_PASSWORD, BACKUP_REPO_DIR } = env
    for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_ANON_KEY, BACKUP_EMAIL, BACKUP_PASSWORD, BACKUP_REPO_DIR })) {
      if (!v) throw new Error(`${k} is empty`)
    }
    const client = io.connect(SUPABASE_URL!, SUPABASE_ANON_KEY!)
    const { error: loginError } = await client.auth.signInWithPassword({ email: BACKUP_EMAIL!, password: BACKUP_PASSWORD! })
    if (loginError) throw new Error(`login failed: ${loginError.message}`)

    const { data: isBackup, error: flagError } = await client.rpc('is_backup')
    if (flagError || isBackup !== true) throw new Error('บัญชีนี้ยังไม่ได้ตั้งเป็น backup (หลังบ้าน › บัญชี)')

    const dump = await dumpAll(client)
    const counts = Object.fromEntries(Object.entries(dump.tables).map(([t, rows]) => [t, rows.length]))
    // coin_platforms is seeded, so 0 rows means RLS hid everything (account not flagged backup)
    if (!counts.coin_platforms) throw new Error('backup อ่านข้อมูลไม่ได้ (บัญชีนี้ยังไม่ได้ตั้งเป็น backup?)')

    const date = bkkToday(io.now())
    const base = posix.join(BACKUP_REPO_DIR!, 'team-hub')
    const json = JSON.stringify(dump, null, 2) + '\n'
    await writeAtomic(io, posix.join(base, 'history', date.slice(0, 4), `${date}.json`), json)
    await writeAtomic(io, posix.join(base, 'latest.json'), json)

    const { error: rpcError } = await client.rpc('record_backup', { p_counts: counts })
    if (rpcError) throw new Error(`record_backup failed: ${rpcError.message}`)
    io.print(`OK ${JSON.stringify(counts)}`)
    return 0
  } catch (e) {
    io.print(`FAIL ${e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)}`)
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io: BackupIo = {
    connect: (url, key) => createClient(url, key, { auth: { persistSession: false } }),
    writeFile: (p, c) => writeFile(p, c, 'utf8'),
    rename,
    mkdir: (p) => mkdir(p, { recursive: true }).then(() => undefined),
    print: (s) => console.log(s),
    now: () => new Date(),
  }
  process.exitCode = await runBackup(process.env, io)
}
