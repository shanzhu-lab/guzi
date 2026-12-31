<script lang="ts">
	import { version } from '$app/environment';
	import { resolve } from '$app/paths';
	import { data as credits, impressum, licenses, organization, sourceCode, type Credit } from '$lib/credits';

	let { data } = $props();
	const { meta, characters, links } = $derived(data.guzi);

	const fetched = $derived(new Date(meta.fetched).toLocaleDateString('de-DE', { dateStyle: 'long' }));
	const last = $derived(characters[characters.length - 1].rank);
	const gaps = $derived.by(() => {
		const have = new Set(characters.map((c) => c.rank));
		return Array.from({ length: last }, (_, i) => i + 1).filter((r) => !have.has(r));
	});
	// SvelteKit's default version name is the build's Date.now()
	const built = new Date(Number(version)).toLocaleDateString('de-DE', { dateStyle: 'long' });
	const refCount = $derived([...links.values()].reduce((n, l) => n + l.refs.length, 0));

	const nameOf = (address: string) => new URL(address).pathname.slice(1);
</script>

{#snippet text(title: string, load: () => Promise<string>)}
	<details>
		<summary>{title}</summary>
		{#await load()}
			<p>Wird geladen</p>
		{:then loaded}
			<pre>{loaded}</pre>
		{:catch}
			<p>Der Text konnte nicht geladen werden.</p>
		{/await}
	</details>
{/snippet}

{#snippet credit({ title, author, source, license, change, repository, notice, file }: Credit)}
	<p>
		<a href={source} rel="external">{title}</a>
		{author}, {license}: {change}.
		{#if repository}Aufbereitet in <a href={repository} rel="external">{nameOf(repository)}</a>.{/if}
		{#if file}<a href={file.url} download={file.name}>Diese Fassung herunterladen</a>.{/if}
	</p>
	{#if notice}{@render text('Vermerk', notice)}{/if}
{/snippet}

<svelte:head>
	<title>Über Guzi – Quelle und Methode</title>
</svelte:head>

<article>
	<h1>Über <span lang="zh-Hans">顾字</span> Guzi</h1>

	<p class="lead">
		Guzi ist ein Hanzi-Explorer: eine Oberfläche zum Suchen und Erkunden. Jede Erläuterung zu jedem Zeichen ist das Werk
		von Prof. Dr. Andreas Guder.
	</p>

	<section>
		<h2>Die Quelle</h2>
		<p>
			<a
				href="https://www.geschkult.fu-berlin.de/e/oas/sinologie/institut/mitarbeiter/1_professoren/guder.html"
				rel="external">Prof. Dr. Andreas Guder</a
			>
			(<span lang="zh-Hans">顾安达</span>) veröffentlicht auf seinem Blog <i>Schriftzeichen und andere Kleinigkeiten</i>
			an der Freien Universität Berlin die
			<a href={meta.source} rel="external"><i>2000+ Schriftzeichen-Etymographien</i></a>: kurze, pointierte Erklärungen
			zu Herkunft, Aufbau und Bedeutung der häufigsten chinesischen Schriftzeichen. Guzi (<span lang="zh-Hans"
				>顾字</span
			>) spielt auf seinen Namen an.
		</p>
		<p>
			Wer die Etymographien zitieren, kommentieren oder im Zusammenhang lesen möchte, sollte das <a
				href={meta.source}
				rel="external">im Original</a
			>
			tun. Guzi gibt den Stand vom {fetched} wieder, spätere Korrekturen und Ergänzungen des Autors fehlen hier, bis die Daten
			neu eingelesen werden.
		</p>
		<p>
			Die Reihenfolge der Zeichen folgt der Häufigkeitsliste von Jun Da (2005), die auf einem Korpus von 193 Millionen
			Schriftzeichen beruht. Die HSK-Stufen folgen der offiziellen Zeichenliste von
			<a href="https://en.wikipedia.org/wiki/Zhongwen_Shuiping_Kaoshi#HSK_3.0_(2025)" rel="external">HSK 3.0 (2025)</a>.
		</p>
	</section>

	<section>
		<h2>Wie Guzi die Quelle verarbeitet</h2>
		<p>
			Die Texte werden ungekürzt aus der Blogseite übernommen. Berichtigt sind nur offensichtliche Versehen: Tippfehler,
			fehlende oder überzählige Leerzeichen und Reste des Blogs wie Hashtags. Ein kleines Skript zerlegt die Seite in {meta.count}
			Einträge und liest aus jedem heraus, was sich verlässlich erkennen lässt:
		</p>
		<ul>
			<li>Häufigkeitsrang (Nr.), Kurzzeichen und, wo angegeben, das Langzeichen,</li>
			<li>die Lesungen des Zeichens in Pinyin mit der jeweils ersten genannten Bedeutung,</li>
			<li>
				die {refCount} Querverweise der Form „Nr. X“, aus denen der <a href={resolve('/graph')}>Schriftzeichengraph</a> entsteht.
				Zusätzlich verlinkt Guzi jedes Zeichen im Fließtext, das selbst einen Eintrag hat.
			</li>
		</ul>
		<p>Automatisch Erkanntes kann falsch sein. Insbesondere gilt:</p>
		<ul>
			<li>
				Die farbigen Marken <i>Signifikum</i> und <i>Phonetikum</i> am Kopf eines Eintrags sind von einer KI aus dem Fließtext
				gelesen. Sie können Bestandteile übersehen oder falsch zuordnen. Maßgeblich ist immer die Erläuterung selbst.
			</li>
			<li>Welche Striche zu welchem Bestandteil gehören, kann ungenau sein oder fehlen.</li>
			<li>Kurzbedeutungen in Liste und Suche sind aus dem Text herausgelöst und mitunter unvollständig.</li>
			<li>
				Verweise auf Zeichen jenseits dieser Liste (Guder zitiert Ränge bis über 8000)
				{#if gaps.length}und auf Nummern, die in der Quelle fehlen,{/if}
				bleiben ohne Link.
				{#if gaps.length}Zwischen Nr. 1 und Nr. {last} fehlen in der Quelle: {gaps.join(', ')}.{/if}
			</li>
			<li>
				Guder zitiert auch seltene historische Komponenten, für die viele Geräte keine Schrift mitbringen. Sie
				erscheinen dann als leeres Kästchen.
			</li>
		</ul>
	</section>

	<section>
		<h2>Guzi als App installieren</h2>
		<p>
			Guzi lässt sich wie eine App installieren, ganz ohne App Store. In Safari auf iPhone oder iPad genügt
			<i>Teilen</i> <span aria-hidden="true">→</span> <i>Zum Home-Bildschirm</i>. Chrome und Edge bieten dasselbe unter
			<i>Installieren</i> an. Danach startet Guzi ohne Browserleiste, und weil die Zeichendaten mitsamt der Oberfläche auf
			dem Gerät liegen, funktioniert alles auch ohne Netz: Suche, Graph und jeder einzelne Eintrag. Nur das Wörterbuch ist
			dafür zu groß. Guzi lädt es erst, wenn es zum ersten Mal geöffnet wird, und behält es dann bis zur nächsten Version.
		</p>
	</section>

	<section>
		<h2>Guzi aktualisieren</h2>
		<p>
			Guzi wird laufend weiterentwickelt. Neue Versionen werden geladen, wenn die App ein- oder zweimal geschlossen und
			neu gestartet wird. Im Browser müssen dazu alle Tabs mit Guzi geschlossen und die Seite danach neu geöffnet
			werden. Die gerade geöffnete Version stammt vom {built}.
		</p>
	</section>

	<section>
		<h2>Daten und Urheberschaft</h2>
		<p>
			Alle Etymographien und Erläuterungen stammen von
			<a
				href="https://www.geschkult.fu-berlin.de/e/oas/sinologie/institut/mitarbeiter/1_professoren/guder.html"
				rel="external">Prof. Dr. Andreas Guder</a
			>. Für jeden Datensatz gilt die Lizenz, die bei ihm steht.
		</p>
		{#each credits as dataset (dataset.title)}<div class="credit">{@render credit(dataset)}</div>{/each}
	</section>

	<section>
		<h2>Lizenzen</h2>
		{#each licenses as { name, load } (name)}{@render text(name, load)}{/each}
	</section>

	<section>
		<h2>Software</h2>
		<p>
			Der Quelltext von Guzi steht unter MIT oder Apache-2.0 auf
			<a href={sourceCode} rel="external">github.com/{nameOf(sourceCode)}</a>, die anderen öffentlichen Projekte von
			Shanzhu auf <a href={organization} rel="external">github.com/{nameOf(organization)}</a>. In der App stecken
			außerdem Svelte, SvelteKit, clsx, D3 und die Icons von Lucide.
		</p>
		{@render text('Lizenztexte', () => import('virtual:software').then((module) => module.default))}
	</section>

	<section>
		<h2>Über das Projekt</h2>
		<p>
			Guzi ist ein privates, nicht-kommerzielles Projekt von
			<a href="https://adrianhill.de" rel="external">Adrian Hill</a>
			und wurde größtenteils mit KI-Programmiertools geschrieben. Entstanden ist es als privates Lernwerkzeug. Guzi erhebt
			keinerlei Nutzerdaten oder Statistiken. Für die Inhalte dieser Website wird keinerlei Haftung übernommen.
		</p>
		<p><a href={impressum} rel="external">Impressum</a></p>
	</section>
</article>

<style>
	/* bare text, not cards: it keeps a rem from the screen's edge where the gutter is narrower */
	article {
		max-width: 44rem;
		margin: 0 auto;
		padding-inline: calc(1rem - var(--gutter));
		font-family: var(--font-prose);
		font-size: 1.08rem;
		line-height: 1.7;
	}
	h1 {
		font-size: clamp(1.7rem, 1.2rem + 2vw, 2.4rem);
		margin-bottom: 1rem;
	}
	.lead {
		font-size: 1.2rem;
		color: var(--muted);
	}
	.lead strong {
		color: var(--ink);
	}
	section {
		margin-top: 2.25rem;
	}
	h2 {
		font-family: var(--font-ui);
		font-size: 0.8rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
		margin-bottom: 0.5rem;
	}
	p {
		margin: 0 0 0.9rem;
	}
	ul {
		margin: 0 0 0.9rem;
		padding-left: 1.2rem;
	}
	li {
		margin-bottom: 0.4rem;
	}
	details {
		margin: 0 0 0.5rem;
		padding: 0 0.8rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		font-family: var(--font-ui);
		font-size: var(--text-sm);
	}
	.credit {
		margin-bottom: 1.2rem;
	}
	.credit > p {
		margin-bottom: 0.4rem;
	}
	summary {
		padding: 0.3rem 0;
		cursor: pointer;
	}
	pre {
		margin: 0.3rem 0 0.7rem;
		font-size: var(--text-xs);
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
