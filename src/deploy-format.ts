export type DeployLine = {
  group: string;
  host: string;
  job: string;
  status: string;
  commit: string;
};

const commitLabelLimit = 80;

export function formatCommitLabel(sha?: string, message?: string): string {
  if (!sha) return "无";
  const short = sha.slice(0, 7);
  const first = message?.split(/\r?\n/)[0]?.trim() ?? "";
  const text = first ? `${short}:${first}` : short;
  if (text.length <= commitLabelLimit) return text;
  return `${text.slice(0, commitLabelLimit - 3)}...`;
}

export function formatDeployLine(line: DeployLine): string {
  return `${line.group}  ${line.host}  ${line.job}  ${line.status}  ${line.commit}`;
}

export function hostOf(url: string): string {
  return new URL(url).hostname;
}
