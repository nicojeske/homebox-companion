import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ItemPhoto from './ItemPhoto.svelte';

describe('ItemPhoto', () => {
	it('shows the stand-in tile, no img, when there is no photo', () => {
		const { container } = render(ItemPhoto, { src: null, alt: 'Drill' });
		expect(screen.queryByRole('img')).not.toBeInTheDocument();
		expect(container.querySelector('img')).toBeNull();
		expect(container.querySelector('span[aria-hidden="true"]')).toBeInTheDocument();
	});

	it('shows an unfiltered object-cover img for a real photo', () => {
		render(ItemPhoto, { src: 'blob:photo', alt: 'Drill' });
		const img = screen.getByRole('img', { name: 'Drill' });
		expect(img).toHaveAttribute('src', 'blob:photo');
		expect(img).toHaveClass('object-cover');
		expect(img.className).not.toMatch(/filter|grayscale|sepia|opacity|brightness/);
		expect(img.getAttribute('style') ?? '').not.toMatch(/filter/);
	});
});
