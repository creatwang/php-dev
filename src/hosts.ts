import { readFileSync } from "node:fs";

const hostsFile = "C:\\Windows\\System32\\drivers\\etc\\hosts";

export function readHostsFile(): string {
  try {
    return readFileSync(hostsFile, "utf8");
  } catch {
    return "";
  }
}

export function hostsHas(host: string, hostsText = readHostsFile()): boolean {
  if (!host) return true;
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^\\s*127\\.0\\.0\\.1\\s+${escaped}(\\s|$)`, "im").test(hostsText);
}

export function missingHostsHint(host: string, hostsText = readHostsFile()): string | undefined {
  if (!host || hostsHas(host, hostsText)) return undefined;
  return `hosts 需要有这一行：127.0.0.1 ${host}`;
}
