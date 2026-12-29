import type { AppConfig } from "./config.js";
import { toNginxPath } from "./text.js";

export function formatProjectList(config: AppConfig, siteRoot?: string): string[] {
  const current = matchProject(config, siteRoot) ?? config.lastProject;
  const lines = config.projects.map((project) => {
    const marks = [
      project.name === config.lastProject ? "上次启动" : "",
      current === project.name ? "当前站点" : "",
    ].filter(Boolean);
    const suffix = marks.length > 0 ? `  ${marks.join(" / ")}` : "";
    return `${project.name}  ${project.publicDir}${suffix}`;
  });
  lines.push(`当前站点：${current ?? "还没有启动过"}`);
  return lines;
}

function matchProject(config: AppConfig, siteRoot?: string): string | undefined {
  if (!siteRoot) return undefined;
  const wanted = toNginxPath(siteRoot).toLowerCase();
  return config.projects.find((project) => toNginxPath(project.publicDir).toLowerCase() === wanted)?.name;
}
