import { existsSync, readFileSync } from "node:fs";
import { fastcgiPortOf, httpPort, loadConfig } from "../config.js";
import { nginxExe, siteConf } from "../nginx.js";
import { listenersOnManagedPorts, processesByExe } from "../process.js";
import { formatProjectList } from "../project-list.js";
import { formatStatus } from "../status-report.js";
import { samePath } from "../text.js";
import { assertWindows } from "../windows.js";

export async function printStatus(): Promise<void> {
  const config = await requireConfig();
  const fastcgiPort = fastcgiPortOf(config);
  const listeners = await listenersOnManagedPorts(fastcgiPort);
  const nginxRunning =
    (await processesByExe(nginxExe(config.nginxDir))).length > 0 ||
    listeners.some((item) => item.port === httpPort && samePath(item.exe, nginxExe(config.nginxDir)));
  const phpRunning =
    (await processesByExe(config.phpCgi)).length > 0 ||
    listeners.some((item) => item.port === fastcgiPort && samePath(item.exe, config.phpCgi));

  for (const line of formatStatus({
    project: currentProjectName(config) ?? config.lastProject,
    host: config.host,
    httpPort,
    fastcgiPort,
    nginxRunning,
    phpRunning,
  })) {
    console.log(line);
  }
}

export async function printProjectList(): Promise<void> {
  const config = await requireConfig();
  for (const line of formatProjectList(config, readSiteRoot(config.nginxDir))) {
    console.log(line);
  }
}

async function requireConfig() {
  assertWindows();
  const config = await loadConfig();
  if (!config) throw new Error("还没有配置。请先执行 pdev init");
  return config;
}

function currentProjectName(config: Awaited<ReturnType<typeof requireConfig>>): string | undefined {
  const root = readSiteRoot(config.nginxDir);
  if (!root) return undefined;
  return config.projects.find((project) => samePath(project.publicDir, root.replaceAll("/", "\\")))?.name;
}

export function readSiteRoot(nginxDir: string): string | undefined {
  const file = siteConf(nginxDir);
  if (!existsSync(file)) return undefined;
  const match = readFileSync(file, "utf8").match(/^[ \t]*root[ \t]+(.+);/m);
  return match?.[1]?.trim();
}
