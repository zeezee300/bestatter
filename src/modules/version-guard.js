/**
 * 0.92.21: Veraltete Seite nach einem App-Update erkennen.
 *
 * Der Server nennt in jeder Antwort seine Version (Kopfzeile X-Bestatter-Version). Weicht sie von der Version ab,
 * mit der diese Seite geladen wurde, erscheint ein Hinweis mit „Jetzt neu laden“. Speichern, Anlegen und Löschen
 * werden bis zum Neuladen nicht mehr gesendet, damit eine alte Oberfläche keine unvollständigen Daten schreibt.
 */
export const VERSION_HEADER = 'X-Bestatter-Version'
export const OUTDATED_MESSAGE = 'Die Bestatter-App wurde aktualisiert. Bitte die Seite neu laden – diese Änderung wurde noch nicht gespeichert.'

/** true, wenn Server- und Seitenversion bekannt sind und sich unterscheiden. */
export function isOutdated(serverVersion, pageVersion) {
	const server = String(serverVersion || '').trim()
	const page = String(pageVersion || '').trim()
	return server !== '' && page !== '' && server !== page
}

/** Hinweisleiste einmalig oben in der App einblenden. */
export function showOutdatedBanner(root, serverVersion, pageVersion, { esc = (value) => String(value ?? ''), reload = () => globalThis.location?.reload() } = {}) {
	if (!root || typeof root.querySelector !== 'function' || root.querySelector('.bp-version-banner')) return
	root.insertAdjacentHTML(
		'afterbegin',
		`<div class="bp-version-banner" role="alert"><p><b>Neue Version installiert.</b> Die Bestatter-App wurde auf Version ${esc(serverVersion)} aktualisiert; diese Seite nutzt noch Version ${esc(pageVersion)}. Bitte neu laden – bis dahin werden keine Änderungen gespeichert.</p><button type="button" class="bp-primary" data-version-reload>Jetzt neu laden</button></div>`,
	)
	root.querySelector('[data-version-reload]')?.addEventListener('click', () => reload())
}

/** Prüft eine Serverantwort; gibt true zurück, wenn die Seite veraltet ist. */
export function checkResponseVersion(response, pageVersion, root, options = {}) {
	const serverVersion = response?.headers?.get?.(VERSION_HEADER) || ''
	if (!isOutdated(serverVersion, pageVersion)) return false
	showOutdatedBanner(root, serverVersion, pageVersion, options)
	return true
}
