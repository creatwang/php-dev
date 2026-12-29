import path from "node:path";
import { cancel, intro, isCancel, log, select, spinner } from "@clack/prompts";
import { lanAddresses, publicAddress } from "../address.js";
import {
  fastcgiPortOf,
  httpPort,
  loadConfig,
  parseFastcgiPort,
  saveConfig,
  type AppConfig,
  type Project,
} from "../config.js";
import { followLaravelLog } from "../follow.js";
import { laravelLogsDir, resolveLaravelLog } from "../laravel-log.js";
import { nginxExe, updateSiteFastcgi, updateSiteRoot } from "../nginx.js";
import { listenersOnManagedPorts, startOrReloadNginx, startPhpCgi, stopManagedSync } from "../process.js";
import { readLogTail, waitUntilPortsListen } from "../ready.js";
import { missingHostsHint } from "../hosts.js";
import { resolveStartProject } from "../start-project.js";
import { bad, field, fieldGap, good, hint, link, nameText, title, warn } from "../style.js";
import { samePath, siteUrl, toNginxPath } from "../text.js";
import { assertWindows } from "../windows.js";

export async function start(portArg?: string, projectArg?: string): Promise<void> {
  assertWindows();
  const externalIpPromise = publicAddress();
  const config = await loadConfig();
  if (!config) {
    throw new Error("还没有配置。请先执行 pdev init");
  }

  const fastcgiPort = portArg === undefined
    ? parseFastcgiPort(String(fastcgiPortOf(config)))
    : parseFastcgiPort(portArg);
  if (config.fastcgiPort !== fastcgiPort) {
    config.fastcgiPort = fastcgiPort;
    await saveConfig(config);
  }

  intro("pdev dev");
  const hostsHint = missingHostsHint(config.host);
  if (hostsHint) log.warn(hostsHint);
  const project = await chooseProject(config.projects, projectArg, config.lastProject);
  if (!project) return;

  const spin = spinner();
  const restoreExit = stopOnForcedExit(config.nginxDir, config.phpCgi, fastcgiPort);
  spin.start("正在启动 Nginx 和 php-cgi");
  try {
    await updateSiteRoot(config.nginxDir, project.publicDir);
    await updateSiteFastcgi(config.nginxDir, fastcgiPort);
    await startPhpCgi(config.phpCgi, fastcgiPort);
    await startOrReloadNginx(config.nginxDir);
    await waitUntilPortsListen([httpPort, fastcgiPort], async () => {
      const listeners = await listenersOnManagedPorts(fastcgiPort);
      return listeners
        .filter((item) =>
          (item.port === httpPort && samePath(item.exe, nginxExe(config.nginxDir))) ||
          (item.port === fastcgiPort && samePath(item.exe, config.phpCgi)),
        )
        .map((item) => item.port);
    });
    spin.stop("Nginx 和 php-cgi 已启动");
  } catch (error) {
    spin.stop("启动失败");
    await printNginxErrorTail(config.nginxDir);
    if (isMissing(error)) {
      throw new Error("还没有写入 Nginx 站点。请执行 pdev init，并确认写入。");
    }
    throw error;
  } finally {
    restoreExit();
    releaseTerminal();
  }

  config.lastProject = project.name;
  await saveConfig(config);

  const externalIp = await externalIpPromise;
  printReady(config, project.name, project.publicDir, externalIp, fastcgiPort);

  const logsDir = laravelLogsDir(project.publicDir);
  const logTarget = await resolveLaravelLog(logsDir);
  console.log(field("Laravel 日志", logTarget.file));
  if (!logTarget.exists) {
    console.log(warn("还没有这个日志文件。项目写出日志后会自动跟上。"));
  }
  console.log(hint("Ctrl+C 停止 Nginx 和 php-cgi"));
  console.log("");

  const follower = followLaravelLog(logsDir);
  await new Promise<void>(() => {
    watchForStop(() => {
      follower.stop();
      shutdown(config.nginxDir, config.phpCgi, fastcgiPort);
    });
  });
}

async function printNginxErrorTail(nginxDir: string): Promise<void> {
  const file = path.join(nginxDir, "logs", "error.log");
  const tail = await readLogTail(file, 20);
  if (!tail) return;
  console.log("");
  console.log(warn("Nginx 错误日志："));
  console.log(tail);
  console.log("");
}

function shutdown(nginxDir: string, phpCgi: string, fastcgiPort: number): void {
  releaseTerminal();
  console.log("");
  console.log(warn("正在停止..."));
  try {
    const notes = stopManagedSync(nginxDir, phpCgi, fastcgiPort);
    for (const note of notes) console.log(warn(note));
    console.log(good("已停止"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(bad(message));
  }
  process.exit(0);
}

function stopOnForcedExit(nginxDir: string, phpCgi: string, fastcgiPort: number): () => void {
  const original = process.exit.bind(process);
  let used = false;
  process.exit = ((code?: number) => {
    if (!used) {
      used = true;
      releaseTerminal();
      try {
        stopManagedSync(nginxDir, phpCgi, fastcgiPort);
      } catch {
        // 退出前能停多少算多少
      }
    }
    return original(code);
  }) as typeof process.exit;
  return () => {
    process.exit = original;
  };
}

function releaseTerminal(): void {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") return;
  try {
    input.setRawMode(false);
  } catch {
    // 终端已经不在原始输入模式
  }
}

function watchForStop(stop: () => void): void {
  let stopping = false;
  const once = () => {
    if (stopping) return;
    stopping = true;
    stop();
  };
  process.on("SIGINT", once);
  process.stdin.on("data", (chunk: Buffer | string) => {
    const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
    if (text.includes("\u0003")) once();
  });
  process.stdin.resume();
}

async function chooseProject(
  projects: Project[],
  requested?: string,
  lastProject?: string,
): Promise<Project | null> {
  const choice = resolveStartProject(projects, requested, lastProject);
  if (choice.kind === "missing") {
    const names = projects.map((project) => project.name).join("、");
    throw new Error(`没有叫 ${choice.name} 的项目。当前项目：${names}`);
  }
  if (choice.kind === "project") {
    log.info(`${choice.project.name}  ${choice.project.publicDir}`);
    if (!requested && lastProject && projects.length > 1) {
      log.info(`继续上次的项目。换项目：pdev dev ${otherProjectName(projects, choice.project.name)}`);
    }
    return choice.project;
  }

  const name = await select({
    message: "选择要启动的项目",
    options: projects.map((project) => ({
      value: project.name,
      label: project.name,
      hint: project.publicDir,
    })),
  });
  if (isCancel(name)) {
    cancel("已取消");
    return null;
  }
  const project = projects.find((item) => item.name === name);
  if (!project) throw new Error("没有找到所选项目");
  return project;
}

function otherProjectName(projects: Project[], current: string): string {
  return projects.find((project) => project.name !== current)?.name ?? current;
}

function printLan(lan: ReturnType<typeof lanAddresses>): void {
  if (lan.length === 0) {
    console.log(field("IP", hint("没有局域网地址")));
    return;
  }
  lan.forEach((item, index) => {
    const value = `${nameText(item.name)}  ${link(`http://${item.address}:${httpPort}`)}`;
    console.log(index === 0 ? field("IP", value) : `${fieldGap()}${value}`);
  });
}

function printReady(
  config: AppConfig,
  name: string,
  publicDir: string,
  externalIp: string,
  fastcgiPort: number,
): void {
  const lan = lanAddresses();
  const external = externalIp === "获取失败" ? warn(externalIp) : link(`http://${externalIp}:${httpPort}`);
  console.log("");
  console.log(title(`启动成功  ${name}`));
  console.log(field("端口", good(String(httpPort))));
  console.log(field("FastCGI", good(String(fastcgiPort))));
  console.log(field("虚拟域名", config.host ? link(siteUrl(config.host)) : hint("未设置")));
  printLan(lan);
  console.log(field("对外 IP", external));
  console.log(field("localhost", link(`http://localhost:${httpPort}`)));
  console.log(field("项目目录", toNginxPath(publicDir)));
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
