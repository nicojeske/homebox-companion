import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import svelteParser from 'svelte-eslint-parser';
import tailwindcss from 'eslint-plugin-tailwindcss';
import globals from 'globals';
import design from './eslint-rules/design-tokens.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('eslint').Linter.Config[]} */
export default [
	// Base JS recommended rules
	js.configs.recommended,

	// TypeScript recommended rules
	...tseslint.configs.recommended,

	// Svelte recommended rules
	...svelte.configs['flat/recommended'],

	// Tailwind CSS plugin - flat config presets
	...tailwindcss.configs['flat/recommended'],

	// Global config for JS/TS files
	{
		files: ['**/*.js', '**/*.ts'],
		languageOptions: {
			ecmaVersion: 2022,
			sourceType: 'module',
			globals: {
				...globals.browser,
				...globals.node,
			},
			parser: tseslint.parser,
			parserOptions: {
				project: false,
			},
		},
	},

	// Svelte files config
	{
		files: ['**/*.svelte'],
		languageOptions: {
			parser: svelteParser,
			parserOptions: {
				parser: tseslint.parser,
			},
			globals: {
				...globals.browser,
				...globals.node,
				// DOM types used in TypeScript type annotations
				HTMLInputElement: 'readonly',
				HTMLTextAreaElement: 'readonly',
				HTMLDivElement: 'readonly',
				HTMLPreElement: 'readonly',
				HTMLVideoElement: 'readonly',
				HTMLCanvasElement: 'readonly',
				HTMLImageElement: 'readonly',
				MouseEvent: 'readonly',
				KeyboardEvent: 'readonly',
				TouchEvent: 'readonly',
				WheelEvent: 'readonly',
				TouchList: 'readonly',
				Event: 'readonly',
				File: 'readonly',
				Blob: 'readonly',
				Image: 'readonly',
				Document: 'readonly',
				CanvasRenderingContext2D: 'readonly',
			},
		},
	},

	// Design tokens (AGENTS.md design system), checked in .svelte templates and scripts.
	// no-arbitrary-size is a ratchet: existing sizes warn, and the lint script's --max-warnings
	// fails on any new one. Lower the cap as sizes move to tokens.
	{
		files: ['**/*.svelte', '**/*.ts', '**/*.js'],
		ignores: ['**/*.test.ts'],
		plugins: { design },
		rules: {
			'design/no-arbitrary-size': 'warn',
			'design/no-raw-colour': 'error',
		},
	},

	// After an item write the screens refresh counts and Search through one helper, after a
	// location write the tree and Search through another (CLAUDE.md,
	// "Where Things Live"). The pages listed here only read on load.
	{
		files: ['src/**/*.svelte', 'src/**/*.ts'],
		ignores: [
			'**/*.test.ts',
			'src/lib/services/itemStateChange.ts',
			'src/lib/services/locationWrite.ts',
			'src/lib/services/chatToolRefresh.ts',
			'src/routes/+layout.svelte',
			'src/routes/+page.svelte',
			'src/routes/search/+page.svelte',
		],
		rules: {
			'no-restricted-syntax': [
				'error',
				{
					selector:
						"CallExpression[callee.object.name='searchCounts'][callee.property.name='refresh'], CallExpression[callee.object.name='searchState'][callee.property.name='revalidate']",
					message:
						'After an item write, call refreshAfterItemWrite() (or changeItemState) from $lib/services/itemStateChange; after a location write, refreshAfterLocationWrite() from $lib/services/locationWrite.',
				},
			],
		},
	},

	// Tailwind-specific settings
	{
		settings: {
			tailwindcss: {
				// Absolute path to the tailwind config. A bare relative path here
				// makes eslint-plugin-tailwindcss's tailwindcss-package lookup fail
				// (tailwind-api-utils computes `pwd = path.dirname(config)`, which for
				// a bare filename is the non-absolute string ".", and mlly's
				// file-URL-based resolver throws on that - it needs an absolute base).
				config: path.join(__dirname, 'tailwind.config.js'),
				// Support class attributes in Svelte templates
				callees: ['classnames', 'clsx', 'cn'],
				// Validate classes in Svelte files
				classRegex: '^class(Name)?$',
			},
		},
		rules: {
			// Catch invalid/non-existent Tailwind classes
			'tailwindcss/no-custom-classname': ['warn', {
				// Allow these custom utility classes from app.css
				whitelist: [
					'btn-icon',
					'btn-icon-touch',
					'input',
					'input-error',
					'input-expandable',
					'label',
					'label-chip',
					'label-chip-selected',
					'animate-in',
					'glass',
					'pb-safe',
					'pt-safe',
					'bottom-nav-offset',
					'skeleton',
					'stagger-\\d+',
					'animate-stagger',
					'checkmark-draw',
					'success-scale',
					'success-badge',
					'page-content',
					'fixed-bottom-panel',
					'empty-state',
					'complete-pop',
					'vt-enabled',
					'markdown-content',
				],
			}],
			// Enforce consistent class ordering - handled by prettier-plugin-tailwindcss
			'tailwindcss/classnames-order': 'off',
			// Warn about conflicting classes like "p-2 p-4"
			'tailwindcss/enforces-negative-arbitrary-values': 'warn',
			// Suggest shorthand like "mx-2" instead of "ml-2 mr-2"
			'tailwindcss/enforces-shorthand': 'warn',
			// Off: it never sees Svelte templates. design/no-arbitrary-size covers them (below).
			'tailwindcss/no-arbitrary-value': 'off',
			// Warn about contradicting classes
			'tailwindcss/no-contradicting-classname': 'error',
		},
	},

	// TypeScript rule adjustments
	{
		rules: {
			'@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
			'@typescript-eslint/no-explicit-any': 'off',
		},
	},

	// Svelte-specific rule overrides (only truly acceptable exceptions)
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		rules: {
			// Unused svelte-ignore comments are harmless noise
			'svelte/no-unused-svelte-ignore': 'off',
		},
	},

	// Ignore build output and dependencies
	{
		ignores: [
			'build/**',
			'.svelte-kit/**',
			'node_modules/**',
		],
	},
];
