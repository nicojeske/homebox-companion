import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import TaskStrip from './TaskStrip.svelte';

describe('TaskStrip', () => {
	it('says scans go to the task and draws the brass task frame', () => {
		render(TaskStrip, { task: { label: 'Adding', handles: ['location'], onCode: vi.fn() } });

		expect(screen.getByTestId('task-strip').textContent).toContain('Adding: scans go to this task');
		expect([...screen.getByTestId('task-frame').classList]).toContain('shadow-task-frame');
		expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
	});

	it('offers Done when the task has one, and Done leaves the task', async () => {
		const done = vi.fn();
		render(TaskStrip, {
			task: { label: 'Moving', handles: ['asset', 'location'], onCode: vi.fn(), done },
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));

		expect(done).toHaveBeenCalledOnce();
	});
});
