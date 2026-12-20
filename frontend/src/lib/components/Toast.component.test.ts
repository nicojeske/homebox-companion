import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { showToast, uiStore } from '$lib/stores/ui.svelte';
import Toast from './Toast.svelte';

afterEach(() => uiStore.clearAllToasts());

describe('Toast', () => {
	it('never breaks a tag number across lines', () => {
		render(Toast);
		showToast('Printing 001-281 and 001-282 failed', 'error');
		flushSync();

		expect(screen.getByText('001-281')).toHaveClass('whitespace-nowrap');
		expect(screen.getByText('001-282')).toHaveClass('whitespace-nowrap');
	});
});
