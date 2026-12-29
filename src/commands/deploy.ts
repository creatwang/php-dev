import { select } from "@inquirer/prompts";
import { loadDeployFile, resolveDeployGroup, type DeployServer } from "../deploy-config.js";
import { formatCommitLabel, formatDeployLine, hostOf } from "../deploy-format.js";
import { openJenkinsSession, runJenkinsJob, type JenkinsSession } from "../jenkins.js";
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

  const jobs = servers.flatMap((server) => server.jobs.map((job) => ({ server, job })));
  console.log(`正在启动 ${name}，共 ${jobs.length} 个任务`);

  const sessions = new Map<string, Promise<JenkinsSession>>();
  const lines = await Promise.all(
    jobs.map(async ({ server, job }) => {
      const line = await runOne(name, server, job, sessions);
      console.log(line.text);
      return line;
    }),
  );

  const failed = lines.filter((line) => line.status !== "成功").length;
  console.log(`完成：成功 ${lines.length - failed}，失败 ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

async function runOne(
  group: string,
  server: DeployServer,
  job: string,
  sessions: Map<string, Promise<JenkinsSession>>,
) {
  let result;
  try {
    const session = await sessionFor(server, sessions);
    result = await runJenkinsJob({
      url: server.url,
      user: server.user,
      token: server.token,
      job,
      session,
    });
  } catch (error) {
    result = {
      status: "失败" as const,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  const commit = formatCommitLabel(result.sha, result.message);
  const text = formatDeployLine({
    group,
    host: hostOf(server.url),
    job,
    status: result.status,
    commit,
  });
  const extras = [
    result.error && (commit === "无" || result.status !== "成功") ? result.error : "",
    result.status !== "成功" && result.buildUrl ? result.buildUrl : "",
    result.status !== "成功" && result.logTail ? result.logTail : "",
  ].filter(Boolean);
  return { status: result.status, text: extras.length > 0 ? `${text}\n${extras.join("\n")}` : text };
}

function sessionFor(server: DeployServer, sessions: Map<string, Promise<JenkinsSession>>) {
  const key = `${server.url}\n${server.user}\n${server.token}`;
  const current = sessions.get(key);
  if (current) return current;
  const pending = openJenkinsSession({
    url: server.url,
    user: server.user,
    token: server.token,
  });
  sessions.set(key, pending);
  return pending;
}
