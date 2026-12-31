import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** A package or a work that ships in the app, with its version where it has one, and the text of its license. */
interface Software {
	title: string;
	text: string;
}

const MODULE = 'virtual:software';
const RESOLVED = `\0${MODULE}`;
const RULE = '─'.repeat(24);
const PACKAGE = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//;
const root = join(import.meta.dirname, '..');

function creditOf(name: string): Software {
	const folder = join(root, 'node_modules', name);
	const { version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
	const file = readdirSync(folder).find((entry) => /^licen[sc]e/i.test(entry));
	if (!license || !file) throw new Error(`${name} ships without a license text`);
	return { title: `${name} ${version}, ${license}`, text: readFileSync(join(folder, file), 'utf8').trim() };
}

/** The licenses as one text, each under the titles of all that share it to the letter. */
function textOf(software: Software[]): string {
	const titles = Map.groupBy(software, ({ text }) => text);
	return [...titles]
		.map(([text, of]) => `${of.map(({ title }) => title).join('\n')}\n\n${text}`)
		.join(`\n\n${RULE}\n\n`);
}

/**
 * Offers the licenses of the software that ships in the app as one text, the module `virtual:software`:
 * those of the packages by name, and those of `works` that come from no package, by the file.
 * The build fails where the packages named are not the ones bundled for the browser.
 */
export function software(packages: string[], works: { name: string; license: string; file: string }[]): Plugin {
	return {
		name: 'guzi-software',
		resolveId: (id) => (id === MODULE ? RESOLVED : undefined),
		load(id) {
			if (id !== RESOLVED) return;
			const licenses = [
				...packages.map(creditOf),
				...works.map(({ name, license, file }) => ({
					title: `${name}, ${license}`,
					text: readFileSync(join(root, file), 'utf8').trim()
				}))
			];
			return `export default ${JSON.stringify(textOf(licenses))}`;
		},
		generateBundle(_, bundle) {
			if (this.environment.name !== 'client') return;
			const ids = Object.values(bundle).flatMap((chunk) => (chunk.type === 'chunk' ? chunk.moduleIds : []));
			const bundled = new Set(ids.flatMap((id) => PACKAGE.exec(id)?.[1] ?? []));
			const missing = [...bundled].filter((name) => !packages.includes(name));
			const idle = packages.filter((name) => !bundled.has(name));
			if (missing.length) this.error(`bundled without a credit: ${missing.join(', ')}`);
			if (idle.length) this.error(`credited but not bundled: ${idle.join(', ')}`);
		}
	};
}
