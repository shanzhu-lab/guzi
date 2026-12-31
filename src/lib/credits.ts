/** Whose work Guzi shows and ships, and under which licenses, for `/about`. */
import dictUrl from '../../data/handedict.json?url';
import strokesUrl from '../../data/strokes.json?url';

type Load = () => Promise<string>;

/** Whose work a dataset is, where it comes from, and under which license, as an SPDX expression where it has one. */
export interface Credit {
	title: string;
	/** With the preposition the sentence needs. */
	author: string;
	source: string;
	license: string;
	/** What was changed, in short. */
	change: string;
	/** The repository that builds it, if it has one of its own. */
	repository?: string;
	/** The full notice, with every change, where no other dataset's covers it. */
	notice?: Load;
	/** Guzi's version of it, where the page offers it as a file. */
	file?: { url: string; name: string };
}

/** Where the public projects of Shanzhu are. */
export const organization = 'https://github.com/shanzhu-lab';

/** Where the source code of Guzi is. */
export const sourceCode = `${organization}/guzi`;

/** Who is responsible for Guzi, as German law asks a site to say. */
export const impressum = 'https://shanzhu.de/impressum.html';

const notices = import.meta.glob<string>('../../data/credits/notices/*.md', { query: '?raw', import: 'default' });
const texts = import.meta.glob<string>('../../data/credits/licenses/*.txt', { query: '?raw', import: 'default' });

function built(name: string): { repository: string; notice: Load } {
	const notice = notices[`../../data/credits/notices/${name}.md`];
	if (!notice) throw new Error(`${name} has no notice`);
	return { repository: `${organization}/${name}`, notice };
}

/** The datasets, Guder's first. */
export const data: Credit[] = [
	{
		title: '2000+ Schriftzeichen-Etymographien',
		author: 'von Andreas Guder 顾安达',
		source: 'https://blogs.fu-berlin.de/andreasguder-hanzi/2000-schriftzeichen-etymographien/',
		license: 'CC-BY-SA-4.0',
		change: 'in einen Eintrag je Zeichen zerlegt, Versehen berichtigt, Bestandteile und Striche ergänzt',
		...built('chars-guder')
	},
	{
		title: 'HanDeDict',
		author: 'von Gábor L Ugray und den Beitragenden',
		source: 'https://github.com/gugray/HanDeDict',
		license: 'CC-BY-SA-4.0, im Original CC-BY-SA-3.0',
		change:
			'Änderungsgeschichte entfernt, nur einzelne Zeichen und Wörter mit bekannter Häufigkeit behalten, nach Häufigkeit geordnet',
		...built('dict-handedict'),
		file: { url: dictUrl, name: 'handedict.json' }
	},
	{
		title: 'wordfreq',
		author:
			'von Robyn Speer, unter anderem nach SUBTLEX-CH von Qing Cai und Marc Brysbaert, frei verfügbaren Daten, nach OpenSubtitles, Wikipedia und dem Google Books Ngram Viewer',
		source: 'https://github.com/rspeer/wordfreq',
		license: 'CC-BY-SA-4.0',
		change:
			'nur die Häufigkeiten der Wörter aus HanDeDict, als Zipf-Wert neben jedem Wort, mit dem Vermerk von HanDeDict'
	},
	{
		title: 'Make Me a Hanzi',
		author: 'von Shaunak Kishore, nach den Schriften AR PL KaitiM GB und AR PL UKai von Arphic Technology',
		source: 'https://github.com/skishore/makemeahanzi',
		license: 'Arphic-1999',
		change: 'Koordinaten gerundet, Mittellinien entfernt, nur die Zeichen aus Guders Texten behalten',
		...built('chars-makemeahanzi'),
		file: { url: strokesUrl, name: 'strokes.json' }
	},
	{
		title: 'Ancient Chinese Characters',
		author: 'von den Beitragenden auf Wikimedia Commons',
		source: 'https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project',
		license: 'gemeinfrei oder CC0-1.0, drei Zeichnungen unter eigener Lizenz',
		change: 'als Dateien verkleinert und auf Schwarz und ein Grau gebracht, bis auf diese drei',
		notice: () => import('../../notices/historical.md?raw').then((module) => module.default)
	},
	{
		title: 'HSK 3.0',
		author: 'vom Center for Language Education and Cooperation 中外语言交流合作中心',
		source: 'https://hsk.cn-bj.ufileos.com/3.0/',
		license: 'MIT OR Apache-2.0',
		change: 'nur die Stufe, auf der ein Zeichen gelesen wird',
		...built('chars-hsk')
	}
];

/** The licenses of the datasets, by their SPDX identifiers. */
export const licenses = Object.entries(texts).map(([path, load]) => ({
	name: path.replace(/^.*\/|\.txt$/g, ''),
	load
}));
