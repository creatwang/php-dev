import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

const projectSchema = z.object({
  name: z.string().min(1),
  publicDir: z.string().min(1),
});

export const defaultFastcgiPort = 4523;
export const httpPort = 80;
export const xdebugPort = 9003;

export const configSchema = z.object({
  nginxDir: z.string().min(1),
  nginxVersion: z.string().optional(),
  phpCgi: z.string().min(1),
  host: z.string(),
  projects: z.array(projectSchema).min(1),
  queuePicks: z.record(z.array(z.string())).optional(),
  fastcgiPort: z.number().int().min(1).max(65535).optional(),
  lastProject: z.string().min(1).optional(),
});

export type Project = z.infer<typeof projectSchema>;
export type AppConfig = z.infer<typeof configSchema>;

export function appHome(): string {
  return path.join(os.homedir(), ".php-dev");
}

export function legacyAppHome(): string {
  return path.join(os.homedir(), ".yn-php-dev");
}

export function configPath(): string {
  return path.join(appHome(), "config.json");
}

export function isManagedNginxDir(
  nginxDir: string,
  homes: string[] = [appHome(), legacyAppHome()],
): boolean {
  return homes.some((home) => isPathInside(nginxDir, home));
}

function isPathInside(target: string, parent: string): boolean {
  const child = pathKey(target);
  const root = pathKey(parent);
  return child === root || child.startsWith(`${root}/`);
}

function pathKey(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function fastcgiPortOf(config?: Pick<AppConfig, "fastcgiPort"> | null): number {
  return config?.fastcgiPort ?? defaultFastcgiPort;
}

export function parseFastcgiPort(raw: string): number {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) {
    throw new Error("端口必须是 1 到 65535 的整数");
  }
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("端口必须是 1 到 65535 的整数");
  }
  if (port === httpPort) {
    throw new Error("80 是站点 HTTP 端口，不能给 php-cgi 用");
  }
  if (port === xdebugPort) {
    throw new Error("9003 是 Xdebug 端口，不能给 php-cgi 用");
  }
  return port;
}

export async function migrateLegacyHome(): Promise<void> {
  const nextHome = appHome();
  const prevHome = legacyAppHome();
  if (!existsSync(nextHome) && existsSync(prevHome)) {
    await rename(prevHome, nextHome);
  }

  const file = configPath();
  if (!existsSync(file)) return;

  let data: unknown;
  try {
    data = JSON.parse(await readFile(file, "utf8"));
  } catch {
    return;
  }
  if (!data || typeof data !== "object" || !("nginxDir" in data) || typeof data.nginxDir !== "string") {
    return;
  }

  const rewritten = rewriteLegacyHome(data.nginxDir, prevHome, nextHome);
  if (rewritten === data.nginxDir) return;
  await writeFile(file, `${JSON.stringify({ ...data, nginxDir: rewritten }, null, 2)}\n`, "utf8");
}

export async function loadConfig(): Promise<AppConfig | null> {
  await migrateLegacyHome();
  const file = configPath();
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`配置文件不是合法的 JSON：${file}\n请重新执行 pdev init`);
  }

  const parsed = configSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`配置文件缺少必要字段：${file}\n请重新执行 pdev init`);
  }
  const { migrateSiteFiles } = await import("./nginx.js");
  if (existsSync(parsed.data.nginxDir)) {
    await migrateSiteFiles(parsed.data.nginxDir);
  }
  return parsed.data;
}

export async function saveConfig(config: AppConfig): Promise<void> {
  const file = configPath();
  const current = await loadConfig().catch(() => null);
  const next: AppConfig = { ...config };
  if (!next.queuePicks && current?.queuePicks) next.queuePicks = current.queuePicks;
  if (next.fastcgiPort === undefined && current?.fastcgiPort !== undefined) {
    next.fastcgiPort = current.fastcgiPort;
  }
  if (
    !next.lastProject &&
    current?.lastProject &&
    next.projects.some((project) => project.name === current.lastProject)
  ) {
    next.lastProject = current.lastProject;
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
}

export function configExistsMessage(): string {
  return `已有配置 ${configPath()}，继续会覆盖它。`;
}

function rewriteLegacyHome(value: string, prevHome: string, nextHome: string): string {
  const current = path.resolve(value);
  const previous = path.resolve(prevHome);
  if (current.toLowerCase() === previous.toLowerCase()) return nextHome;
  const prefix = previous.endsWith(path.sep) ? previous : `${previous}${path.sep}`;
  if (!current.toLowerCase().startsWith(prefix.toLowerCase())) return value;
  return path.join(nextHome, path.relative(previous, current));
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
