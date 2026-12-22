/**
 * Vision AI API endpoints
 */

import { requestFormData } from './client';
import { getIsDemoMode, fieldPreferences } from './settings';
import { apiLogger as log } from '../utils/logger';
import type { DetectionResponse, CorrectionResponse, MergeItem } from '../types';

export interface DetectOptions {
	singleItem?: boolean;
	extraInstructions?: string;
	extractExtendedFields?: boolean;
	additionalImages?: File[];
	/** The Quick-add form's call: one item, no duplicate matching, no compressed copies. */
	quickAdd?: boolean;
	/** false: the server makes no compressed copies (the caller uploads its own photos). */
	compressedCopies?: boolean;
	/** Request timeout in milliseconds (default: the client's). */
	timeout?: number;
	signal?: AbortSignal;
}

export interface CorrectOptions {
	signal?: AbortSignal;
	/** The photos are one item (Quick-add's form): the AI never splits it. */
	singleItem?: boolean;
	/** Request timeout in milliseconds (default: the client's). */
	timeout?: number;
}

/**
 * Build headers for vision API requests.
 * In demo mode, includes field preferences for AI customization.
 */
export async function buildVisionHeaders(): Promise<Record<string, string>> {
	const headers: Record<string, string> = {};

	// Add field preferences header in demo mode
	if (getIsDemoMode()) {
		try {
			const prefs = await fieldPreferences.get();
			headers['X-Field-Preferences'] = JSON.stringify(prefs);
			log.debug('Added field preferences header for demo mode');
		} catch (error) {
			// Silently ignore - preferences are optional
			log.debug('Failed to load field preferences for header:', error);
		}
	}

	return headers;
}

export const vision = {
	/**
	 * Detect items from a single image
	 */
	detect: async (image: File, options: DetectOptions = {}): Promise<DetectionResponse> => {
		log.debug(`Preparing detection request: file=${image.name}, size=${image.size} bytes`);
		log.debug(
			`Options: singleItem=${options.singleItem ?? false}, extractExtendedFields=${options.extractExtendedFields ?? true}, additionalImages=${options.additionalImages?.length ?? 0}`
		);

		const formData = new FormData();
		formData.append('image', image);

		if (options.singleItem !== undefined) {
			formData.append('single_item', String(options.singleItem));
		}
		if (options.extraInstructions) {
			formData.append('extra_instructions', options.extraInstructions);
			log.debug(
				`Extra instructions: ${options.extraInstructions.substring(0, 100)}${options.extraInstructions.length > 100 ? '...' : ''}`
			);
		}
		if (options.quickAdd) {
			formData.append('quick_add', 'true');
		}
		if (options.compressedCopies === false) {
			formData.append('compress_images', 'false');
		}
		if (options.extractExtendedFields !== undefined) {
			formData.append('extract_extended_fields', String(options.extractExtendedFields));
		}
		if (options.additionalImages) {
			for (const img of options.additionalImages) {
				formData.append('additional_images', img);
			}
		}

		const headers = await buildVisionHeaders();
		log.info('Sending vision/detect request to backend');
		return requestFormData<DetectionResponse>('/tools/vision/detect', formData, {
			errorMessage: 'Detection failed',
			signal: options.signal,
			timeout: options.timeout,
			headers,
		});
	},

	/**
	 * Correct an item based on user feedback. `image` is every photo of the item (the first is
	 * the primary one; the rest go as `additional_images`).
	 */
	correct: async (
		image: File | File[],
		currentItem: MergeItem,
		correctionInstructions: string,
		options: CorrectOptions = {}
	): Promise<CorrectionResponse> => {
		log.debug(`Preparing correction request: item="${currentItem.name}"`);
		log.debug(
			`Correction instructions: ${correctionInstructions.substring(0, 100)}${correctionInstructions.length > 100 ? '...' : ''}`
		);

		const formData = new FormData();
		const [first, ...rest] = Array.isArray(image) ? image : [image];
		formData.append('image', first);
		for (const extra of rest) formData.append('additional_images', extra);
		formData.append('current_item', JSON.stringify(currentItem));
		formData.append('correction_instructions', correctionInstructions);
		if (options.singleItem) formData.append('single_item', 'true');

		const headers = await buildVisionHeaders();
		log.info(`Sending vision/correct request for "${currentItem.name}" to backend`);
		return requestFormData<CorrectionResponse>('/tools/vision/correct', formData, {
			errorMessage: 'Correction failed',
			signal: options.signal,
			timeout: options.timeout,
			headers,
		});
	},
};
