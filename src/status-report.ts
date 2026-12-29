export type StatusInput = {
  project?: string;
  host: string;
  httpPort: number;
  fastcgiPort: number;
  nginxRunning: boolean;
  phpRunning: boolean;
};

export function formatStatus(input: StatusInput): string[] {
  return [
    `当前项目  ${input.project ?? "还没有启动过"}`,
    `虚拟域名  ${input.host || "未设置"}`,
    `HTTP 端口  ${input.httpPort}`,
    `FastCGI  ${input.fastcgiPort}`,
    `Nginx  ${input.nginxRunning ? "运行中" : "未运行"}`,
    `php-cgi  ${input.phpRunning ? "运行中" : "未运行"}`,
  ];
}
