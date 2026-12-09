import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import vitest from '@vitest/eslint-plugin';
import unicorn from 'eslint-plugin-unicorn';
import sonarjs from 'eslint-plugin-sonarjs';
import boundaries from 'eslint-plugin-boundaries';
import { importX } from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	js.configs.recommended,
	ts.configs.recommended,
	// The full strict and stylistic type-checked sets, scoped to the files that have a program
	// (set up by the type-aware block below). Playwright's config is outside every tsconfig, so
	// the type-aware rules stay off there.
	...ts.configs.strictTypeChecked.map((config) => ({
		...config,
		// Keep the preset's own file scope for eslint-recommended (core rules such as
		// prefer-const misread Svelte's rune destructuring); widen only the base and rules.
		files: config.files ?? ['**/*.{ts,tsx,mts,cts}', '**/*.svelte', '**/*.svelte.ts'],
		ignores: ['playwright.config.ts']
	})),
	...ts.configs.stylisticTypeChecked.map((config) => ({
		...config,
		files: config.files ?? ['**/*.{ts,tsx,mts,cts}', '**/*.svelte', '**/*.svelte.ts'],
		ignores: ['playwright.config.ts']
	})),
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		// Type-aware rules, ported from cloudflare/oxlint-config.
		files: ['**/*.{ts,tsx,mts,cts}', '**/*.svelte', '**/*.svelte.ts'],
		ignores: ['playwright.config.ts'],
		plugins: { unicorn },
		languageOptions: {
			parserOptions: { projectService: true, extraFileExtensions: ['.svelte'], parser: ts.parser }
		},
		rules: {
			eqeqeq: 'error',
			'no-eval': 'error',
			'no-promise-executor-return': 'error',
			'unicorn/prefer-set-has': 'error',
			// Not in either preset.
			'@typescript-eslint/consistent-type-imports': 'error',
			'@typescript-eslint/no-unsafe-type-assertion': 'error',
			// Every option spelled out: an omitted one falls back to the rule's own default (`true`),
			// not the strict preset's `false`. Numbers are the one type a message may interpolate bare.
			'@typescript-eslint/restrict-template-expressions': [
				'error',
				{
					allowNumber: true,
					allowAny: false,
					allowBoolean: false,
					allowNullish: false,
					allowRegExp: false,
					allowNever: false
				}
			],
			// An empty query parameter (`?from=`, `?tag=`) means "not given": `||` is what says so, and
			// `??` would keep the empty string. Strings stay `||`-able; everything else gets `??`.
			'@typescript-eslint/prefer-nullish-coalescing': [
				'error',
				{ ignorePrimitives: { string: true } }
			],
			'@typescript-eslint/switch-exhaustiveness-check': [
				'error',
				{ allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: true }
			]
		}
	},
	{
		// Structure, everywhere the app is written: files and functions stay one idea long, branching
		// stays shallow, and the sonarjs rules catch the copy-paste and dead branches a reader misses.
		files: ['**/*.{ts,tsx,mts,cts}', '**/*.svelte', '**/*.svelte.ts'],
		plugins: { sonarjs, unicorn },
		rules: {
			'max-lines': ['error', { max: 1000, skipBlankLines: true, skipComments: true }],
			'max-depth': ['error', 4],
			'no-lonely-if': 'error',
			'no-else-return': ['error', { allowElseIf: false }],
			'no-useless-return': 'error',
			'@typescript-eslint/max-params': ['error', { max: 4 }],
			'unicorn/no-array-reduce': 'error',
			'sonarjs/cognitive-complexity': ['error', 15],
			'sonarjs/no-identical-functions': 'error',
			'sonarjs/no-duplicated-branches': 'error',
			'sonarjs/no-all-duplicated-branches': 'error',
			'sonarjs/no-collapsible-if': 'error',
			'sonarjs/no-nested-conditional': 'error',
			'sonarjs/no-redundant-jump': 'error',
			'sonarjs/prefer-immediate-return': 'error',
			'sonarjs/prefer-single-boolean-return': 'error',
			'sonarjs/no-small-switch': 'error',
			'sonarjs/no-inverted-boolean-check': 'error',
			'sonarjs/no-useless-catch': 'error',
			'sonarjs/no-identical-conditions': 'error',
			'sonarjs/no-gratuitous-expressions': 'error',
			'sonarjs/no-redundant-boolean': 'error'
		}
	},
	{
		// Production source only: a function is one screen long. Tests are left out because a
		// `describe` block is long by design, not by sloppiness.
		files: ['src/**/*.{ts,svelte}'],
		ignores: ['**/*.test.ts', '**/*.svelte.test.ts', '**/*.test.svelte'],
		rules: {
			'max-lines-per-function': ['error', { max: 120, skipBlankLines: true, skipComments: true }]
		}
	},
	{
		// A value import cycle is a design fault, not a style one: it makes the load order decide the
		// behaviour. Type-only cycles are ignored, because they vanish at compile time.
		files: ['**/*.{ts,tsx,mts,cts}', '**/*.svelte', '**/*.svelte.ts'],
		ignores: ['playwright.config.ts'],
		plugins: { 'import-x': importX },
		settings: {
			// `extensions` is not cosmetic: without it no-cycle resolves no extensionless TS import and
			// silently reports nothing.
			'import-x/resolver-next': [
				createTypeScriptImportResolver({ project: './tsconfig.json', alwaysTryTypes: true })
			],
			'import-x/extensions': ['.ts', '.tsx', '.mts', '.cts', '.js', '.svelte']
		},
		rules: {
			'import-x/no-cycle': 'error',
			'import-x/no-self-import': 'error'
		}
	},
	{
		// Layer boundaries (docs/architecture.md). The planner seam is the one entry to the schedule:
		// routes name domain operations through its barrel and never reach into it or into Drizzle.
		// scripts/ and e2e/ are out of scope on purpose: tooling may seed through seam internals.
		files: ['src/**/*.{ts,svelte}'],
		plugins: { boundaries },
		settings: {
			'import/resolver': {
				typescript: { project: './tsconfig.json', alwaysTryTypes: true }
			},
			'boundaries/elements': [
				{ type: 'planner', pattern: 'src/lib/server/planner', partialMatch: false },
				{ type: 'db', pattern: 'src/lib/server/db', partialMatch: false },
				{ type: 'backup', pattern: 'src/lib/server/backup', partialMatch: false },
				{ type: 'server', pattern: 'src/lib/server', partialMatch: false },
				{ type: 'client', pattern: 'src/lib/client', partialMatch: false },
				{ type: 'ui', pattern: 'src/lib/ui', partialMatch: false },
				{ type: 'components', pattern: 'src/lib/components', partialMatch: false },
				{ type: 'shared', pattern: 'src/lib', partialMatch: false },
				{ type: 'routes', pattern: 'src/routes', partialMatch: false },
				{ type: 'app', pattern: 'src', partialMatch: false }
			],
			'boundaries/files': [{ pattern: 'src/**/*.css', category: 'style' }]
		},
		rules: {
			'boundaries/dependencies': [
				'error',
				{
					default: 'disallow',
					checkAllOrigins: true,
					policies: [
						{ allow: { to: { module: { origin: ['external', 'core'] } } } },
						{ allow: { to: { element: { type: 'shared' } } } },
						{ allow: { to: { file: { categories: 'style' } } } },
						{
							from: { element: { type: 'ui' } },
							disallow: {
								to: {
									element: {
										types: ['components', 'client', 'routes', 'server', 'db', 'backup', 'planner']
									}
								}
							}
						},
						{
							from: { element: { types: ['client', 'components', 'routes'] } },
							allow: { to: { element: { type: 'ui' } } }
						},
						{
							from: { element: { types: ['components', 'routes'] } },
							allow: { to: { element: { type: 'client' } } }
						},
						{
							from: { element: { type: 'routes' } },
							allow: { to: { element: { types: ['components', 'server', 'backup'] } } }
						},
						{
							from: { element: { types: ['shared', 'client', 'components'] } },
							allow: { to: { element: { type: 'planner', fileInternalPath: 'index.ts' } } },
							dependency: { kind: 'type' }
						},
						{
							from: { element: { types: ['routes', 'server', 'backup', 'app'] } },
							allow: { to: { element: { type: 'planner', fileInternalPath: 'index.ts' } } }
						},
						{
							from: { element: { types: ['planner', 'server', 'backup'] } },
							allow: { to: { element: { type: 'db' } } }
						},
						{
							from: { element: { type: 'routes' } },
							allow: { to: { element: { type: 'db', fileInternalPath: 'client.ts' } } }
						},
						{
							from: { element: { type: 'app' } },
							allow: { to: { element: { type: 'server' } } }
						},
						{
							from: { element: { type: 'routes' } },
							disallow: { to: { module: { source: 'drizzle-orm' } } }
						},
						{
							from: { element: { types: ['shared', 'ui', 'components', 'client'] } },
							disallow: { to: { module: { source: 'drizzle-orm' } } }
						}
					]
				}
			]
		}
	},
	{
		// The engine is the pure scheduling function (docs/architecture.md): no I/O, no clock, no
		// database. It may import $lib/date and nothing else from outside itself.
		files: ['src/lib/server/planner/engine.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							regex: '^(?!\\$lib/date$)',
							message:
								'The engine is the pure scheduling function: no I/O, no clock, no Drizzle (docs/architecture.md). It may import $lib/date only.'
						}
					]
				}
			]
		}
	},
	{
		// Outside every tsconfig, so not type-aware: the Playwright config is linted without a project.
		files: ['playwright.config.ts'],
		languageOptions: { parser: ts.parser }
	},
	{
		// Test files may use any, non-null assertions and unbound methods (cloudflare/oxlint-config overrides).
		files: ['**/*.{test,spec,integration,e2e}.{ts,tsx,mts,cts}', '**/__tests__/**'],
		rules: {
			'@typescript-eslint/no-explicit-any': 'off',
			'@typescript-eslint/no-non-null-assertion': 'off',
			'@typescript-eslint/no-unsafe-argument': 'off',
			'@typescript-eslint/no-unsafe-assignment': 'off',
			'@typescript-eslint/no-unsafe-member-access': 'off',
			'@typescript-eslint/only-throw-error': 'off',
			'@typescript-eslint/unbound-method': 'off',
			// Mocks are routinely async for the sake of the signature they stand in for, and stubs
			// routinely do nothing, so neither rule has a fault to find here.
			'@typescript-eslint/require-await': 'off',
			'@typescript-eslint/no-empty-function': 'off'
		}
	},
	// svelte/no-navigation-without-resolve wants every internal link built with resolve(). It reads
	// the href where the <a> or the goto() is written, so it can only check a URL that is literal at
	// that point. Everywhere else it is switched off by file, with the reason, rather than by a
	// comment at each line: the reason is a property of the file, and it does not change per link.
	{
		// A URL the teacher typed. It leaves the app, so resolve() must not touch it.
		files: [
			'src/lib/components/lesson-children.svelte',
			'src/lib/components/link-row.svelte',
			'src/routes/(app)/lessons/*/+page.svelte'
		],
		rules: {
			'svelte/no-navigation-without-resolve': 'off'
		}
	},
	{
		// Generic primitives. The href is a prop, so the caller resolves it and this file cannot.
		files: ['src/lib/ui/button.svelte', 'src/lib/components/renameable-row.svelte'],
		rules: {
			'svelte/no-navigation-without-resolve': 'off'
		}
	},
	{
		// Navigation helpers. Each is given a URL that is already built — by its caller, or from
		// page.url — so there is nothing here for resolve() to be applied to.
		files: ['src/lib/client/enhance.ts', 'src/lib/client/back.svelte.ts'],
		rules: {
			'svelte/no-navigation-without-resolve': 'off'
		}
	},
	{
		// A bare toThrow() passes on any error, including a TypeError from a broken test.
		files: ['**/*.test.ts'],
		plugins: { vitest },
		rules: { 'vitest/require-to-throw-message': 'error' }
	},
	{
		// A URL resolved at runtime: sessionHref and courseHref run resolve() inside them, the nav
		// rows' hrefs come from nav.ts, and one address is the browser's own (to.url). The rule
		// reads the href where it is written, so it cannot see through any of them.
		files: [
			'src/routes/(app)/+layout.svelte',
			'src/routes/(app)/+page.svelte',
			'src/routes/(app)/calendar/+page.svelte',
			'src/routes/(app)/classes/*/LaneSummary.svelte',
			'src/routes/(app)/classes/*/NextSessions.svelte',
			'src/routes/(app)/courses/*/+page.svelte',
			'src/routes/(app)/lessons/*/+page.svelte'
		],
		rules: {
			'svelte/no-navigation-without-resolve': 'off'
		}
	},
	{
		// The one {@html} in the app. Its input is markdown-it output produced with `html: false`,
		// so there is no raw HTML in it to sanitise.
		files: ['src/lib/components/markdown.svelte'],
		rules: {
			'svelte/no-at-html-tags': 'off'
		}
	}
);
