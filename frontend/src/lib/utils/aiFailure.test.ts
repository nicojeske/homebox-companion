import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '$lib/api/client';
import { aiFailureReason } from './aiFailure';

const server = (status: number, code?: string) =>
	new ApiError(
		status,
		'An unexpected error occurred',
		code ? { detail: 'x', code } : 'Bad gateway'
	);
const network = (isTimeout: boolean) => new NetworkError('x', new Error('y'), { isTimeout });

describe('aiFailureReason', () => {
	it.each([
		['the phone is offline', network(false), 'No connection'],
		['the request timed out', network(true), 'The AI took too long'],
		['the provider timed out', server(504, 'LLM_TIMEOUT'), 'The AI took too long'],
		['a proxy gave up waiting', server(504), 'The AI took too long'],
		['no key or model is set', server(500, 'LLM_NOT_CONFIGURED'), 'The AI is not set up'],
		['the model takes no photos', server(400, 'CAPABILITY_UNSUPPORTED'), 'The AI is not set up'],
		[
			'the answer was no JSON',
			server(502, 'JSON_REPAIR_FAILED'),
			"The AI's answer couldn't be read",
		],
	])('says why when %s', (_when, error, reason) => {
		expect(aiFailureReason(error)).toBe(reason);
	});

	it.each([
		['any other provider error', server(502, 'LLM_UNAVAILABLE')],
		['an error with no code', server(500)],
		['an unknown error', new Error('500')],
		['something that is no error', 'nope'],
	])('has no reason for %s', (_when, error) => {
		expect(aiFailureReason(error)).toBeNull();
	});
});
