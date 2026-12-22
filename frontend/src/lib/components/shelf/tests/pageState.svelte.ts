/** `$app/state` for tests that move through history entries: `page.state` is reactive, as in the app. */
class Page {
	state = $state<App.PageState>({});
	url = new URL('http://x/shelf/review');
}

export const page = new Page();
