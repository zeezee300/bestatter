// 0.92.10: Start der Oberfläche mit möglichst wenigen Abfragen.
//
// Bisher lud die App beim Öffnen 22 Abfragen gleichzeitig (plus die sofortige Hintergrund-Synchronisation, die
// Aufgaben, Termine und den Arbeitstag ein zweites Mal holte). Jede Abfrage startet Nextcloud vollständig; auf
// Servern mit wenigen PHP-Prozessen warten sie aufeinander. Jetzt:
// - alle Kataloge (Artikel, Niederlassungen, Vorlagen, Terminarten, Zuschläge, Marker …) in EINER Abfrage
//   /api/startup; fehlt darin ein Teil, wird nur dieser über seine bisherige Einzelroute nachgeladen,
// - Aufgaben und Termine ohne Fallbezug nur offen bzw. aus den letzten RECORD_HISTORY_DAYS Tagen; ältere
//   abgeschlossene Einträge lädt die Liste auf Knopfdruck nach (Aufgaben, Termine).

export const RECORD_HISTORY_DAYS = 90

/** Stichtag JJJJ-MM-TT, ab dem abgeschlossene Aufgaben/Termine mitgeladen werden. */
export function recordSinceDate(now = new Date(), days = RECORD_HISTORY_DAYS) {
	const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12)
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Teile von /api/startup mit ihrer Einzelroute (Ersatz) und dem bisherigen Verhalten bei Fehlern. */
export function startupParts(apiBase, urls) {
	return [
		['team', urls.team],
		['customizing', urls.customizing],
		['articles', `${apiBase}/articles`],
		['branches', `${apiBase}/branches`],
		['documentTemplates', `${apiBase}/document-templates`],
		['documentTemplateOptions', `${apiBase}/document-template-options`],
		['deregistrationTemplates', `${apiBase}/deregistration-templates`],
		['invoiceSettings', `${apiBase}/invoice-settings`],
		['schedulePresets', `${apiBase}/schedule-presets`],
		['scheduling', `${apiBase}/scheduling`],
		['assistantConfiguration', `${apiBase}/assistant/configuration`],
		['burialRules', `${apiBase}/customizing/burial-rules`],
		['surcharges', `${apiBase}/customizing/surcharges`],
		['helpAvailability', `${apiBase}/assistant/help/availability`, { optional: true, fallback: { available: false } }],
		['labels', `${apiBase}/labels`, { optional: true, fallback: null }],
		['documentKinds', `${apiBase}/document-kinds`, { optional: true, fallback: null }],
		['operatingMode', `${apiBase}/operating-mode`, { optional: true, fallback: null }], // 0.92.17: Betriebsmodus
	]
}

/** Lädt die Startkataloge; Ergebnis: Objekt mit allen Schlüsseln aus startupParts(). */
export async function loadStartupData({ api, apiBase, urls }) {
	const bundle = await api(`${apiBase}/startup`, { feedback: false }).catch(() => ({})) || {}
	// 0.92.16: zusätzliche Teile ohne Einzelroute (z. B. appUpdate, nur für Administratoren) unverändert übernehmen
	const parts = startupParts(apiBase, urls)
	const extras = Object.fromEntries(Object.entries(bundle).filter(([key]) => !parts.some(([part]) => part === key)))
	const entries = await Promise.all(parts.map(async ([key, url, options = {}]) => {
		if (Object.prototype.hasOwnProperty.call(bundle, key)) return [key, bundle[key]]
		const request = api(url, options.optional ? { feedback: false } : {})
		return [key, options.optional ? await request.catch(() => options.fallback) : await request]
	}))
	return { ...extras, ...Object.fromEntries(entries) }
}

/** Wurden seit dem letzten Laden Einträge aus Nextcloud übernommen, geändert oder entfernt? */
export function groupwareSyncChanged(results = []) {
	return results.some((result) => result.status !== 'fulfilled' || ['imported', 'updated', 'remoteDeleted', 'removedLocalMirrors'].some((key) => Number(result.value?.[key] || 0) > 0))
}
