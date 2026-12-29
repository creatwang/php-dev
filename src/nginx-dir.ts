import { existsSync } from "node:fs";
import path from "node:path";
import { nginxConf, nginxExe } from "./nginx.js";

export type LocalNginxDir =
  | { kind: "ok"; nginxDir: string }
  | { kind: "invalid"; message: string };

export function readLocalNginxDir(value: string): LocalNginxDir {
  const dir = path.resolve(value.trim().replace(/^["']|["']$/g, ""));
  if (!value.trim()) return { kind: "invalid", message: "请输入 Nginx 安装目录" };
  if (!existsSync(dir)) return { kind: "invalid", message: `目录不存在：${dir}` };
  if (!existsSync(nginxExe(dir))) return { kind: "invalid", message: `这里没有 nginx.exe：${dir}` };
  if (!existsSync(nginxConf(dir))) return { kind: "invalid", message: `这里没有 conf\\nginx.conf：${dir}` };
  return { kind: "ok", nginxDir: dir };
}
