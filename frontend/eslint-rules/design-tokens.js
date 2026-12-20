/**
 * Design-token checks for class strings (AGENTS.md, Frontend Design System).
 *
 * eslint-plugin-tailwindcss 3.x never sees `class="..."` in .svelte templates: it reaches
 * templates through vue-eslint-parser's defineTemplateBodyVisitor, which svelte-eslint-parser
 * does not provide. These rules read every attribute value and string in .svelte and .ts files.
 *
 * - no-arbitrary-size: `gap-[6px]`, `min-h-[44px]`, `text-[13px]` -> a spacing/size token.
 * - no-raw-colour: `bg-white`, `text-neutral-400`, `bg-primary-500` -> a colour role token.
 */

const ARBITRARY_SIZE = /(?:^|[\s:'"`])(!?-?[a-z]+(?:-[a-z]+)*-\[-?\d*\.?\d+(?:px|rem)\])/g;
const RAW_COLOUR =
	/(?:^|[\s:'"`])((?:bg|text|border|ring|divide|outline|fill|stroke|from|via|to|shadow|placeholder|accent|caret|decoration)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary|success|warning|error)-\d{2,3})(?:\/\d+)?)(?=$|[\s'"`])/g;

function stringRule(pattern, message) {
	return {
		meta: { type: 'suggestion', schema: [], messages: { found: message } },
		create(context) {
			const check = (node, text) => {
				if (typeof text !== 'string') return;
				for (const match of text.matchAll(pattern)) {
					context.report({ node, messageId: 'found', data: { cls: match[1] } });
				}
			};
			return {
				SvelteLiteral: (node) => check(node, node.value),
				Literal: (node) => check(node, node.value),
				TemplateElement: (node) => check(node, node.value.cooked),
			};
		},
	};
}

export default {
	rules: {
		'no-arbitrary-size': stringRule(
			ARBITRARY_SIZE,
			"'{{cls}}' is an arbitrary size: use a spacing or size token (AGENTS.md design system)."
		),
		'no-raw-colour': stringRule(
			RAW_COLOUR,
			"'{{cls}}' is a raw palette colour: use a colour role token (AGENTS.md design system)."
		),
	},
};
