import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import Button from './Button.svelte';

const children = createRawSnippet(() => ({
	render: () => '<span><svg data-testid="icon"></svg>Print tag</span>',
}));

describe('Button', () => {
	it('loading: hides its own icon, so the spinner stands in its place', async () => {
		const { rerender } = render(Button, { props: { children } });
		const button = screen.getByRole('button', { name: 'Print tag' });
		// jsdom has no Tailwind: the rule that hides every icon in the button is its class.
		expect(button).not.toHaveClass('[&_svg]:hidden');
		await rerender({ children, loading: true });
		expect(button).toHaveClass('[&_svg]:hidden');
		expect(button.querySelector('.animate-spin')?.tagName).toBe('SPAN');
	});
});
