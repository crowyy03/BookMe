import { exec } from 'child_process';
import { promisify } from 'util';
import { readdir, unlink } from 'fs/promises';
import { join } from 'path';
import { config } from '../config.js';

const execAsync = promisify(exec);

export async function processBackup(): Promise<void> {
  const dir = config.backupDir;
  const url = config.databaseUrl;
  if (!url) {
    console.warn('DATABASE_URL not set, skip backup');
    return;
  }
  const filename = `backup_${new Date().toISOString().replace(/[:.]/g, '-')}.sql`;
  const filepath = join(dir, filename);
  await execAsync(`pg_dump "${url}" -f "${filepath}"`, { maxBuffer: 10 * 1024 * 1024 });
  const retention = config.backupRetentionDays;
  const files = await readdir(dir);
  const prefix = 'backup_';
  const toDelete: string[] = [];
  const now = Date.now();
  for (const f of files) {
    if (!f.startsWith(prefix) || !f.endsWith('.sql')) continue;
    const stat = await import('fs/promises').then((fs) => fs.stat(join(dir, f)));
    if (now - stat.mtimeMs > retention * 86400 * 1000) toDelete.push(join(dir, f));
  }
  for (const p of toDelete) {
    await unlink(p).catch(() => {});
  }
}
