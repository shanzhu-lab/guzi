/**
 * The search in the header looks up characters on view L and words on view D, both through the
 * URL (`?q=`). A page that has another use for it registers one here while it is open: view G
 * adds what is typed to its picture. The field then leaves the URL alone, and Enter hands the
 * query to the page.
 */
export interface SearchAction {
	/** The field's name for a screen reader. */
	label: string;
	placeholder: string;
	/** What Enter does with the query. Returns what is to stay in the field: what could not be used. */
	submit: (query: string) => string;
	/** Called on every keystroke, so that the page can take back what it said about the last query. */
	input?: () => void;
}

export const searchbar = $state<{ action: SearchAction | null }>({ action: null });
