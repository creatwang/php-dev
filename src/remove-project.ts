import path from "node:path";
import type { AppConfig, Project } from "./config.js";

export type RemoveProjectsResult =
  | { kind: "ok"; config: AppConfig; removed: Project[] }
  | { kind: "invalid"; message: string };

export function removeProjects(config: AppConfig, names: string[]): RemoveProjectsResult {
  const wanted = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
  if (wanted.length === 0) {
    return { kind: "invalid", message: "请至少选择一个要删除的项目" };
  }

  const missing = wanted.filter((name) => !config.projects.some((project) => project.name === name));
  if (missing.length > 0) {
    return { kind: "invalid", message: `没有这些项目：${missing.join("、")}` };
  }

  const removed = config.projects.filter((project) => wanted.includes(project.name));
  const projects = config.projects.filter((project) => !wanted.includes(project.name));
  if (projects.length === 0) {
    return { kind: "invalid", message: "至少保留一个项目" };
  }

  const next: AppConfig = { ...config, projects };
  if (next.lastProject && wanted.includes(next.lastProject)) {
    delete next.lastProject;
  }
  if (next.queuePicks) {
    const queuePicks = { ...next.queuePicks };
    for (const project of removed) {
      delete queuePicks[projectKey(project.publicDir)];
    }
    next.queuePicks = queuePicks;
  }
  return { kind: "ok", config: next, removed };
}

function projectKey(publicDir: string): string {
  return path.resolve(publicDir).replaceAll("\\", "/").toLowerCase();
}
