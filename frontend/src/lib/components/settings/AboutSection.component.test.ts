import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConfigResponse } from '$lib/api/settings';
import { settingsService } from '$lib/workflows/settings.svelte';
import AboutSection from './AboutSection.svelte';

const config = (searchSemantic: ConfigResponse['search_semantic']): ConfigResponse => ({
	is_demo_mode: false,
	demo_mode_explicit: false,
	homebox_url: 'http://homebox.test',
	llm_model: 'gpt-5-mini',
	update_check_enabled: true,
	image_quality: 'medium',
	log_level: 'INFO',
	capture_max_images: 30,
	capture_max_file_size_mb: 10,
	skip_login: false,
	llm_configured: true,
	search_semantic: searchSemantic,
});

afterEach(() => {
	settingsService.config = null;
});

describe('Settings > About: semantic search', () => {
	it('says Maybe you meant is off and why', () => {
		settingsService.config = config({
			available: false,
			reason: 'Turned off by HBC_SEARCH_SEMANTIC=false.',
		});
		render(AboutSection);

		expect(screen.getByTestId('semantic-search')).toHaveTextContent('Maybe you meant is off');
		expect(screen.getByText('Turned off by HBC_SEARCH_SEMANTIC=false.')).toBeInTheDocument();
	});

	it('says it is on, with no reason, while the model works', () => {
		settingsService.config = config({ available: true, reason: null });
		render(AboutSection);

		expect(screen.getByTestId('semantic-search')).toHaveTextContent('Maybe you meant is on');
	});
});
