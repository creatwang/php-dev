import { readdir, stat } from "node:fs/promises";
import path from "node:path";

export interface LaravelLogTarget {
  file: string;
  exists: boolean;
}

const dailyName = /^laravel-\d{4}-\d{2}-\d{2}\.log$/i;

export function laravelLogsDir(publicDir: string): string {
  return path.join(path.dirname(publicDir), "storage", "logs");
}

export async function resolveLaravelLog(
  logsDir: string,
  now = new Date(),
): Promise<LaravelLogTarget> {
  const single = path.join(logsDir, "laravel.log");
  const today = path.join(logsDir, dailyFileName(now));
  const names = await listLogNames(logsDir);
  const todayExists = names.includes(path.basename(today));
  const singleExists = names.includes("laravel.log");
  const hasDaily = names.some((name) => dailyName.test(name));

  if (todayExists && singleExists) {
    const newer = await newerFile(today, single);
    return { file: newer, exists: true };
  }
  if (todayExists) return { file: today, exists: true };
  if (hasDaily) return { file: today, exists: false };
  if (singleExists) return { file: single, exists: true };
  return { file: single, exists: false };
}

function dailyFileName(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `laravel-${year}-${month}-${day}.log`;
}

async function listLogNames(logsDir: string): Promise<string[]> {
  try {
    return await readdir(logsDir);
  } catch {
    return [];
  }
}

async function newerFile(left: string, right: string): Promise<string> {
  const [leftStat, rightStat] = await Promise.all([stat(left), stat(right)]);
  return rightStat.mtimeMs > leftStat.mtimeMs ? right : left;
}
