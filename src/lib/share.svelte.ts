/**
 * Passes the page's address on: through the system's share sheet where there is one, by way of
 * the clipboard where there is not. Views Z and G keep all they show in the address, so the link
 * is the whole of it. The installed app has no address bar to copy it from.
 */
export class Share {
	/** What became of the last link, for as long as the button says so. */
	outcome = $state<'copied' | 'failed' | null>(null);
	#fading: ReturnType<typeof setTimeout> | undefined;

	/** Called straight out of a tap: iOS opens the share sheet on no other terms. */
	async link() {
		const url = location.href;
		if (typeof navigator.share === 'function') {
			try {
				// the address alone: a title would turn up as text in front of the link in some apps
				await navigator.share({ url });
				return;
			} catch (e) {
				// dismissing the share sheet is an answer, not a fault; anything else still copies
				if (e instanceof DOMException && e.name === 'AbortError') return;
			}
		}
		try {
			await navigator.clipboard.writeText(url);
			this.#say('copied');
		} catch {
			this.#say('failed');
		}
	}

	#say(outcome: 'copied' | 'failed') {
		this.outcome = outcome;
		clearTimeout(this.#fading);
		this.#fading = setTimeout(() => (this.outcome = null), 2000);
	}
}
