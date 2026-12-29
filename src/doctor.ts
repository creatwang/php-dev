import { existsSync } from "node:fs";
import path from "node:path";
import { fastcgiPortOf, httpPort, type AppConfig } from "./config.js";
import { hostsHas } from "./hosts.js";
import { nginxConf, nginxExe, siteConf } from "./nginx.js";

export type DoctorListener = {
  port: number;
  name: string;
  ours: boolean;
};

export type DoctorCheck = {
  title: string;
  ok: boolean;
  lines: string[];
};

export function doctorChecks(input: {
  config: AppConfig;
  nginxReady: boolean;
  phpReady: boolean;
  siteReady: boolean;
  hostsText: string;
  listeners: DoctorListener[];
  missingProjects?: Array<{ name: string; publicDir: string }>;
}): DoctorCheck[] {
  return [
    checkNginx(input.config, input.nginxReady),
    checkPhp(input.config, input.phpReady),
    checkProjects(input.config, input.missingProjects ?? missingProjectsOf(input.config)),
    checkSite(input.siteReady),
    checkHost(input.config, input.hostsText),
    checkPorts(input.config, input.listeners),
  ];
}

export function inspectLocalFiles(config: AppConfig): {
  nginxReady: boolean;
  phpReady: boolean;
  siteReady: boolean;
  missingProjects: Array<{ name: string; publicDir: string }>;
} {
  return {
    nginxReady: existsSync(nginxExe(config.nginxDir)) && existsSync(nginxConf(config.nginxDir)),
    phpReady: existsSync(config.phpCgi),
    siteReady: existsSync(siteConf(config.nginxDir)),
    missingProjects: missingProjectsOf(config),
  };
}

function missingProjectsOf(config: AppConfig): Array<{ name: string; publicDir: string }> {
  return config.projects.filter((project) => !existsSync(path.join(project.publicDir, "index.php")));
}

function checkNginx(config: AppConfig, ready: boolean): DoctorCheck {
  return ready
    ? { title: "Nginx", ok: true, lines: [config.nginxDir] }
    : { title: "Nginx", ok: false, lines: ["找不到 nginx.exe 或 conf\\nginx.conf", config.nginxDir] };
}

function checkPhp(config: AppConfig, ready: boolean): DoctorCheck {
  return ready
    ? { title: "PHP", ok: true, lines: [config.phpCgi] }
    : { title: "PHP", ok: false, lines: ["找不到 php-cgi.exe", config.phpCgi] };
}

function checkProjects(
  config: AppConfig,
  missing: Array<{ name: string; publicDir: string }>,
): DoctorCheck {
  if (missing.length === 0) {
    return { title: "项目", ok: true, lines: config.projects.map((project) => `${project.name}  ${project.publicDir}`) };
  }
  return {
    title: "项目",
    ok: false,
    lines: missing.map((project) => `${project.name} 的目录里没有 index.php：${project.publicDir}`),
  };
}

function checkSite(ready: boolean): DoctorCheck {
  return ready
    ? { title: "站点", ok: true, lines: ["已找到 php-dev.conf"] }
    : { title: "站点", ok: false, lines: ["还没有写入 php-dev.conf。请执行 pdev init，并确认写入。"] };
}

function checkHost(config: AppConfig, hostsText: string): DoctorCheck {
  if (!config.host) {
    return { title: "域名", ok: true, lines: ["未设置域名，用 http://127.0.0.1 打开。"] };
  }
  if (hostsHas(config.host, hostsText)) {
    return { title: "域名", ok: true, lines: [`hosts 已指向 127.0.0.1 ${config.host}`] };
  }
  return {
    title: "域名",
    ok: false,
    lines: ["hosts 里还没有这个域名，浏览器会找不到本机。", `请手动加入：127.0.0.1 ${config.host}`],
  };
}

function checkPorts(config: AppConfig, listeners: DoctorListener[]): DoctorCheck {
  const fastcgiPort = fastcgiPortOf(config);
  const lines: string[] = [];
  let ok = true;
  for (const port of [httpPort, fastcgiPort]) {
    const holder = listeners.find((item) => item.port === port);
    if (!holder) {
      lines.push(`${port} 端口空闲。`);
      continue;
    }
    if (holder.ours) {
      lines.push(`${port} 端口由 ${holder.name} 使用。`);
      continue;
    }
    ok = false;
    lines.push(`${port} 端口被 ${holder.name} 占用。`);
  }
  return { title: "端口", ok, lines };
}
