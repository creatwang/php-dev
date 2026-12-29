# pdev deploy 产品说明

这是一份临时能力：在命令行触发已经存在的 Jenkins 任务，避免每次打开多个 Jenkins 网页再逐个点构建。它不改现有的本地 Nginx / PHP 流程，也不依赖 `pdev init`。以后不用时，去掉命令和当前目录里的配置文件即可。

`pdev deploy` 只负责读配置、触发构建、等待结束、打印结果。拉代码、打包、发到服务器，仍由现有 Jenkins 任务完成。

## 命令

```powershell
pdev deploy
pdev deploy 测试服
```

| 命令 | 作用 |
| --- | --- |
| `pdev deploy` | 读取当前目录的 `pdev-deploy.yml`，列出组，选一组后启动 |
| `pdev deploy 测试服` | 直接启动名为 `测试服` 的那一组 |

不提供 `pdev jenkins`。地址、用户名、Token、任务名都写在 YAML 里，不进 `%USERPROFILE%\.php-dev\config.json`。

## 配置文件

文件名固定为当前目录下的 `pdev-deploy.yml`。按组分。一个组可以包含多台 Jenkins。同一个任务名可以出现在多个组里。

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
    token: another-token
    jobs:
      - pdms-admin

预发:
  - url: http://10.0.0.3:8080
    user: admin
    token: third-token
    jobs:
      - pdms-back
```

每一台 Jenkins 必填：

- `url`：Jenkins 地址
- `user`：用户名
- `token`：API Token
- `jobs`：任务名列表，至少一条

Jenkins 远程调用使用用户名加 API Token。Token 代替登录密码，用户名用来确认身份。

这份文件含 Token，不要提交到 Git。

任务按无参数构建处理。点构建即可，命令行不再询问分支或其他参数。

## 启动过程

1. 读取当前目录的 `pdev-deploy.yml`。
2. 若命令带了组名，使用该组；否则列出组名，用上下键选一组。
3. 同时触发该组里的全部任务。
4. 若 Jenkins 开启了 CSRF，先取 crumb，再提交构建。
5. 等待每个任务构建结束。默认最多等 30 分钟。
6. 打印每个任务的结果，以及这次构建对应的 `短id:备注`。
7. 打印汇总。有失败或超时，退出码为 1。

一个任务失败或超时，其他任务继续等待，最后一起汇总。

`Ctrl+C` 只停止本地等待。已经在 Jenkins 上运行的构建继续执行。

## 输出

```text
测试服  10.0.0.1  pdms-back   成功  a1b2c3d:修复登录超时
测试服  10.0.0.1  pdms-front  失败  d4e5f6a:这是一段比较长的提交备注会被截断...
测试服  10.0.0.2  pdms-admin  成功  9f8e7d6:调整权限校验
完成：成功 2，失败 1
```

每一行依次是：组名、Jenkins 主机、任务名、结果、`短id:备注`。

`短id:备注` 这一列最多 80 个字符。短 id 取 commit 的前 7 位。备注取提交说明的第一行。超出部分截掉，末尾加 `...`。

commit 取这次构建实际检出的 Git 版本，不取 Jenkins 页面上另一次构建的记录。这次构建没有新提交时，仍用本次实际检出的那次提交。

取不到 commit 时，这一列写成 `无`。只有 id、没有备注时，只打印短 id。

## 失败提示

| 情况 | 提示 |
| --- | --- |
| 当前目录没有 `pdev-deploy.yml` | 先在当前目录创建 `pdev-deploy.yml` |
| YAML 缺字段或格式不对 | 指出缺的是组、地址、用户名、Token 还是任务名 |
| 组名不存在 | 写出文件里现有的组名 |
| 连不上 Jenkins | 写出地址，说明连不上 |
| 用户名或 Token 不对 | 写出地址，说明 Token 可能已过期或被撤销，并提示更新当前目录的 `pdev-deploy.yml` |
| 任务名不存在 | 写出地址和任务名 |
| 构建失败 | 该行标失败，并带上这次的 `短id:备注`、构建地址和控制台日志末尾 |
| 等构建超时 | 该行标超时。默认最多等 30 分钟 |

## 不在这一版里

- 交互式配置 Jenkins
- 把 Jenkins 配置写进现有 `config.json`
- 新建或修改 Jenkins 任务
- 填写构建参数
- 跟随构建日志
- 定时触发
- 回滚
- 一次启动文件里的全部组
