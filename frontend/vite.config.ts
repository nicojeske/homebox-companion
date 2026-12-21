/// <reference types="vitest/config" />
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { visualizer } from 'rollup-plugin-visualizer';
import { svelteTesting } from '@testing-library/svelte/vite';

const isAnalyze = process.env.ANALYZE === 'true';

export default defineConfig({
	plugins: [
		sveltekit(),
		// Bundle analyzer - generates stats.html when ANALYZE=true
		isAnalyze &&
		visualizer({
			filename: 'stats.html',
			open: false,
			gzipSize: true,
			brotliSize: true,
		}),
	].filter(Boolean),
	server: {
		proxy: {
			'/api': {
				target: 'http://localhost:8000',
				changeOrigin: true,
			},
		},
	},
	test: {
		// Keep transformed modules on disk (node_modules/.vitest-cache) so reruns skip the
		// transform step, which dominates a run.
		fsModuleCache: true,
		// Vitest defaults to one worker per core minus one (31 on a 32-core box), each
		// 300-500 MB: a few parallel runs exhaust RAM. Four is plenty for this suite;
		// `--maxWorkers=<n>` on the command line still overrides it.
		maxWorkers: 4,
		projects: [
			{
				// Pure logic and stores: node, fast.
				extends: true,
				test: {
					name: 'unit',
					environment: 'node',
					include: ['src/**/*.test.ts'],
					exclude: ['src/**/*.component.test.ts'],
				},
			},
			{
				// Component tests render Svelte 5 components in jsdom: `*.component.test.ts`.
				extends: true,
				plugins: [svelteTesting()],
				resolve: { conditions: ['browser'] },
				test: {
					name: 'component',
					environment: 'jsdom',
					include: ['src/**/*.component.test.ts'],
					setupFiles: ['./vitest.component-setup.ts'],
				},
			},
		],
	},
});
