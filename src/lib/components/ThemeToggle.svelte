<script lang="ts">
	// Follows the system until the user picks a side; the choice is applied before first
	// paint by the inline script in app.html.
	type Theme = 'light' | 'dark';

	const stored = document.documentElement.dataset.theme as Theme | undefined;
	const system = matchMedia('(prefers-color-scheme: dark)');
	let theme = $state<Theme>(stored ?? (system.matches ? 'dark' : 'light'));

	/**
	 * The two `<meta name="theme-color">` in app.html are keyed to the *system* scheme, which a
	 * stored choice overrules. Give both the page's own background — read back from the
	 * stylesheet, so the colours stay defined in one place — and whichever one the browser goes
	 * by is right either way. This is what tints the status bar of the installed app on iOS.
	 */
	function paintChrome() {
		const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
		for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = bg;
	}

	// The pre-paint script in app.html can set the theme but not yet read the stylesheet.
	if (stored) $effect(paintChrome);

	function toggle() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = theme;
		paintChrome();
		try {
			// namespaced: the origin is shared with the rest of shanzhu.de
			localStorage.setItem('guzi:theme', theme);
		} catch {
			// private mode: the choice just doesn't persist
		}
	}
</script>

<button
	type="button"
	onclick={toggle}
	aria-label={theme === 'dark' ? 'Helles Design' : 'Dunkles Design'}
	title={theme === 'dark' ? 'Helles Design' : 'Dunkles Design'}
>
	<span lang="zh-Hans" aria-hidden="true">{theme === 'dark' ? '日' : '月'}</span>
</button>

<style>
	button {
		font-size: 1.05rem;
		line-height: 1;
		width: 2.1rem;
		height: 2.1rem;
		color: var(--muted);
		background: none;
		border: 1px solid var(--line);
		border-radius: 999px;
		cursor: pointer;
	}
	button:hover {
		color: var(--ink);
	}
</style>
