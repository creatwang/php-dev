import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { confirm } from "@inquirer/prompts";
import {
  appHome,
  fastcgiPortOf,
  isManagedNginxDir,
  legacyAppHome,
  loadConfig,
  type AppConfig,
} from "../config.js";
import { detachSite } from "../nginx.js";
import { stopManaged, stopNginxUnder } from "../process.js";
import { good, hint, warn } from "../style.js";
import { assertWindows } from "../windows.js";

export async function uninstall(): Promise<void> {
  assertWindows();

  const home = appHome();
  const legacyHome = legacyAppHome();
  const config = await readConfig();
  printPlan(home, legacyHome, config);

  const accepted = await confirm({
    message: "确认删除这些本地文件？",
    default: false,
  });
  if (!accepted) {
    console.log("已取消。");
    return;
  }

  if (config) {
    console.log("正在停止 Nginx 和 php-cgi");
    const notes = await stopManaged(config.nginxDir, config.phpCgi, fastcgiPortOf(config));
    for (const note of notes) console.log(warn(note));
    if (!isManagedNginxDir(config.nginxDir) && existsSync(config.nginxDir)) {
      await detachSite(config.nginxDir);
      console.log(`已从这份 Nginx 撤掉站点配置：${config.nginxDir}`);
    }
  }

  await stopNginxUnder(path.join(home, "nginx"));
  await stopNginxUnder(path.join(legacyHome, "nginx"));
  await rm(home, { recursive: true, force: true });
  await rm(legacyHome, { recursive: true, force: true });

  console.log("");
  console.log(good("本地配置和工具下载的 Nginx 已删除"));
  console.log(hint("PHP、hosts 和项目目录都还在。"));
  console.log("全局命令还在。要卸掉命令，再执行：");
  console.log("npm uninstall -g php-dev");
}

async function readConfig(): Promise<AppConfig | null> {
  try {
    return await loadConfig();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(warn(message));
    console.log(warn("配置读不出来，仍会继续删除工具目录。"));
    return null;
  }
}

function printPlan(home: string, legacyHome: string, config: AppConfig | null): void {
  console.log("将停止本工具启动的 Nginx 和 php-cgi。");
  console.log(`将删除 ${home}`);
  if (existsSync(legacyHome)) console.log(`将删除 ${legacyHome}`);

  if (config && !isManagedNginxDir(config.nginxDir)) {
    console.log(`当前 Nginx 不在工具目录里，会保留：${config.nginxDir}`);
    console.log("只会撤掉 php-dev.conf，以及 nginx.conf 里的 include。");
  } else {
    console.log("工具下载的 Nginx 会一起删掉。");
  }

  console.log("PHP、hosts 和项目目录不会删。");
  console.log("");
}
