# npm audit fix（2026-12，仅锁文件，无 --force）

- 基点：main `bced7d10d832b22532139833be38273c3e080d67`
- 环境：node v22.23.5、npm 10.9.9（Debian 13 aarch64）
- 占位环境变量（与 CI 一致，仅命令行前缀传入，不写 .env）：`PUBLIC_SUPABASE_URL`、`PUBLIC_SUPABASE_KEY`、`AZ_E2E_FIXTURES=1`
- 命令：`npm audit fix`（无 `--force`、无 `--legacy-peer-deps`）；`package.json` 未变（blob `c4614d1a`）

## 告警数量（critical / high / moderate / low = total）

| 口径                 | 修前                | 修后               |
| -------------------- | ------------------- | ------------------ |
| 生产（`--omit=dev`） | 2 / 9 / 4 / 1 = 16  | 1 / 9 / 3 / 1 = 14 |
| 完整                 | 4 / 10 / 7 / 1 = 22 | 3 / 9 / 4 / 1 = 17 |

## 锁文件中版本变化的包（11 项）

| 包                                                                       | 旧      | 新       | 大版本 |
| ------------------------------------------------------------------------ | ------- | -------- | ------ |
| @eslint/config-array                                                     | 0.23.5  | 0.23.7   | 否     |
| node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch | 11.0.9  | （移除） | 否     |
| cross-spawn                                                              | 7.0.6   | 7.1.2    | 否     |
| eslint                                                                   | 10.13.0 | 10.16.0  | 否     |
| fast-xml-builder                                                         | 1.3.1   | 1.3.2    | 否     |
| fast-xml-parser                                                          | 5.11.2  | 5.12.1   | 否     |
| is-unsafe                                                                | 2.0.2   | 2.0.3    | 否     |
| minimatch                                                                | 10.2.6  | 11.0.12  | 是     |
| tar                                                                      | 7.5.22  | 7.5.24   | 否     |
| ws                                                                       | 8.22.0  | 8.23.1   | 否     |
| xml-naming                                                               | 0.3.0   | 0.3.1    | 否     |

说明：直接依赖只有 `eslint`（devDependency）变化，且为 minor 版本（10.13.0 → 10.16.0）。唯一的大版本变化是传递依赖 `minimatch`（顶层，10.2.6 → 11.0.12）。

## 本地验证

- 修前：`npm ci`、`npm run build`、`npm run test:unit`（64 个文件、1118 项）全部通过
- 修后：删除 node_modules 后，`npm ci`、`npm run build`、`npm run test:unit`（64 个文件、1118 项）全部通过

## 剩余告警（修后完整口径，包名｜级别｜修复方式）

- @astrojs/sitemap｜high｜直接｜需 @astrojs/sitemap@3.7.7
- @astrojs/vercel｜high｜直接｜需 @astrojs/vercel@12.0.0（大版本）
- @vercel/nft｜moderate｜传递｜需 @astrojs/vercel@12.0.0（大版本）
- @vercel/routing-utils｜high｜传递｜需 @astrojs/vercel@12.0.0（大版本）
- @vitest/mocker｜moderate｜传递｜需 vitest@5.1.2（大版本）
- astro｜critical｜直接｜需 astro@7.4.14（大版本）
- esbuild｜low｜传递｜需 astro@7.4.14（大版本）
- glob｜moderate｜传递｜需 @astrojs/vercel@12.0.0（大版本）
- minimatch｜moderate｜传递｜需 @astrojs/vercel@12.0.0（大版本）
- nodemailer｜high｜直接｜需 nodemailer@10.6.5（大版本）
- path-to-regexp｜high｜传递｜需 @astrojs/vercel@12.0.0（大版本）
- sharp｜high｜传递｜需 astro@7.4.14（大版本）
- tar｜high｜传递｜npm 显示有非大版本修复，但本次 fix 后仍报告，原因未查（NOT_RUN）
- tinypool｜critical｜传递｜需 vitest@5.1.2（大版本）
- vitest｜critical｜直接｜需 vitest@5.1.2（大版本）
- zod｜high｜传递｜需 astro@7.4.14（大版本）
- zod-to-ts｜high｜传递｜需 astro@7.4.14（大版本）

生产口径下不含 @vitest/mocker、tinypool、vitest，其余项与上表相同。

## 未处理（另批）

- astro、nodemailer、@astrojs/vercel、vitest 的大版本升级
- @astrojs/sitemap 的修复版本 3.7.7（需单独评估）
- tar 的残余告警

## NOT_RUN

- 真实环境（生产 Supabase、Vercel）未运行
- E2E、lighthouse、design、devices 未在本机运行，以 CI 结果为准
