import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

// jsdom cannot draw the font; the preview only needs a bitmap.
vi.mock('$lib/printer/tagRow', async () => {
	const { Bitmap } = await import('$lib/printer/bitmap');
	return {
		renderTagRow: async () => new Bitmap(384, 75),
		renderTestRow: async () => new Bitmap(384, 75),
	};
});

import TagRowPreview from './TagRowPreview.svelte';

describe('TagRowPreview', () => {
	it('names the sample tag for the Test print row', () => {
		render(TagRowPreview);

		expect(
			screen.getByLabelText('Preview of the printed row: two labels with the sample tag')
		).toBeInTheDocument();
	});

	it('names the real tag numbers when given', () => {
		render(TagRowPreview, { left: 1281, right: 1282 });

		expect(
			screen.getByLabelText('Preview of the printed row: tags 001-281 and 001-282')
		).toBeInTheDocument();
	});
});
