import { select } from "@inquirer/prompts";
import { loadDeployFile, resolveDeployGroup, type DeployServer } from "../deploy-config.js";
import { formatCommitLabel, formatDeployLine, hostOf } from "../deploy-format.js";
import { runJenkinsJob } from "../jenkins.js";
import { assertWindows } from "../windows.js";

export async function deploy(groupName?: string): Promise<void> {
  assertWindows();
  const file = await loadDeployFile(process.cwd());
  const choice = resolveDeployGroup(file, groupName);
  if (choice.kind === "missing") throw new Error(choice.message);

  const name =
    choice.kind === "group"
      ? choice.name
      : await select({
          message: "选择要启动的组",
          choices: choice.names.map((item) => ({ name: item, value: item })),
        });
  const servers = file[name] ?? [];
  if (servers.length === 0) {
    throw new Error(`组 ${name} 里没有 Jenkins 配置`);
  }

  const lines = await Promise.all(servers.flatMap((server) => server.jobs.map((job) => runOne(name, server, job))));
  for (const line of lines) console.log(line.text);

  const failed = lines.filter((line) => line.status !== "成功").length;
  console.log(`完成：成功 ${lines.length - failed}，失败 ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

async function runOne(group: string, server: DeployServer, job: string) {
  const result = await runJenkinsJob({
    url: server.url,
    user: server.user,
    token: server.token,
    job,
  });
  const commit = formatCommitLabel(result.sha, result.message);
  const text = formatDeployLine({
    group,
    host: hostOf(server.url),
    job,
    status: result.status,
    commit,
  });
  if (result.error && commit === "无") {
    return { status: result.status, text: `${text}  ${result.error}` };
  }
  return { status: result.status, text };
}
