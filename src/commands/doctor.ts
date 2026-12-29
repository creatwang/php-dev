import pc from "picocolors";
import { fastcgiPortOf, loadConfig } from "../config.js";
import { doctorChecks, inspectLocalFiles } from "../doctor.js";
import { readHostsFile } from "../hosts.js";
import { nginxExe } from "../nginx.js";
import { listenersOnManagedPorts } from "../process.js";
import { samePath } from "../text.js";
import { assertWindows } from "../windows.js";

export async function doctor(): Promise<void> {
  assertWindows();
  const config = await loadConfig();
  if (!config) throw new Error("还没有配置。请先执行 pdev init");

  const files = inspectLocalFiles(config);
  const listeners = (await listenersOnManagedPorts(fastcgiPortOf(config))).map((item) => ({
    port: item.port,
    name: item.name || "未知程序",
    ours: samePath(item.exe, nginxExe(config.nginxDir)) || samePath(item.exe, config.phpCgi),
  }));
  const checks = doctorChecks({
    config,
    nginxReady: files.nginxReady,
    phpReady: files.phpReady,
    siteReady: files.siteReady,
    missingProjects: files.missingProjects,
    hostsText: readHostsFile(),
    listeners,
  });

  console.log(pc.bold("核对结果"));
  for (const check of checks) {
    if (check.ok) {
      console.log(`${pc.green("通过")}  ${pc.bold(check.title)}`);
      for (const line of check.lines) console.log(pc.dim(`    ${line}`));
      continue;
    }
    console.log(`${pc.bgRed(pc.bold(" 未通过 "))}  ${pc.bold(pc.red(check.title))}`);
    for (const line of check.lines) console.log(pc.yellow(`    ${line}`));
  }

  if (checks.some((check) => !check.ok)) process.exitCode = 1;
}
