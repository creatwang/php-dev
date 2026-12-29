import { autocompleteMultiselect, cancel, isCancel } from "@clack/prompts";
import pc from "picocolors";
import { loadConfig, saveConfig } from "../config.js";
import { nginxExe, updateSiteRoot } from "../nginx.js";
import { processesByExe } from "../process.js";
import { removeProjects } from "../remove-project.js";
import { run } from "../shell.js";
import { assertWindows } from "../windows.js";

export async function removeProject(): Promise<void> {
  assertWindows();
  const config = await loadConfig();
  if (!config) {
    throw new Error("还没有配置。请先执行 pdev init");
  }
  if (config.projects.length === 1) {
    throw new Error("至少保留一个项目，不能全部删除");
  }

  const picked = await autocompleteMultiselect<string>({
    message: "选择要删除的项目",
    placeholder: "输入字符过滤，上下移动，空格选中，回车确认",
    required: true,
    options: config.projects.map((project) => ({
      value: project.name,
      label: project.name,
      hint: project.publicDir,
    })),
  });
  if (isCancel(picked)) {
    cancel("已取消");
    return;
  }

  const result = removeProjects(config, picked);
  if (result.kind === "invalid") throw new Error(result.message);

  const servingRemoved = Boolean(config.lastProject && picked.includes(config.lastProject));
  await saveConfig(result.config);

  if (servingRemoved && result.config.projects[0]) {
    await updateSiteRoot(result.config.nginxDir, result.config.projects[0].publicDir);
    if ((await processesByExe(nginxExe(result.config.nginxDir))).length > 0) {
      const reload = await run(nginxExe(result.config.nginxDir), ["-s", "reload"], result.config.nginxDir);
      if (reload.code !== 0) {
        throw new Error(reload.stderr || reload.stdout || "nginx reload 失败");
      }
    }
    console.log(`当前站点已切到 ${result.config.projects[0].name}`);
  }

  console.log(pc.green(`已删除 ${result.removed.map((item) => item.name).join("、")}`));
  console.log(`剩余项目：${result.config.projects.map((item) => item.name).join("、")}`);
}
