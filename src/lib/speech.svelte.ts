/**
 * Reading a word aloud with the voices of the system, through the browser's speech synthesis:
 * no audio of our own. Whether there is a Mandarin voice is up to the device, so the button
 * that asks for one only shows once one is found.
 */

export const speech = $state<{ voice: SpeechSynthesisVoice | null }>({ voice: null });

// Mainland Mandarin first, then Taiwan's, and of each one the device runs itself before one it
// sends the text off for. Cantonese (zh-HK, yue) is not a reading of the pinyin, so it never counts.
// The novelty voices of macOS (Eddy, Grandma, ...) speak every language and carry theirs in
// brackets after the name, as in "Eddy (Chinese (China mainland))": they come after the rest.
function mandarin(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
	const region = (v: SpeechSynthesisVoice) => {
		const lang = v.lang.replace('_', '-').toLowerCase();
		if (/^(zh|cmn)-(cn|hans|sg)/.test(lang) || lang === 'zh' || lang === 'cmn') return 0;
		if (/^(zh|cmn)-(tw|hant)/.test(lang)) return 1;
		return null;
	};
	const rank = (v: SpeechSynthesisVoice) => region(v)! * 4 + (v.localService ? 0 : 2) + (v.name.includes('(') ? 1 : 0);
	const fit = voices.filter((v) => region(v) !== null);
	return fit.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

let listening = false;

/** Looks for a voice, and again whenever the system's list changes: some browsers fill it late. */
export function listenForVoices() {
	if (listening || typeof speechSynthesis === 'undefined') return;
	listening = true;
	const pick = () => (speech.voice = mandarin(speechSynthesis.getVoices()));
	pick();
	speechSynthesis.addEventListener('voiceschanged', pick);
}

/** Reads the hanzi out, cutting off whatever is still being read. */
export function speak(text: string) {
	const voice = speech.voice;
	if (!voice) return;
	// WebKit on iOS can drop an utterance queued right after a cancel, so only cancel what plays.
	if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
	const u = new SpeechSynthesisUtterance(text);
	u.voice = voice;
	u.lang = voice.lang;
	// iOS lists voices it has not downloaded and fails on them: then the language alone picks one.
	u.onerror = (e) => {
		if (e.error === 'interrupted' || e.error === 'canceled') return;
		const again = new SpeechSynthesisUtterance(text);
		again.lang = voice.lang;
		speechSynthesis.speak(again);
	};
	speechSynthesis.speak(u);
}
