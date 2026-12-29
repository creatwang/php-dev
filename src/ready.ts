import { readFile } from "node:fs/promises";
import { sleep } from "./shell.js";

export async function waitUntilPortsListen(
  ports: number[],
  readListening: () => Promise<number[]>,
  timeoutMs = 8000,
  intervalMs = 200,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let missing = ports;
  while (Date.now() <= deadline) {
    const listening = new Set(await readListening());
    missing = ports.filter((port) => !listening.has(port));
    if (missing.length === 0) return;
    await sleep(intervalMs);
  }
  throw new Error(`端口还没就绪：${missing.join("、")}`);
}

export async function readLogTail(file: string, lines: number): Promise<string> {
  try {
    const text = await readFile(file, "utf8");
    const rows = text.split(/\r?\n/).filter((line, index, all) => line.length > 0 || index < all.length - 1);
    return rows.slice(-lines).join("\n").trimEnd();
  } catch {
    return "";
  }
}
