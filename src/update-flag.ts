export type UpdateFlag = "all" | "domain" | "nginx" | "project" | "php";

const flags: Record<string, UpdateFlag> = {
  "-domain": "domain",
  "--domain": "domain",
  "-nginx": "nginx",
  "--nginx": "nginx",
  "-project": "project",
  "--project": "project",
  "-php": "php",
  "--php": "php",
};

export function parseUpdateFlag(flag?: string): UpdateFlag {
  if (!flag) return "all";
  const parsed = flags[flag];
  if (parsed) return parsed;
  throw new Error("用法：pdev update 或 pdev update -domain / -nginx / -project / -php");
}
