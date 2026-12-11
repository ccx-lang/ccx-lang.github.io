# ccx-lang.github.io

CCX 文档站 <https://ccx-lang.github.io> 的源码，用 [Astro Starlight](https://starlight.astro.build/) 构建。语言与编译器在 [ccx-lang/ccx](https://github.com/ccx-lang/ccx)。

```sh
npm ci
npm run dev      # 本地预览 http://localhost:4321
npm run build    # 生成 dist/ 并校验站内链接
```

推送到 `main` 后，`.github/workflows/deploy.yml` 构建并发布到 GitHub Pages。写作约定见 [AGENTS.md](AGENTS.md)。
