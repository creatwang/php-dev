import { existsSync } from "node:fs";
import path from "node:path";
import { input, select } from "@inquirer/prompts";
import pc from "picocolors";
import { fastcgiPortOf, loadConfig, saveConfig, type AppConfig, type Project } from "../config.js";
import { nginxConf, nginxExe, syncNginx, updateSiteHost, updateSiteRoot } from "../nginx.js";
import { processesByExe, startOrReloadNginx, startPhpCgi, stopManaged } from "../process.js";
import { run } from "../shell.js";
import { cleanEntry, isForcedHttps, samePath, siteUrl } from "../text.js";
import { assertWindows } from "../windows.js";
import { askOneProject, askPhpCgi, configureAfterNginx } from "./create.js";
import { downloadNginx } from "./init.js";

export async function updateDomain(): Promise<void> {
  const current = await requireConfig();

  const host = cleanEntry(
    await input({
      message: "虚拟域名，直接回车保持不变",
      default: current.host,
      validate: (value) => {
        const next = cleanEntry(value);
        if (!next) return true;
        if (!/^[a-z0-9.-]+$/i.test(next)) return "域名只能包含字母、数字、点和横线";
        return true;
      },
    }),
  );

  current.host = host;
  await updateSiteHost(current.nginxDir, host);
  await saveConfig(current);
  await reloadIfRunning(current.nginxDir);

  if (!host) {
    console.log(pc.green("已改为用 IP 访问"));
    console.log(siteUrl(""));
    return;
  }
  console.log(pc.green(`域名已改为 ${host}`));
  console.log(`浏览器地址：${siteUrl(host)}`);
  console.log(`hosts 需要有这一行：127.0.0.1 ${host}`);
  if (isForcedHttps(host)) {
    console.log(pc.yellow(`${host} 会被浏览器强制改成 HTTPS，当前只监听 80 端口，页面会打不开。`));
  }
}

export async function update(): Promise<void> {
  const current = await requireConfig();

  console.log(pc.yellow("将修改现有配置。项目、域名和 PHP 路径都会重新确认。"));
  const nginx = await askNginxChange(current);
  await configureAfterNginx(nginx.nginxDir, {
    ...(nginx.nginxVersion ? { nginxVersion: nginx.nginxVersion } : {}),
    defaults: current,
    retryCommand: "pdev update",
  });
}

export async function updateNginx(): Promise<void> {
  const current = await requireConfig();
  const nginx = await askNginxChange(current);
  if (samePath(nginx.nginxDir, current.nginxDir)) {
    console.log("Nginx 目录没有变化。");
    return;
  }

  const previousDir = current.nginxDir;
  const wasRunning = (await processesByExe(nginxExe(previousDir))).length > 0;
  current.nginxDir = nginx.nginxDir;
  if (nginx.nginxVersion) current.nginxVersion = nginx.nginxVersion;
  else delete current.nginxVersion;

  await syncNginx(current);
  const serving = current.projects.find((item) => item.name === current.lastProject) ?? current.projects[0];
  if (serving) await updateSiteRoot(current.nginxDir, serving.publicDir);
  await saveConfig(current);
  if (wasRunning) {
    await stopManaged(previousDir, current.phpCgi, fastcgiPortOf(current));
    console.log("已停下原来的 Nginx。启动项目：pdev dev");
  }
  console.log(pc.green(`Nginx 已改为 ${current.nginxDir}`));
}

export async function updateProject(): Promise<void> {
  const current = await requireConfig();
  const project = await pickProject(current.projects);
  const others = current.projects.filter((item) => item.name !== project.name);
  const edited = await askOneProject(others, project);
  current.projects = current.projects.map((item) => (item.name === project.name ? edited : item));
  if (current.lastProject === project.name) current.lastProject = edited.name;
  await saveConfig(current);

  const serving = current.lastProject === edited.name || current.projects.length === 1;
  if (serving) {
    await updateSiteRoot(current.nginxDir, edited.publicDir);
    await reloadIfRunning(current.nginxDir);
  }

  console.log(pc.green(`已更新项目 ${edited.name}`));
  console.log(edited.publicDir);
}

export async function updatePhp(): Promise<void> {
  const current = await requireConfig();
  const phpCgi = await askPhpCgi(current.phpCgi, true);
  if (samePath(phpCgi, current.phpCgi)) {
    console.log("PHP 路径没有变化。");
    return;
  }

  const previous = current.phpCgi;
  const wasRunning = (await processesByExe(previous)).length > 0;
  current.phpCgi = phpCgi;
  await saveConfig(current);
  if (wasRunning) {
    const nginxRunning = (await processesByExe(nginxExe(current.nginxDir))).length > 0;
    await stopManaged(current.nginxDir, previous, fastcgiPortOf(current));
    await startPhpCgi(current.phpCgi, fastcgiPortOf(current));
    if (nginxRunning) await startOrReloadNginx(current.nginxDir);
    console.log("已改用新的 php-cgi，并重新启动。");
  }
  console.log(pc.green(`PHP 已改为 ${current.phpCgi}`));
}

async function requireConfig(): Promise<AppConfig> {
  assertWindows();
  const current = await loadConfig();
  if (!current) {
    throw new Error("还没有初始化配置。请先执行 pdev init");
  }
  return current;
}

async function askNginxChange(current: AppConfig): Promise<{ nginxDir: string; nginxVersion?: string }> {
  const entered = await input({
    message: "Nginx 版本号或本机目录，直接回车保持不变",
    default: current.nginxDir,
    validate: (value) => {
      const result = readNginxInput(value, current.nginxDir);
      return result.kind === "invalid" ? result.message : true;
    },
  }).then(cleanEntry);

  const choice = readNginxInput(entered, current.nginxDir);
  if (choice.kind === "invalid") throw new Error(choice.message);
  if (choice.kind === "version") {
    return { nginxDir: await downloadNginx(choice.version), nginxVersion: choice.version };
  }
  if (choice.kind === "path") {
    console.log(`使用本机 Nginx：${choice.nginxDir}`);
    return { nginxDir: choice.nginxDir, nginxVersion: versionFromDir(choice.nginxDir) };
  }
  return { nginxDir: current.nginxDir, nginxVersion: current.nginxVersion };
}

async function pickProject(projects: Project[]): Promise<Project> {
  if (projects.length === 1 && projects[0]) return projects[0];
  const name = await select({
    message: "选择要更新的项目",
    choices: projects.map((project) => ({
      name: project.name,
      value: project.name,
      description: project.publicDir,
    })),
  });
  const project = projects.find((item) => item.name === name);
  if (!project) throw new Error("没有找到所选项目");
  return project;
}

async function reloadIfRunning(nginxDir: string): Promise<void> {
  if ((await processesByExe(nginxExe(nginxDir))).length === 0) return;
  const reload = await run(nginxExe(nginxDir), ["-s", "reload"], nginxDir);
  if (reload.code !== 0) {
    throw new Error(reload.stderr || reload.stdout || "nginx reload 失败");
  }
}

function readNginxInput(value: string, currentDir: string) {
  const next = cleanEntry(value);
  if (!next || samePath(path.resolve(next), path.resolve(currentDir))) return { kind: "keep" as const };
  if (/^\d+\.\d+\.\d+$/.test(next)) return { kind: "version" as const, version: next };
  const dir = path.resolve(next);
  if (!existsSync(dir)) return { kind: "invalid" as const, message: `目录不存在：${dir}` };
  if (!existsSync(nginxExe(dir))) return { kind: "invalid" as const, message: `这里没有 nginx.exe：${dir}` };
  if (!existsSync(nginxConf(dir))) return { kind: "invalid" as const, message: `这里没有 conf\\nginx.conf：${dir}` };
  return { kind: "path" as const, nginxDir: dir };
}

function versionFromDir(nginxDir: string): string | undefined {
  return nginxDir.match(/nginx-(\d+\.\d+\.\d+)$/i)?.[1];
}
