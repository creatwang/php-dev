import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const serverSchema = z.object({
  url: z.string().min(1),
  user: z.string().min(1),
  token: z.string().min(1),
  jobs: z.array(z.string().min(1)).min(1),
});

export type DeployServer = z.infer<typeof serverSchema>;
export type DeployFile = Record<string, DeployServer[]>;

export type DeployGroupChoice =
  | { kind: "group"; name: string; servers: DeployServer[] }
  | { kind: "prompt"; names: string[] }
  | { kind: "missing"; message: string };

export function parseDeployYaml(text: string): DeployFile {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch {
    throw new Error("pdev-deploy.yml 格式不对");
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("pdev-deploy.yml 里要按组填写 Jenkins 配置");
  }

  const file: DeployFile = {};
  for (const [group, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!group.trim()) throw new Error("YAML 缺字段：组");
    if (!Array.isArray(value) || value.length === 0) {
      throw new Error(`组 ${group} 里要至少有一台 Jenkins`);
    }
    file[group] = value.map((item, index) => parseServer(group, index, item));
  }

  if (Object.keys(file).length === 0) {
    throw new Error("YAML 缺字段：组");
  }
  return file;
}

export async function loadDeployFile(cwd: string): Promise<DeployFile> {
  const file = path.join(cwd, "pdev-deploy.yml");
  if (!existsSync(file)) {
    throw new Error("先在当前目录创建 pdev-deploy.yml");
  }
  return parseDeployYaml(await readFile(file, "utf8"));
}

export function resolveDeployGroup(file: DeployFile, name?: string): DeployGroupChoice {
  const names = Object.keys(file);
  const wanted = name?.trim();
  if (!wanted) return { kind: "prompt", names };

  const servers = file[wanted];
  if (!servers) {
    return { kind: "missing", message: `没有这个组：${wanted}。现有的组：${names.join("、")}` };
  }
  return { kind: "group", name: wanted, servers };
}

function parseServer(group: string, index: number, value: unknown): DeployServer {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`组 ${group} 的第 ${index + 1} 台 Jenkins 格式不对`);
  }
  const raw = value as Record<string, unknown>;
  if (!hasText(raw.url)) throw new Error(`组 ${group} 缺字段：地址`);
  if (!hasText(raw.user)) throw new Error(`组 ${group} 缺字段：用户名`);
  if (!hasText(raw.token)) throw new Error(`组 ${group} 缺字段：Token`);
  if (!Array.isArray(raw.jobs) || raw.jobs.length === 0 || raw.jobs.some((job) => !hasText(job))) {
    throw new Error(`组 ${group} 缺字段：任务名`);
  }

  const parsed = serverSchema.safeParse({
    url: String(raw.url).trim(),
    user: String(raw.user).trim(),
    token: String(raw.token).trim(),
    jobs: raw.jobs.map((job) => String(job).trim()),
  });
  if (!parsed.success) {
    throw new Error(`组 ${group} 的 Jenkins 配置不完整`);
  }
  return parsed.data;
}

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}
