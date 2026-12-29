# php-dev

在 Windows 上用一份 Nginx 和 `php-cgi.exe` 切换本地 PHP 项目。工具负责询问配置、写入 Nginx 站点、启动和停止进程。PHP 代码仍由 `php-cgi.exe` 执行，Xdebug 仍使用这份 PHP 自己的 `php.ini`。

第一版只支持 Windows，并且只支持 Laravel。`dev` 跟随项目里的 Laravel 日志：有 `storage\logs\laravel.log` 就看这个文件，按天分割时看当天的 `storage\logs\laravel-日期.log`。

## 环境

- Node.js 20 或更高版本
- pnpm
- Nginx。没有的话，`init` 可以下载
- 带 `php-cgi.exe` 的 PHP。断点调试需要这份 PHP 已经加载 Xdebug

## 安装

在本目录先编译：

```powershell
pnpm install
pnpm build
pnpm add -g .
```

安装后可以在任意目录执行 `pdev` 或 `php-dev`，两个命令效果相同。查看版本：

```powershell
pdev -v
php-dev -v
```

## 初始化

第一次配置用这个命令。它会先问 Nginx 从哪里来：下载一份，或者使用本机已有目录。下载时会先停掉工具启动的 Nginx 和 `php-cgi`，删掉以前下载的 Nginx，再用上下键选择稳定版。文件放在 `%USERPROFILE%\.php-dev\nginx\nginx-版本号`。如果选本机目录，目录里要有 `nginx.exe` 和 `conf\nginx.conf`。

```powershell
pdev init
```

接着按提示输入：

1. 项目备注名，以及 `public` 目录。该目录下要有 `index.php`。可以连续添加多个项目。
2. 虚拟域名。直接回车则用 `http://127.0.0.1`，不需要改 hosts。
3. `php-cgi.exe` 路径。PATH 里找得到时会直接使用。

问完后会先打印核对结果，确认后才写入 Nginx：

- 站点文件：`<Nginx目录>\conf\php-dev.conf`
- 主配置里追加 `include php-dev.conf;`
- 项目监听 `80 default_server`，并认 `localhost`。IP、`127.0.0.1`、`localhost` 和虚拟域名都进项目。欢迎页仍听 80，只是不再占用 `localhost` 这个名字

工具不修改 hosts。使用域名时，需要自己用管理员身份加上：

```text
127.0.0.1 ya.test
```

配置保存在 `%USERPROFILE%\.php-dev\config.json`。再次执行 `init` 会覆盖它。已经初始化之后，可以单独加项目，或查看本机路径：

```powershell
pdev add -project
pdev remove -project
pdev config -path
```

`add -project` 只问备注名和 `public` 目录，追加到现有配置里。`remove -project` 用多选删除项目，至少保留一个。`config -path` 打印 pdev 目录、配置文件、下载的 Nginx 目录，以及当前正在使用的 Nginx 目录。

已经初始化过、想改配置时：

```powershell
pdev update
pdev update -domain
pdev update -nginx
pdev update -project
pdev update -php
```

`pdev update` 会重新确认 Nginx、项目、域名和 PHP，属于整份覆盖。只改一项时用后面这些命令。

`update -domain` 只改虚拟域名，并写进 Nginx。直接回车保持现在的域名。改完后如果 Nginx 正在运行，会重新加载配置。hosts 仍要自己改。

`update -nginx` 只改 Nginx。可以填版本号或本机目录，直接回车保持不变。版本号形如 `1.30.9`，会下载并改用新目录。本机目录里要有 `nginx.exe` 和 `conf\nginx.conf`。

`update -project` 只改已有项目。多个项目时先选一个，再改备注名和 `public` 目录。追加新项目仍用 `pdev add -project`。

`update -php` 只改 `php-cgi.exe` 路径。

整份 `pdev update` 时，Nginx 这一步同样可以填版本号或本机目录。配了多个项目时，用上下键选一个，回车后重新填备注名和 `public` 目录。其他项目保持原样。选「完成」就不再改项目。只有一个项目时，直接重新填写，回车保持原值。

## 启动和停止

```powershell
pdev dev
pdev dev pdms
pdev dev -p 4523
pdev status
pdev list
pdev doctor
pdev log
pdev stop
```

`dev` 把站点 `root` 改成该项目的 `public` 目录，然后启动或重新加载 Nginx，并在 `127.0.0.1:4523` 启动 `php-cgi.exe`。可以写项目备注名，例如 `pdev dev pdms`。不写名字时，有上次的项目就继续启动它；还没有上次记录、又配了多个项目，才用上下箭头选择。`-p` 或 `--port` 可以换成其他 FastCGI 端口，同时改 Nginx 的 `fastcgi_pass`。这个端口会写进配置，下次不带 `-p` 仍用上次的值。`80` 和 `9003` 不能拿来给 `php-cgi`。配了域名但 hosts 里还没有时，启动时会提示要加的那一行。工具会等到 80 和 FastCGI 端口都开始监听，再提示启动成功。启动失败时会打印 Nginx 错误日志末尾。启动成功后留在当前窗口，打印 HTTP 端口、FastCGI 端口、虚拟域名、局域网 IP、对外 IP 和 localhost，并跟着刷该项目的 Laravel 日志。单文件通道看 `storage\logs\laravel.log`，按天分割看当天的 `storage\logs\laravel-日期.log`。日志文件还不存在时会提示，等项目写出后再跟上。按 `Ctrl+C` 会同时停掉 Nginx 和 `php-cgi.exe`。

`status` 打印当前项目、域名、HTTP 端口、FastCGI 端口，以及 Nginx 和 `php-cgi` 是否在运行。`list` 列出已配置项目，并标出上次启动和当前站点。`doctor` 检查 Nginx 目录、`php-cgi`、项目目录、站点文件、hosts 和端口占用。

`log` 输出 Nginx 的 `logs\error.log`。按 `Ctrl+C` 只停止查看，不会关闭站点。

`stop` 用于窗口已经关掉、进程还在的时候。它先让这份 Nginx 正常退出，再结束对应的 `php-cgi.exe`。80 或当前 FastCGI 端口若被别的程序占用，只提示进程名，不强制结束。

要连本地配置和工具下载的 Nginx 一起清掉时：

```powershell
pdev uninstall
```

它会先确认，再停止 Nginx 和 `php-cgi.exe`，然后删除 `%USERPROFILE%\.php-dev`。如果当前 Nginx 是你自己的目录，这份 Nginx 会留下，只撤掉 `php-dev.conf` 和 `nginx.conf` 里的 include。PHP、hosts 和项目目录不会删。全局命令还在，需要再执行 `npm uninstall -g php-dev`。

## 队列

只支持 Laravel。队列名从项目代码里的 `onQueue(...)` 扫出来，并带上 `default`。字符串会直接收录；`JobEnum::PROCESS_CREATE_SUB`、`ImportTaskService::IMPORT_QUEUE` 这类类常量会先解析成实际队列名。

```powershell
pdev queue work redis
pdev queue:listen database
```

运行模式和驱动都是你输入的，会原样传给 Laravel，不限制成某几个固定值。上面的 `work`、`listen`、`redis`、`database` 只是例子。省略时会再问一次，驱动输入框会带上该项目 `.env` 里的 `QUEUE_CONNECTION`，可以改掉。

实际执行的是：

```text
php artisan queue:你输入的模式 你输入的驱动 --queue=选中的队列
```

回车后是多选列表。可以输入字符过滤，上下键移动，空格打勾，再回车开始。选 `all` 会把扫到的队列放进同一个进程。每个项目会记住上次的勾选，下次打开时已经勾上，队列名从代码里消失后会自动去掉。

列表里靠前的队列先被处理。按 `Ctrl+C` 只停这个队列进程，不停 Nginx 和站点。

## Jenkins 部署

这是临时命令，不依赖 `pdev init`。在当前目录放 `pdev-deploy.yml`，按组分好 Jenkins 地址、用户名、API Token 和任务名。同一组可以写多台服务器。完整示例见仓库里的 `pdev-deploy.example.yml`。复制成 `pdev-deploy.yml` 后再填真实 Token。这份文件含 Token，不要提交到 Git。

```yaml
测试服:
  - url: http://10.0.0.1:8080
    user: admin
    token: your-api-token
    jobs:
      - pdms-back
      - pdms-front
  - url: http://10.0.0.2:8080
    user: admin
    token: another-api-token
    jobs:
      - pdms-admin
```

```powershell
pdev deploy
pdev deploy 测试服
```

`pdev deploy 测试服` 直接启动这一组。不写组名时，先列出组再选。命令会同时触发组里的任务，哪个先结束就先打印哪一行，以及 `短id:备注`。这一列最多 80 个字符。一个任务失败不影响其他任务。构建失败时会打印这次构建的地址，以及控制台日志末尾。用户名或 Token 不对时，会提示 Token 可能已过期或被撤销，需要更新当前目录的 `pdev-deploy.yml`。`Ctrl+C` 只停止本地等待，Jenkins 上已经开始的构建会继续跑。

## 调试

`php-cgi.exe` 启动时不加 `-n`，因此会加载它旁边的 `php.ini`。其中如果有：

```ini
xdebug.mode=debug
xdebug.start_with_request=yes
xdebug.client_port=9003
```

每个页面请求都会自动连接 PhpStorm。在 PhpStorm 里打开 **Start Listening for PHP Debug Connections**（工具栏电话筒），并在代码行号处打断点。

PhpStorm 没在监听时，Xdebug 会等待大约 200 毫秒后继续打开页面，这不是启动失败。本工具不占用、也不关闭 9003 端口。
