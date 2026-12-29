import type { Project } from "./config.js";

export type StartProjectChoice =
  | { kind: "project"; project: Project }
  | { kind: "prompt" }
  | { kind: "missing"; name: string };

export function resolveStartProject(
  projects: Project[],
  requested?: string,
  lastProject?: string,
): StartProjectChoice {
  const wanted = requested?.trim();
  if (wanted) {
    const project = findProject(projects, wanted);
    return project ? { kind: "project", project } : { kind: "missing", name: wanted };
  }

  if (projects.length === 1 && projects[0]) {
    return { kind: "project", project: projects[0] };
  }

  if (lastProject) {
    const project = findProject(projects, lastProject);
    if (project) return { kind: "project", project };
  }

  return { kind: "prompt" };
}

function findProject(projects: Project[], name: string): Project | undefined {
  return (
    projects.find((project) => project.name === name) ??
    projects.find((project) => project.name.toLowerCase() === name.toLowerCase())
  );
}
