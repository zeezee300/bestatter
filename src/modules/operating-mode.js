// 0.92.17: Betriebsmodus „Testbetrieb“ / „Produktivbetrieb“.
// Im Testbetrieb (Testinstanz mit Musterdaten) gehen keine Daten an externe Stellen: E-Mails der App leitet der Server an die
// eigene Adresse der angemeldeten Person um, Dokumente tragen die Kennzeichnung „Testumgebung – Musterdokument“, DATEV-Exporte
// beginnen mit „TEST_“. Drucken bleibt möglich. Hier:
// - Hinweisleiste oben auf jeder Seite (alle Benutzer),
// - Hinweise in den Versanddialogen (mailTestNotice) und bei Portal/Telefon (channelTestNotice),
// - Abschnitt „Betriebsmodus“ in Administration → Systemprüfung mit dem Produktivstart (nur Bestatter-Administration).
// Der Rückweg in den Testbetrieb ist nur auf dem Server möglich (occ bestatter:operating-mode test).

export const PRODUCTION_CONFIRMATION = 'PRODUKTIVBETRIEB-STARTEN'

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

/** Hinweis für Versanddialoge: wohin die Nachricht im Testbetrieb geht. Leer im Produktivbetrieb. */
export function mailTestNotice(availability, esc = escape) {
	if (!availability?.testMode) return ''
	return availability.testRedirect
		? `<p class="bp-warning bp-test-mode-mail"><b>Testbetrieb:</b> Die Nachricht geht nicht an die eingegebene Adresse, sondern an Ihre eigene Adresse <b>${esc(availability.testRedirect)}</b>. Der Betreff beginnt mit „[TEST]“, oben im Text steht der eigentliche Empfänger.</p>`
		: `<p class="bp-warning bp-test-mode-mail"><b>Testbetrieb:</b> ${esc(availability.testReason || 'E-Mails gehen nur an Ihre eigene Adresse. Bitte in Ihren persönlichen Nextcloud-Einstellungen eine E-Mail-Adresse eintragen.')}</p>`
}

/** Erfolgsmeldung nach dem Versand im Testbetrieb. */
export function mailTestResult(result) {
	return result?.testRedirect ? ` Testbetrieb: an Ihre eigene Adresse ${result.testRedirect} umgeleitet.` : ''
}

/** Portal und Telefon erledigt die Person außerhalb der App – im Testbetrieb daran erinnern. */
export function channelTestNotice(operatingMode, channel) {
	if (!operatingMode?.test || !['PORTAL', 'TELEFON'].includes(String(channel || '').toUpperCase())) return ''
	return 'Testbetrieb: Bitte nicht wirklich im Portal oder per Telefon melden – die Daten sind Musterdaten.'
}

/** Kurztext der Hinweisleiste. */
export function testModeText(status) {
	if (!status?.test) return ''
	const mail = status.userEmail ? `E-Mails gehen nur an Ihre eigene Adresse (${status.userEmail})` : 'E-Mails gehen nur an Ihre eigene Adresse – bitte in Ihren persönlichen Einstellungen eine E-Mail-Adresse eintragen'
	return `${mail}; es gehen keine Daten an Standesamt, Kassen, Banken oder andere externe Stellen.${status.markDocuments ? ' Dokumente tragen die Kennzeichnung „Testumgebung – Musterdokument“.' : ''} Bitte nur Musterdaten verwenden.`
}

export function createOperatingModeModule(ctx) {
	const { state, root, api, esc } = ctx
	const isAdmin = () => Boolean(state.team?.isBestatterAdmin)

	async function loadOperatingMode() {
		state.operatingMode = await api(`${ctx.apiBase}/operating-mode`, { feedback: false }).catch(() => state.operatingMode || null)
		return state.operatingMode
	}

	/** Hinweisleiste oben auf jeder Seite. */
	function testModeBanner() {
		const status = state.operatingMode
		if (!status?.test) return ''
		const action = isAdmin() && !status.locked ? ' <button type="button" class="bp-link-button" data-open-operating-mode>Produktivstart …</button>' : ''
		return `<aside class="bp-test-mode-banner" role="note"><b>Testbetrieb${status.locked ? ' (Testinstanz)' : ''}:</b> ${esc(testModeText(status))}${action}</aside>`
	}

	function checkRows(checks = []) {
		return checks.map((check) => `<li class="bp-test-mode-check bp-test-mode-check-${esc(String(check.status).toLowerCase())}"><b>${esc(check.label)}:</b> ${esc(check.message)}${(check.details || []).length ? `<small>${(check.details || []).map(esc).join(' · ')}</small>` : ''}</li>`).join('')
	}

	/** Abschnitt in Administration → Systemprüfung. */
	function operatingModeSection() {
		if (!isAdmin()) return ''
		const status = state.operatingMode
		if (!status) return '<section class="bp-panel" id="operating-mode"><h3>Betriebsmodus</h3><p class="bp-muted">Der Betriebsmodus konnte nicht geladen werden.</p></section>'
		const head = status.test
			? `<p><span class="bp-status bp-status-offen">Testbetrieb</span> ${esc(testModeText(status))}</p>`
			: `<p><span class="bp-status ready">Produktivbetrieb</span> E-Mails gehen an die eingegebenen Empfänger.${status.changedAt ? ` Seit ${esc(new Date(status.changedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }))}.` : ''}</p>`
		const rules = status.test ? `<ul class="bp-test-mode-rules"><li>E-Mails aus der App (Abmeldungen, Dokumente, Rechnungen, Auftragsausfertigung) gehen an die eigene Adresse der angemeldeten Person; Betreff mit „[TEST]“.</li><li>Drucken und Briefvorschau bleiben möglich.</li><li>DATEV-Exporte beginnen mit „TEST_“.</li><li>KI-Dienste: ${status.aiAllowed ? 'vom Serverbetreiber freigegeben' : 'ausgeschaltet (Freigabe nur durch den Serverbetreiber)'}.</li></ul>` : ''
		const mark = status.test ? `<label class="bp-inline-check"><input type="checkbox" id="operating-mode-mark" ${status.markSetting ? 'checked' : ''}> Erzeugte Dokumente mit „Testumgebung – Musterdokument“ kennzeichnen (Fußzeile)</label>` : ''
		const action = status.test && !status.locked
			? '<div class="bp-row-actions"><button type="button" class="bp-primary" id="operating-mode-preview">Produktivstart vorbereiten …</button></div><p class="bp-muted">Der Produktivstart entfernt alle Testdaten (Fälle, Rechnungen, Abmeldungen, Termine, Protokoll; vorher entsteht eine Sicherung), behält Einstellungen und Stammdaten und schaltet den Versand an echte Empfänger frei. Zurück in den Testbetrieb geht es nur auf dem Server.</p>'
			: status.locked ? '<p class="bp-muted">Diese Testinstanz ist auf den Testbetrieb festgelegt. Für den Produktivbetrieb wenden Sie sich an Ihren Dienstleister.</p>' : ''
		return `<section class="bp-panel" id="operating-mode"><div class="bp-panel-head"><div><h3>Betriebsmodus</h3><p class="bp-muted">Testbetrieb für das Ausprobieren mit Musterdaten, Produktivbetrieb für die Arbeit mit echten Daten.</p></div></div>${head}${rules}${mark}${action}</section>`
	}

	async function openOperatingMode() {
		state.view = 'administration'; state.administrationTab = 'system'
		await loadOperatingMode()
		if (ctx.loadSystemCheck) await ctx.loadSystemCheck().catch(() => {})
		ctx.render()
		requestAnimationFrame(() => root.querySelector('#operating-mode')?.scrollIntoView({ block: 'start' }))
	}

	async function showProductionStart() {
		const preview = await api(`${ctx.apiBase}/operating-mode/production-start`, { feedback: false, loadingLabel: 'Prüfe Voraussetzungen …' })
		const data = preview.data || {}
		const records = Object.entries(data.records || {}).map(([type, count]) => `${count} ${type}`).join(', ')
		root.insertAdjacentHTML('beforeend', `<div class="bp-modal"><form class="bp-wide-modal" id="production-start-form"><div class="bp-panel-head"><div><p class="bp-eyebrow">Betriebsmodus</p><h2>Produktivstart</h2></div><button type="button" class="bp-secondary" data-close-modal>Schließen</button></div>
			${preview.possible ? '' : `<p class="bp-warning">${(preview.blocking || []).map(esc).join(' ')}</p>`}
			<h3>Voraussetzungen</h3><ul class="bp-test-mode-checks">${checkRows(preview.checks)}</ul>
			<h3>Was entfernt wird</h3><p>${Number(data.cases || 0)} Fall/Fälle, ${Number(data.invoices || 0)} Rechnung(en)${records ? `, Einträge: ${esc(records)}` : ''}, ${Number(data.caseFolders || 0)} Fallordner, ${Number(data.calendarObjects || 0)} Kalendereinträge – insgesamt ${Number(data.rows || 0)} Datensätze, dazu das Protokoll des Testbetriebs. Rechnungs- und Fallnummern beginnen neu. Vorher entsteht eine Sicherung im Datenverzeichnis der Nextcloud.</p>
			<h3>Was bleibt</h3><p>${(data.preserved || []).map(esc).join(', ')}. ${esc(preview.contactsHint || '')}</p>
			<label>Zur Bestätigung „${esc(preview.confirmation || PRODUCTION_CONFIRMATION)}“ eingeben<input name="confirmation" autocomplete="off" required></label>
			<p class="bp-save-state" aria-live="polite"></p><div class="bp-modal-actions"><button type="button" class="bp-secondary" data-close-modal>Abbrechen</button><button class="bp-primary" ${preview.possible ? '' : 'disabled'}>Testdaten entfernen und Produktivbetrieb starten</button></div></form></div>`)
		const modal = [...root.querySelectorAll('.bp-modal')].pop()
		modal.querySelectorAll('[data-close-modal]').forEach((button) => button.addEventListener('click', () => modal.remove()))
		const form = modal.querySelector('form')
		form.addEventListener('submit', async (event) => {
			event.preventDefault()
			const status = form.querySelector('.bp-save-state')
			if (form.elements.confirmation.value.trim() !== (preview.confirmation || PRODUCTION_CONFIRMATION)) { status.textContent = `Bitte genau „${preview.confirmation || PRODUCTION_CONFIRMATION}“ eingeben.`; status.dataset.state = 'error'; return }
			form.querySelector('.bp-primary').disabled = true
			try {
				const result = await api(`${ctx.apiBase}/operating-mode/production-start`, { method: 'POST', feedback: false, loadingLabel: 'Produktivstart läuft …', body: new URLSearchParams({ confirmation: form.elements.confirmation.value.trim() }) })
				modal.remove()
				await loadOperatingMode()
				ctx.notifySuccess('Der Produktivbetrieb ist gestartet. Die Testdaten wurden entfernt; E-Mails gehen jetzt an die eingegebenen Empfänger. Die Seite wird neu geladen.')
				if ((result.warnings || []).length) ctx.notifyWarning(`Hinweise: ${result.warnings.join(' · ')}`)
				setTimeout(() => globalThis.location?.reload(), 1500)
			} catch (error) { form.querySelector('.bp-primary').disabled = false; status.textContent = error.message; status.dataset.state = 'error' }
		})
	}

	function bindOperatingMode() {
		root.querySelectorAll('[data-open-operating-mode]').forEach((button) => button.addEventListener('click', () => { openOperatingMode().catch((error) => ctx.notifyError(error.message)) }))
		document.getElementById('operating-mode-preview')?.addEventListener('click', () => { showProductionStart().catch((error) => ctx.notifyError(error.message)) })
		document.getElementById('operating-mode-mark')?.addEventListener('change', async (event) => {
			try {
				state.operatingMode = await api(`${ctx.apiBase}/operating-mode/settings`, { method: 'PUT', feedback: false, body: new URLSearchParams({ markDocuments: event.target.checked ? '1' : '0' }) })
				ctx.notifySuccess(state.operatingMode.markSetting ? 'Erzeugte Dokumente werden im Testbetrieb gekennzeichnet.' : 'Erzeugte Dokumente werden nicht mehr gekennzeichnet.')
				ctx.render()
			} catch (error) { event.target.checked = !event.target.checked; ctx.notifyError(error.message) }
		})
	}

	return { loadOperatingMode, testModeBanner, operatingModeSection, openOperatingMode, bindOperatingMode }
}
