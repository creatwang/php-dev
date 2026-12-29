export type JenkinsJobInput = {
  url: string;
  user: string;
  token: string;
  job: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  pollMs?: number;
  session?: JenkinsSession;
};

export type JenkinsSession = {
  base: string;
  auth: string;
  crumb?: Crumb;
  fetchImpl: typeof fetch;
};

export type JenkinsJobResult = {
  status: "成功" | "失败" | "超时";
  sha?: string;
  message?: string;
  error?: string;
  buildUrl?: string;
  logTail?: string;
};

type Crumb = { field: string; value: string };

const defaultTimeoutMs = 30 * 60 * 1000;
const defaultPollMs = 1000;
const queueTree = "cancelled,executable[url]";
const buildTree =
  "building,result,actions[lastBuiltRevision[SHA1]],changeSets[items[commitId,msg,comment]],changeSet[items[commitId,msg,comment]]";

export async function openJenkinsSession(input: {
  url: string;
  user: string;
  token: string;
  fetchImpl?: typeof fetch;
}): Promise<JenkinsSession> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const base = input.url.replace(/\/+$/, "");
  const auth = basicAuth(input.user, input.token);
  const crumb = await readCrumb(fetchImpl, base, auth);
  return { base, auth, crumb, fetchImpl };
}

export async function runJenkinsJob(input: JenkinsJobInput): Promise<JenkinsJobResult> {
  const timeoutMs = input.timeoutMs ?? defaultTimeoutMs;
  const pollMs = input.pollMs ?? defaultPollMs;
  const started = Date.now();

  try {
    const session = input.session ?? (await openJenkinsSession(input));
    const queueUrl = await triggerBuild(session, input.job);
    const buildUrl = await waitForQueue(session, queueUrl, started, timeoutMs, pollMs);
    if (!buildUrl) return { status: "超时", error: `${input.job} 等待构建超时` };
    const build = await waitForBuild(session, buildUrl, started, timeoutMs, pollMs);
    if (!build) {
      return {
        status: "超时",
        error: `${input.job} 等待构建超时`,
        buildUrl,
        logTail: await readConsoleTail(session, buildUrl),
      };
    }

    const revision = readRevision(build);
    if (build.result === "SUCCESS") {
      return { status: "成功", sha: revision.sha, message: revision.message, buildUrl };
    }
    return {
      status: "失败",
      sha: revision.sha,
      message: revision.message,
      error: `${input.job} 构建失败`,
      buildUrl,
      logTail: await readConsoleTail(session, buildUrl),
    };
  } catch (error) {
    return { status: "失败", error: error instanceof Error ? error.message : String(error) };
  }
}

async function readCrumb(fetchImpl: typeof fetch, base: string, auth: string): Promise<Crumb | undefined> {
  const response = await request(fetchImpl, `${base}/crumbIssuer/api/json`, { headers: { Authorization: auth } }, base);
  if (response.status === 404) return undefined;
  if (response.status === 401 || response.status === 403) {
    throw new Error(unauthorizedMessage(base));
  }
  if (!response.ok) return undefined;
  const body = (await response.json()) as { crumbRequestField?: string; crumb?: string };
  if (!body.crumbRequestField || !body.crumb) return undefined;
  return { field: body.crumbRequestField, value: body.crumb };
}

async function triggerBuild(session: JenkinsSession, job: string): Promise<string> {
  const headers: Record<string, string> = { Authorization: session.auth };
  if (session.crumb) headers[session.crumb.field] = session.crumb.value;
  const response = await request(
    session.fetchImpl,
    `${session.base}${jobPath(job)}/build`,
    { method: "POST", headers },
    session.base,
  );
  if (response.status === 401 || response.status === 403) throw new Error(unauthorizedMessage(session.base));
  if (response.status === 404) throw new Error(`${session.base} 没有任务 ${job}`);
  if (response.status !== 201 && response.status !== 200) {
    throw new Error(`${session.base} 触发 ${job} 失败`);
  }
  const location = response.headers.get("location");
  if (!location) throw new Error(`${session.base} 触发 ${job} 后没有返回队列地址`);
  const absolute = new URL(location, `${session.base}/`).toString();
  return absolute.endsWith("/") ? absolute : `${absolute}/`;
}

async function waitForQueue(
  session: JenkinsSession,
  queueUrl: string,
  started: number,
  timeoutMs: number,
  pollMs: number,
): Promise<string | undefined> {
  while (Date.now() - started < timeoutMs) {
    const response = await request(
      session.fetchImpl,
      `${queueUrl}api/json?tree=${encodeURIComponent(queueTree)}`,
      { headers: { Authorization: session.auth } },
      queueUrl,
    );
    if (response.status === 401 || response.status === 403) throw new Error(unauthorizedMessage(session.base));
    if (response.ok) {
      const body = (await response.json()) as { cancelled?: boolean; executable?: { url?: string } };
      if (body.cancelled) throw new Error("构建在队列里被取消");
      if (body.executable?.url) {
        return body.executable.url.endsWith("/") ? body.executable.url : `${body.executable.url}/`;
      }
    }
    await sleep(pollMs);
  }
  return undefined;
}

async function waitForBuild(
  session: JenkinsSession,
  buildUrl: string,
  started: number,
  timeoutMs: number,
  pollMs: number,
): Promise<JenkinsBuild | undefined> {
  while (Date.now() - started < timeoutMs) {
    const response = await request(
      session.fetchImpl,
      `${buildUrl}api/json?tree=${encodeURIComponent(buildTree)}`,
      { headers: { Authorization: session.auth } },
      buildUrl,
    );
    if (response.status === 401 || response.status === 403) throw new Error(unauthorizedMessage(session.base));
    if (response.ok) {
      const body = (await response.json()) as JenkinsBuild;
      if (!body.building) return body;
    }
    await sleep(pollMs);
  }
  return undefined;
}

type JenkinsBuild = {
  building?: boolean;
  result?: string | null;
  actions?: Array<{ lastBuiltRevision?: { SHA1?: string } }>;
  changeSets?: Array<{ items?: Array<{ commitId?: string; msg?: string; comment?: string }> }>;
  changeSet?: { items?: Array<{ commitId?: string; msg?: string; comment?: string }> };
};

async function readConsoleTail(session: JenkinsSession, buildUrl: string): Promise<string> {
  try {
    const response = await request(
      session.fetchImpl,
      `${buildUrl}consoleText`,
      { headers: { Authorization: session.auth } },
      session.base,
    );
    if (!response.ok) return "";
    const text = await response.text();
    return text
      .split(/\r?\n/)
      .filter((line, index, all) => line.length > 0 || index < all.length - 1)
      .slice(-20)
      .join("\n")
      .trimEnd();
  } catch {
    return "";
  }
}

function readRevision(build: JenkinsBuild): { sha?: string; message?: string } {
  const sha = build.actions?.map((item) => item.lastBuiltRevision?.SHA1).find(Boolean);
  const items = [
    ...(build.changeSets ?? []).flatMap((set) => set.items ?? []),
    ...(build.changeSet?.items ?? []),
  ];
  const matched = sha ? items.find((item) => item.commitId === sha) : undefined;
  const latest = matched ?? items.at(-1);
  return {
    sha: sha ?? latest?.commitId,
    message: latest?.msg ?? latest?.comment,
  };
}

function jobPath(job: string): string {
  return job
    .split("/")
    .filter(Boolean)
    .map((part) => `/job/${encodeURIComponent(part)}`)
    .join("");
}

function unauthorizedMessage(base: string): string {
  return `${base} 用户名或 Token 不对，Token 可能已过期或被撤销。请到 Jenkins 用户页重新生成，并更新当前目录的 pdev-deploy.yml`;
}

function basicAuth(user: string, token: string): string {
  return `Basic ${Buffer.from(`${user}:${token}`).toString("base64")}`;
}

async function request(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  label: string,
): Promise<Response> {
  try {
    return await fetchImpl(url, init);
  } catch {
    throw new Error(`${label} 连不上`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
