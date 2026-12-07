import { execSync } from 'node:child_process';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

// Unit tests must not depend on a developer's .env or shell exports. These defaults sit above the
// plugin call because the SvelteKit plugin bakes $env/dynamic/private into test modules when it
// resolves the config. ??= leaves dev and build untouched and lets a deliberate override win.
if (process.env.VITEST) {
	process.env.DATABASE_URL ??= ':memory:';
	process.env.ORIGIN ??= 'http://localhost:5173';
	process.env.BETTER_AUTH_URL ??= 'http://localhost:5173';
	process.env.BETTER_AUTH_SECRET ??= 'vitest-suite-secret-not-used-outside-tests';
}

// The build SHA shown in the UI is baked in at build time from the git checkout. Railpack builds
// from the full clone, .git included; a build outside a checkout keeps the 'unknown' placeholder.
function buildInfo() {
	let sha = 'unknown';
	try {
		sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		// Not a git checkout; keep the 'unknown' placeholder.
	}
	return { sha: sha || 'unknown', date: new Date().toISOString().slice(0, 10) };
}

const { sha: BUILD_SHA, date: BUILD_DATE } = buildInfo();

export default defineConfig({
	define: {
		__APP_BUILD_SHA__: JSON.stringify(BUILD_SHA),
		__APP_BUILD_DATE__: JSON.stringify(BUILD_DATE)
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter(),

			// Kit's origin check cannot be scoped to a path; `handleCsrf` in hooks.server.ts applies
			// it to everything but `/api/*`, so a Bearer-key file upload is not refused.
			csrf: { trustedOrigins: ['*'] },

			typescript: {
				config: (config) => {
					// SvelteKit's generated tsconfig always has `include`; its callback is typed Record<string, any>.
					// eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- SAFETY: see the comment above.
					config.include.push('../drizzle.config.ts', '../scripts/**/*.ts');
				}
			}
		})
	],
	ssr: {
		external: ['better-sqlite3'],
		noExternal: ['zod']
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
