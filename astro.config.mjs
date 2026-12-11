// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';
import starlightSidebarTopics from 'starlight-sidebar-topics';
import cGrammar from '@shikijs/langs/c';

const ccxGrammar = JSON.parse(
	readFileSync(new URL('./src/grammars/ccx.tmLanguage.json', import.meta.url), 'utf8'),
);

export default defineConfig({
	site: 'https://ccx-lang.github.io',
	integrations: [
		starlight({
			title: 'CCX',
			description: 'CCX 是可自举的现代 C 语言，按目标直接生成机器码，并用内置链接器生成可执行产物。',
			logo: { src: './src/assets/ccx.svg', alt: 'CCX' },
			favicon: '/favicon.svg',
			defaultLocale: 'root',
			locales: {
				root: { label: '简体中文', lang: 'zh-CN' },
			},
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/ccx-lang/ccx' }],
			editLink: { baseUrl: 'https://github.com/ccx-lang/ccx-lang.github.io/edit/main/' },
			lastUpdated: true,
			customCss: ['./src/styles/theme.css'],
			components: {
				Hero: './src/components/Hero.astro',
			},
			expressiveCode: {
				shiki: { langs: [...cGrammar, ccxGrammar] },
			},
			plugins: [
				starlightLinksValidator(),
				starlightSidebarTopics(
					[
						{
							label: '学习',
							link: '/start/what-is-ccx/',
							icon: 'open-book',
							items: [
								{
									label: '开始',
									items: [
										'start/what-is-ccx',
										'start/install',
										'start/quick-start',
										'start/for-c-programmers',
									],
								},
								{
									label: '语言指南',
									items: [
										'guide/first-module',
										'guide/types',
										'guide/structs-and-methods',
										'guide/heap',
										'guide/modules',
										'guide/build-manifest',
										'guide/c-interop',
										'guide/targets',
										'guide/testing',
									],
								},
							],
						},
						{
							label: '参考',
							link: '/reference/notation/',
							icon: 'document',
							items: [
								{
									label: '语言参考',
									items: [
										'reference/notation',
										'reference/lexical',
										'reference/modules',
										'reference/config',
										'reference/types',
										'reference/declarations',
										'reference/functions',
										'reference/heap',
										'reference/expressions',
										'reference/statements',
										'reference/attributes',
										'reference/c-linkage',
										'reference/tests',
										'reference/grammar',
									],
								},
								{
									label: '工具',
									items: ['tools/cli', 'tools/build-manifest', 'tools/test-and-coverage', 'tools/ir'],
								},
								{
									label: '目标与平台',
									items: [
										'targets/support',
										'targets/linux',
										'targets/macos',
										'targets/windows',
										'targets/bare-metal',
										'targets/wasm',
										'targets/import-libraries',
									],
								},
							],
						},
						{
							label: '项目',
							link: '/project/changelog/',
							icon: 'information',
							items: [
								{
									label: '版本',
									items: ['project/changelog', 'project/breaking-changes', 'project/roadmap'],
								},
								{
									label: '编译器内部',
									collapsed: true,
									items: [
										'internals/architecture',
										'internals/optimization',
										'internals/target-description',
										'internals/linking',
										'internals/managed-heap',
										'internals/bootstrap',
										'internals/contributing',
									],
								},
							],
						},
					],
					{ exclude: ['/'] },
				),
			],
		}),
	],
});
