import { handbookMoreLink, helpExplainButton } from './handbook.js'
import { PRICE_BASIS_HELP, defaultPriceBasis, priceBasisLabel, priceBasisOptions } from './price-basis.js'
import { PRICE_INPUT_ATTRS, formatPriceInput, priceCents } from './number-format.js'
import { localDay } from './local-date.js'
// 0.92.21: Klartext statt Schlüssel (Abrechnungsklassifikation, Rechnungsstatus)
const BILLABILITY_LABELS = { ABRECHENBAR: 'abrechenbar', KULANZ: 'Kulanz', NICHT_ABRECHENBAR: 'nicht abrechenbar', UNKLAR: 'unklar' }
const INVOICE_STATUS_LABELS = { ENTWURF: 'Entwurf', PRUEFUNG: 'In Prüfung', FREIGEGEBEN: 'Freigegeben', VERSENDET: 'Versendet', TEILBEZAHLT: 'Teilbezahlt', BEZAHLT: 'Bezahlt', STORNIERT: 'Storniert', ERSTATTET: 'Erstattet', VERWORFEN: 'Verworfen' }

/** 0.92.1: Bausteine der Rechnungsnummer (Reihenfolge der Einfügeknöpfe). */
export const INVOICE_NUMBER_TOKENS = ['{PREFIX}', '{YYYY}', '{YY}', '{SEQ}', '{CASE}', '{BRANCH}', '{KENNUNG}']
export const INVOICE_NUMBER_EXAMPLES = [
	['{PREFIX}-{YYYY}-{SEQ}', 'Ohne Niederlassung (Standard)'],
	['{PREFIX}-{KENNUNG}-{YYYY}-{SEQ}', 'Kennung der Niederlassung vorn'],
	['{PREFIX}-{YYYY}-{KENNUNG}-{SEQ}', 'Kennung der Niederlassung nach dem Jahr'],
	['{PREFIX}-{BRANCH}-{YYYY}-{SEQ}', 'Niederlassungsschlüssel vorn'],
]

/** Vorschau einer Rechnungsnummer im Browser – dieselbe Ersetzung wie auf dem Server (ConfigurationService::renderInvoiceNumber). */
export function invoiceNumberPreview(pattern, { prefix = 'RE', sequenceLength = 6, branchKey = 'STAMMHAUS', branchCode = 'HB', caseNumber = '2026-0006', year = new Date().getFullYear() } = {}) {
	const length = Math.max(3, Math.min(12, Number(sequenceLength) || 6))
	const values = { '{PREFIX}': String(prefix || 'RE').trim().toUpperCase(), '{YYYY}': String(year), '{YY}': String(year).slice(-2), '{SEQ}': '1'.padStart(length, '0'), '{CASE}': caseNumber, '{BRANCH}': String(branchKey).toUpperCase(), '{KENNUNG}': String(branchCode).toUpperCase() }
	return String(pattern || '').trim().toUpperCase().replace(/\{[^}]*\}/g, (token) => values[token] ?? token)
}

/** Fehlertext zum Muster oder '' – entspricht der Prüfung beim Speichern. */
export function invoiceNumberPatternError(pattern) {
	const value = String(pattern || '').trim().toUpperCase()
	if (!value.includes('{SEQ}')) return 'Der Baustein {SEQ} (laufende Nummer) fehlt.'
	const unknown = (value.match(/\{[^}]*\}/g) || []).filter((token) => !INVOICE_NUMBER_TOKENS.includes(token))
	return unknown.length ? `Unbekannter Baustein: ${[...new Set(unknown)].join(', ')}.` : ''
}

export function createAdministrationModule(ctx) {
	const { root, state, costTypeLabels, unitLabels } = ctx
	const api = (...args) => ctx.api(...args)
	const articleUrl = (...args) => ctx.articleUrl(...args)
	const articleGroupUrl = () => `${ctx.apiBase}/article-groups`
	const commercialUrl = (...args) => ctx.commercialUrl(...args)
	const contactsByCategory = (...args) => ctx.contactsByCategory(...args)
	const esc = (...args) => ctx.esc(...args)
	const field = (...args) => ctx.field(...args)
	const formatMoney = (...args) => ctx.formatMoney(...args)
	const formatQuantity = (...args) => ctx.formatQuantity(...args)
	const funeralScope = (...args) => ctx.funeralScope(...args)
	const hydrateServiceDraft = (...args) => ctx.hydrateServiceDraft(...args)
	const listOptions = (...args) => ctx.listOptions(...args)
	const quantityStep = (...args) => ctx.quantityStep(...args)
	const render = (...args) => ctx.render(...args)
	const title = (...args) => ctx.title(...args)
	const confirmAction = (...args) => ctx.confirmAction(...args)
	const notifySuccess = (...args) => ctx.notifySuccess(...args)
	const notifyError = (...args) => ctx.notifyError(...args)
	const download = (...args) => ctx.download(...args)
	const promptAction = (...args) => ctx.promptAction(...args)
	const systemCheckUrl = () => `${ctx.apiBase}/system-check`
	const templateUpdateApplyUrl = (file) => `${ctx.apiBase}/template-updates/${encodeURIComponent(file)}/apply`
	const installationSettingsUrl = () => `${ctx.apiBase}/installation-settings`
	const reportSummaryUrl = () => `${ctx.apiBase}/reports/summary`
	const retentionUrl = () => `${ctx.apiBase}/operations/retention`
	const cockpitUrl = () => `${ctx.apiBase}/operations/cockpit`
	const backupsUrl = () => `${ctx.apiBase}/operations/backups`
	const onboardingUrl = () => `${ctx.apiBase}/operations/onboarding`

	async function loadOnboarding() {
		state.onboarding = await api(onboardingUrl(), { feedback: false, loadingLabel: 'Ersteinrichtung wird geprüft …' })
		return state.onboarding
	}

	function onboardingView() {
		const data = state.onboarding || { settings: {}, groups: { member: {}, admins: [] }, users: [], branches: [], checks: [] }
		const settings = data.settings || {}
		const memberUids = new Set(data.groups?.member?.uids || [])
		const adminUids = new Set((data.groups?.admins || []).flatMap((group) => group.uids || []))
		const users = (data.users || []).map((user) => `<tr><td><b>${esc(user.displayName)}</b><small>${esc(user.uid)}${user.email ? ` · ${esc(user.email)}` : ''}</small></td><td><input type="checkbox" data-onboarding-member value="${esc(user.uid)}" ${memberUids.has(user.uid) ? 'checked' : ''} aria-label="${esc(user.displayName)} als Fachbenutzer"></td><td><input type="checkbox" data-onboarding-admin value="${esc(user.uid)}" ${adminUids.has(user.uid) || (!adminUids.size && user.uid === data.currentUid) ? 'checked' : ''} aria-label="${esc(user.displayName)} als Administrator"></td></tr>`).join('')
		const checks = (data.checks || []).map((check) => `<li class="severity-${String(check.status || 'WARN').toLowerCase()}"><b>${esc(check.label)}</b><span>${esc(check.message)}</span></li>`).join('')
		const branch = (data.branches || []).find((item) => item.active) || {}
		// 0.76.0: Marker werden mitgeliefert, aber inaktiv – hier wählt der Kunde, welche er nutzen möchte.
		const labelChoices = (data.labels || []).map((label) => `<label class="bp-inline-check bp-onboarding-label" title="${esc(label.description || '')}"><input type="checkbox" data-onboarding-label value="${esc(label.key)}" ${label.active ? 'checked disabled' : ''}>${ctx.iconSvg ? `<span class="bp-label-dot bp-label-c-${esc(String(label.color || 'SLATE').toLowerCase())}" aria-hidden="true">${ctx.iconSvg(label.icon)}</span>` : ''} ${esc(label.name)}${label.kind === 'LIST' ? ' <small>(Liste)</small>' : ''}${label.active ? ' <small>(bereits aktiv)</small>' : ''}</label>`).join('')
		const states = [['WIEN','Wien'],['NIEDEROESTERREICH','Niederösterreich'],['OBEROESTERREICH','Oberösterreich'],['STEIERMARK','Steiermark'],['TIROL','Tirol'],['KAERNTEN','Kärnten'],['SALZBURG','Salzburg'],['VORARLBERG','Vorarlberg'],['BURGENLAND','Burgenland']]
		// 0.92.15: Bundesländer für deutsche Niederlassungen (optional, Länderfassungen der Behördenvorlagen)
		const deStates = [['BW','Baden-Württemberg'],['BY','Bayern'],['BE','Berlin'],['BB','Brandenburg'],['HB','Bremen'],['HH','Hamburg'],['HE','Hessen'],['MV','Mecklenburg-Vorpommern'],['NI','Niedersachsen'],['NW','Nordrhein-Westfalen'],['RP','Rheinland-Pfalz'],['SL','Saarland'],['SN','Sachsen'],['ST','Sachsen-Anhalt'],['SH','Schleswig-Holstein'],['TH','Thüringen']]
		return `<section class="bp-panel bp-onboarding"><div class="bp-panel-head"><div><h3>Geführte Ersteinrichtung</h3><p class="bp-muted">Rollen, Ablage und erste Niederlassung werden gemeinsam geprüft. Vorhandene Nextcloud-Benutzer bleiben die führenden Identitäten.</p></div><span class="bp-status ${data.ready ? 'ready' : 'status-error'}">${data.ready ? 'Betriebsbereit' : 'Einrichtung erforderlich'}</span></div><ul class="bp-billing-exceptions">${checks}</ul><form id="onboarding-form" class="bp-form-grid"><section class="bp-field-section bp-span-2"><h3>1. Gruppen und Benutzer</h3><div class="bp-form-grid"><label><span>Fachbenutzer-Gruppe</span><input name="memberGroup" value="${esc(settings.memberGroup || 'Bestatter')}" required></label><label><span>Administrationsgruppen (kommagetrennt)</span><input name="adminGroups" value="${esc((settings.adminGroups || []).join(', '))}" required></label><label class="bp-inline-check bp-span-2"><input type="checkbox" name="createMissingGroups" checked> Fehlende Gruppen nach Bestätigung anlegen</label><label class="bp-inline-check bp-span-2"><input type="checkbox" name="singlePerson"> Einpersonenbetrieb: Administrator zugleich als Fachbenutzer zuordnen</label></div><div class="bp-table-scroll"><table><thead><tr><th>Vorhandener Nextcloud-Benutzer</th><th>Fachbenutzer</th><th>Administrator</th></tr></thead><tbody>${users || '<tr><td colspan="3" class="bp-empty">Keine vorhandenen Nextcloud-Benutzer gefunden. Benutzer werden nicht automatisch angelegt.</td></tr>'}</tbody></table></div></section><section class="bp-field-section bp-span-2"><h3>2. Ablagestruktur</h3><div class="bp-form-grid"><label><span>Arbeitsordner</span><input name="storageRoot" value="${esc(settings.storageRoot || 'Bestatter')}" required></label><label><span>Fallordner</span><input name="casesFolder" value="${esc(settings.casesFolder || 'Fälle')}" required></label><label><span>Vorlagenordner</span><input name="templatesFolder" value="${esc(settings.templatesFolder || 'Vorlagen')}" required></label><label><span>Artikelbilder</span><input name="articleImagesFolder" value="${esc(settings.articleImagesFolder || 'Artikelbilder')}" required></label><label class="bp-span-2"><span>Fall-Unterordner (eine Zeile je Ordner)</span><textarea name="caseSubfolders" rows="6">${esc((settings.caseSubfolders || []).join('\n'))}</textarea></label></div></section><section class="bp-field-section bp-span-2"><h3>3. Erste Niederlassung und Länderprofil</h3><div class="bp-form-grid"><input type="hidden" name="branchId" value="${Number(branch.id || 0)}"><label><span>Technischer Schlüssel</span><input name="branchKey" value="${esc(branch.key || 'HAUPT')}" required></label><label><span>Name</span><input name="branchName" value="${esc(branch.name || 'Hauptniederlassung')}" required></label><label><span>Land</span><select name="countryCode"><option value="DE" ${(branch.countryCode || 'DE') === 'DE' ? 'selected' : ''}>Deutschland</option><option value="AT" ${branch.countryCode === 'AT' ? 'selected' : ''}>Österreich</option></select></label><label><span>Bundesland</span><select name="federalState"><option value="">Kein Bundesland (nur Deutschland)</option><optgroup label="Deutschland (optional)">${deStates.map(([key,label]) => `<option value="${key}" ${branch.federalState === key ? 'selected' : ''}>${label}</option>`).join('')}</optgroup><optgroup label="Österreich (Pflicht)">${states.map(([key,label]) => `<option value="${key}" ${branch.federalState === key ? 'selected' : ''}>${label}</option>`).join('')}</optgroup></select><small>In Deutschland optional: wählt die Landesfassungen der Behördenvorlagen.</small></label><label><span>Straße / Hausnummer</span><input name="branchStreet" value="${esc(branch.street || '')}"></label><label><span>PLZ</span><input name="branchPostalCode" value="${esc(branch.postalCode || '')}"></label><label><span>Ort</span><input name="branchCity" value="${esc(branch.city || '')}"></label><label class="bp-inline-check bp-span-2"><input type="checkbox" name="provisionTemplates" checked> Fehlende Standardvorlagen bereitstellen; kundeneigene Dateien niemals überschreiben</label></div></section>${labelChoices ? `<section class="bp-field-section bp-span-2"><h3>4. Marker auswählen (optional)</h3><p class="bp-muted">Marker kennzeichnen Fälle auf einen Blick. Ausgewählte Marker werden aktiviert; alle übrigen bleiben inaktiv und lassen sich später unter Stammdaten → Marker aktivieren oder anpassen.</p><div class="bp-check-list bp-onboarding-labels">${labelChoices}</div><button type="button" class="bp-link-button" data-onboarding-labels-all>Alle auswählen</button></section>` : ''}<div class="bp-head-actions bp-span-2"><button type="submit" class="bp-primary">Einrichtung speichern und prüfen</button></div></form></section>`
	}

	function bindOnboarding() {
		root.querySelector('[data-onboarding-labels-all]')?.addEventListener('click', () => root.querySelectorAll('[data-onboarding-label]:not(:disabled)').forEach((input) => { input.checked = true }))
		document.getElementById('onboarding-form')?.addEventListener('submit', async (event) => {
			event.preventDefault(); const form = event.currentTarget; const values = new FormData(form)
			const settingKeys = ['memberGroup','storageRoot','casesFolder','templatesFolder','articleImagesFolder']
			const settings = Object.fromEntries(settingKeys.map((key) => [key, String(values.get(key) || '').trim()]))
			settings.adminGroups = String(values.get('adminGroups') || '').split(',').map((value) => value.trim()).filter(Boolean)
			settings.assistantFolder = state.onboarding?.settings?.assistantFolder || '.Assistenz'; settings.defaultUploadFolder = state.onboarding?.settings?.defaultUploadFolder || '01 Stammdaten'; settings.orderFolder = state.onboarding?.settings?.orderFolder || '02 Auftrag'; settings.authoritiesFolder = state.onboarding?.settings?.authoritiesFolder || '03 Behörden'; settings.billingFolder = state.onboarding?.settings?.billingFolder || '06 Abrechnung'; settings.caseSubfolders = String(values.get('caseSubfolders') || '').split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
			const memberUids = [...root.querySelectorAll('[data-onboarding-member]:checked')].map((input) => input.value); const adminUids = [...root.querySelectorAll('[data-onboarding-admin]:checked')].map((input) => input.value)
			const existingBranch = (state.onboarding?.branches || []).find((item) => Number(item.id) === Number(values.get('branchId') || 0)) || {}
			const branch = { ...existingBranch, id: Number(values.get('branchId') || 0), key: String(values.get('branchKey') || ''), name: String(values.get('branchName') || ''), countryCode: String(values.get('countryCode') || 'DE'), federalState: String(values.get('federalState') || ''), street: String(values.get('branchStreet') || ''), postalCode: String(values.get('branchPostalCode') || ''), city: String(values.get('branchCity') || '') }
			try { state.onboarding = await api(onboardingUrl(), { method: 'POST', feedback: false, loadingLabel: 'Ersteinrichtung wird gespeichert …', body: new URLSearchParams({ configuration: JSON.stringify({ settings, memberUids, adminUids, branch, createMissingGroups: values.has('createMissingGroups'), singlePerson: values.has('singlePerson'), provisionTemplates: values.has('provisionTemplates'), labelKeys: [...root.querySelectorAll('[data-onboarding-label]:checked:not(:disabled)')].map((input) => input.value) }) }) }); notifySuccess('Die Ersteinrichtung ist abgeschlossen und die Betriebsbereitschaft wurde bestätigt.'); globalThis.location.reload() } catch (error) { notifyError(error.message) }
		})
	}

	async function loadBackups() {
		state.backupOperations = await api(backupsUrl(), { feedback: false, loadingLabel: 'Sicherungen werden geprüft …' })
		return state.backupOperations
	}

	function backupRestoreView() {
		const data = state.backupOperations || { items: [], targetEmpty: false, scope: '' }
		const settings = data.settings || { directory: 'bestatter-backups', snapshotRetentionDays: 30, packageRetentionDays: 90, keepPackages: 3 }
		const scheduleView = backupScheduleView(data.schedule || {}, settings)
		const rows = (data.items || []).map((item) => `<tr><td><b>${esc(item.name)}</b><small>${item.kind === 'PACKAGE' ? 'Vollständiges Fachpaket' : 'Schneller App-Snapshot'} · App-Version ${esc(item.appVersion || 'unbekannt')}</small><small>${item.location === 'LEGACY' ? 'Bisheriger Speicherort' : 'Aktiver Sicherungsordner'}${item.expired ? ' · Aufbewahrungsfrist erreicht' : ''}${item.protected ? ' · geschützt (eines der neuesten Pakete)' : ''}</small></td><td>${esc(item.createdAt ? new Date(item.createdAt).toLocaleString('de-DE') : new Date(item.modifiedAt).toLocaleString('de-DE'))}<small>${Number(item.ageDays || 0)} Tage alt</small></td><td>${Number(item.size || 0).toLocaleString('de-DE')} Byte${item.kind === 'PACKAGE' ? `<small>${Number(item.fileCount || 0).toLocaleString('de-DE')} Dateien · ${Number(item.totalBytes || 0).toLocaleString('de-DE')} Byte Nutzdaten</small>` : ''}</td><td><span class="bp-status ${item.valid && item.packageStatus !== 'WARN' ? 'ready' : 'status-error'}">${item.valid ? (item.packageStatus === 'WARN' ? 'Unvollständig' : 'Prüfsumme gültig') : 'Ungültig'}</span>${item.error ? `<small class="bp-error-text">${esc(item.error)}</small>` : ''}</td><td><div class="bp-row-actions"><button type="button" class="bp-secondary verify-backup" data-backup-file="${esc(item.name)}">Prüfen</button>${item.valid ? `<button type="button" class="bp-secondary download-backup" data-backup-file="${esc(item.name)}">Speichern unter …</button>` : ''}${item.valid && item.kind === 'PACKAGE' ? `<button type="button" class="bp-secondary restore-case-from-backup" data-backup-file="${esc(item.name)}" title="Einen gelöschten Fall aus diesem Sicherungspaket zurückholen">Fall zurückholen</button>` : ''}<button type="button" class="bp-danger delete-backup" data-backup-file="${esc(item.name)}">Löschen</button></div></td></tr>`).join('')
		const restoreState = data.targetEmpty
			? '<span class="bp-status ready">Leeres Ziel erkannt</span>'
			: '<span class="bp-status">Produktivdaten vorhanden – Web-Restore gesperrt</span>'
		return `<section class="bp-panel bp-backup-restore"><div class="bp-panel-head"><div><h3>Backup und Restore</h3><p class="bp-muted">Schnelle Datenbanksnapshots und vollständige Fachpakete kontrolliert erstellen.</p></div><div class="bp-head-actions"><button type="button" class="bp-secondary" id="create-backup">Schnellen App-Snapshot erstellen</button><button type="button" class="bp-primary" id="create-backup-package">Vollständiges Sicherungspaket erstellen</button></div></div><aside class="bp-compliance-note"><b>Vollständiges Fachpaket:</b> App-Datenbank, App-Konfiguration, Fallakten, Dokumentvorlagen und Artikelbilder samt Manifest und Einzelprüfsummen.<span>Für eine vollständige Serverwiederherstellung bleiben zusätzlich Nextcloud-Datenbank, <code>config/</code>, App-Code und Compose-/Secret-Konfiguration zu sichern.</span><span><b>Vertraulich:</b> Sicherungen enthalten personenbezogene Daten und können Integrationsgeheimnisse enthalten.</span></aside>${scheduleView}<section class="bp-field-section"><div class="bp-panel-head"><div><h3>Serverablage und Aufbewahrung</h3><p class="bp-muted">Der Unterordner liegt immer innerhalb des geschützten Nextcloud-Datenverzeichnisses. Bereits vorhandene Sicherungen im bisherigen Stammverzeichnis bleiben sichtbar.</p></div><button type="button" class="bp-secondary" id="cleanup-backups">Fristabgelaufene Sicherungen löschen</button></div><form id="backup-settings" class="bp-form-grid"><label><span>Sicherungsunterordner</span><input name="directory" value="${esc(settings.directory)}" required><small>Aktuell: ${esc(data.directory || '–')}</small></label><label><span>JSON-Snapshots aufbewahren</span><input type="number" min="0" max="3650" name="snapshotRetentionDays" value="${Number(settings.snapshotRetentionDays)}"><small>Tage; 0 bedeutet unbegrenzt.</small></label><label><span>ZIP-Fachpakete aufbewahren</span><input type="number" min="0" max="3650" name="packageRetentionDays" value="${Number(settings.packageRetentionDays)}"><small>Tage; die neuesten gültigen Pakete bleiben immer geschützt.</small></label><label><span>Mindestens aufbewahren</span><input type="number" min="1" max="100" name="keepPackages" value="${Number(settings.keepPackages || 3)}"><small>neueste gültige Sicherungspakete, die auch nach Fristablauf nie gelöscht werden.</small></label><div class="bp-row-actions"><button type="submit" class="bp-primary">Einstellungen speichern</button></div></form></section><div class="bp-table-scroll"><table><thead><tr><th>Sicherung</th><th>Erstellt</th><th>Größe</th><th>Integrität</th><th>Aktionen</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="bp-empty">Noch keine Sicherung im Nextcloud-Datenverzeichnis vorhanden.</td></tr>'}</tbody></table></div>${caseRestoreView()}<section class="bp-field-section"><div class="bp-panel-head"><div><h3>Wiederherstellung</h3><p class="bp-muted">Ein gelöschter Fall lässt sich mit „Fall zurückholen“ an einem vollständigen Sicherungspaket zurückholen. Ein vollständiger Restore ist absichtlich kein Ein-Klick-Vorgang und nur in einer leeren, isolierten Zielinstallation zulässig.</p></div>${restoreState}</div><ul><li><b>JSON-Schnellsnapshot:</b> stellt ausschließlich App-Datenbank und App-Konfiguration wieder her.</li><li><b>ZIP-Fachpaket:</b> stellt zusätzlich Fallakten, Vorlagen und Artikelbilder wieder her und ist für die fachliche Wiederherstellung zu bevorzugen.</li></ul><ol><li>Sicherung prüfen und eine externe, verschlüsselte Kopie ablegen.</li><li>Leere Zielinstallation mit passender App-Version bereitstellen.</li><li><code>php occ bestatter:restore /absoluter/pfad/sicherung.zip</code> zur Vorschau ausführen.</li><li>Mit <code>--execute --confirmation=BESTATTER-RESTORE-LEERES-ZIEL</code> wiederherstellen und anschließend die Abnahmeprüfung starten.</li></ol></section><section class="bp-field-section"><h3>Deinstallation und endgültige Bereinigung</h3><p>Das Deaktivieren oder Entfernen des App-Codes löscht keine Fachdaten. Der ausschließlich administrative Befehl <code>php occ bestatter:purge</code> zeigt zunächst alle Ziele an. Eine Ausführung verlangt ein zuvor geprüftes vollständiges Sicherungspaket, eine bestandene Legal-Hold-Prüfung und den angezeigten Bestätigungscode.</p><p class="bp-warning">Benutzer, Gruppen, Sicherungspakete und externe Paperless-Originale bleiben erhalten.</p></section></section>`
	}

	/** 0.92.6 – Einzelfall-Restore: gelöschte Fälle eines Sicherungspakets anzeigen, prüfen und zurückholen. */
	function caseRestoreView() {
		const current = state.caseRestore
		if (!current?.file) return ''
		const when = (value) => value ? new Date(value).toLocaleString('de-DE') : ''
		const list = current.list || { cases: [], restorableCount: 0, existingCount: 0, package: {} }
		const restorable = (list.cases || []).filter((item) => item.restorable)
		const rows = restorable.map((item) => `<tr class="${Number(current.preview?.caseId || 0) === Number(item.id) ? 'active' : ''}"><td><b>${esc(item.caseNumber)}</b><small>${esc(item.kindLabel || '')}</small></td><td>${esc(item.name || '(ohne Namen)')}</td><td>${item.deletedAt ? `${esc(when(item.deletedAt))}${item.deletedBy ? `<small>von ${esc(item.deletedBy)}</small>` : ''}` : '<small>nicht im Protokoll</small>'}</td><td>${Number(item.files || 0)} Dokument(e)<small>${Number(item.records || 0)} Aufgaben/Termine/Angaben · ${Number(item.invoices || 0)} Rechnung(en)</small></td><td><button type="button" class="bp-secondary preview-case-restore" data-case-id="${Number(item.id)}">Prüfen</button></td></tr>`).join('')
		const table = restorable.length
			? `<div class="bp-table-scroll"><table><thead><tr><th>Fall</th><th>Name</th><th>Gelöscht</th><th>Umfang laut Sicherung</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
			: `<p class="bp-muted">In dieser Sicherung fehlt kein Fall – alle ${Number(list.existingCount || 0)} Fälle sind in der App vorhanden.</p>`
		const others = restorable.length && Number(list.existingCount || 0) ? `<p class="bp-muted">${Number(list.existingCount)} weitere Fälle der Sicherung sind in der App vorhanden und werden nicht angezeigt.</p>` : ''
		return `<section class="bp-field-section bp-case-restore" id="case-restore-panel"><div class="bp-panel-head"><div><h3>Gelöschten Fall zurückholen</h3><p class="bp-muted">Sicherung ${esc(current.file)}${list.package?.createdAt ? ` vom ${esc(when(list.package.createdAt))}` : ''}. Zurück kommt der Stand zum Zeitpunkt der Sicherung: Falldaten, Dokumente der Fallakte, Rechnungen und der Fall-Verlauf; Termine und Aufgaben werden in den Kalendern neu angelegt. Vorhandene Daten werden nie überschrieben.</p></div><button type="button" class="bp-secondary" id="close-case-restore">Schließen</button></div>${table}${others}${caseRestorePreviewView(current.preview)}</section>`
	}

	function caseRestorePreviewView(preview) {
		if (!preview) return ''
		const list = (items, cls) => items?.length ? `<ul class="${cls}">${items.map((text) => `<li>${esc(text)}</li>`).join('')}</ul>` : ''
		const tables = Object.values(preview.tables || {}).map((entry) => `<li>${Number(entry.count).toLocaleString('de-DE')} ${esc(entry.label)}</li>`).join('')
		const files = `<li>${Number(preview.fileCount || 0).toLocaleString('de-DE')} Dokument(e) der Fallakte (${Math.max(1, Math.round(Number(preview.fileBytes || 0) / 1024)).toLocaleString('de-DE')} KB)</li>`
		const audit = Number(preview.auditEntries || 0) ? `<li>${Number(preview.auditEntries).toLocaleString('de-DE')} Einträge im Fall-Verlauf bekommen ihre Inhalte zurück</li>` : ''
		const conflicts = preview.conflicts?.length ? `<aside class="bp-compliance-note bp-error-text" role="alert"><b>Der Fall lässt sich so nicht zurückholen:</b>${list(preview.conflicts, '')}</aside>` : ''
		const warnings = preview.warnings?.length ? `<aside class="bp-compliance-note" role="note"><b>Bitte beachten:</b>${list(preview.warnings, '')}</aside>` : ''
		const hints = preview.hints?.length ? list(preview.hints, 'bp-muted') : ''
		return `<div class="bp-case-restore-preview"><h4>Fall ${esc(preview.caseNumber)}${preview.name ? ` – ${esc(preview.name)}` : ''} <span class="bp-status ${preview.canRestore ? 'ready' : 'status-error'}">${preview.canRestore ? 'kann zurückgeholt werden' : 'gesperrt'}</span></h4><ul>${tables}${files}${audit}</ul>${hints}${warnings}${conflicts}<div class="bp-row-actions"><button type="button" class="bp-primary" id="run-case-restore" data-case-id="${Number(preview.caseId)}" ${preview.canRestore ? '' : 'disabled'}>Fall ${esc(preview.caseNumber)} zurückholen</button></div></div>`
	}

	function bindCaseRestore() {
		const caseRestoreUrl = (file, suffix = '') => `${backupsUrl()}/${encodeURIComponent(file)}/cases${suffix}`
		const showPanel = () => { render(); document.getElementById('case-restore-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
		root.querySelectorAll('.restore-case-from-backup').forEach((button) => button.addEventListener('click', async () => {
			const file = button.dataset.backupFile
			try {
				const list = await api(caseRestoreUrl(file), { feedback: false, loadingLabel: 'Fälle der Sicherung werden gelesen …' })
				state.caseRestore = { file, list, preview: null }
				showPanel()
			} catch (error) { notifyError(error.message) }
		}))
		document.getElementById('close-case-restore')?.addEventListener('click', () => { state.caseRestore = null; render() })
		root.querySelectorAll('.preview-case-restore').forEach((button) => button.addEventListener('click', async () => {
			const current = state.caseRestore
			if (!current?.file) return
			try {
				current.preview = await api(caseRestoreUrl(current.file, `/${Number(button.dataset.caseId)}`), { feedback: false, loadingLabel: 'Fall wird geprüft …' })
				showPanel()
			} catch (error) { notifyError(error.message) }
		}))
		document.getElementById('run-case-restore')?.addEventListener('click', async (event) => {
			const current = state.caseRestore
			const preview = current?.preview
			if (!preview?.canRestore) return
			const details = [...(preview.warnings || []), 'Vorher legt die App einen App-Snapshot im Sicherungsordner ab. Schlägt etwas fehl, wird alles zurückgenommen.']
			if (!await confirmAction(`Fall ${preview.caseNumber}${preview.name ? ` (${preview.name})` : ''} mit dem Stand vom ${new Date(current.list?.package?.createdAt || Date.now()).toLocaleString('de-DE')} zurückholen?`, { title: 'Gelöschten Fall zurückholen', confirmLabel: 'Fall zurückholen', details })) return
			event.target.disabled = true
			try {
				const result = await api(caseRestoreUrl(current.file, `/${Number(preview.caseId)}/restore`), { method: 'POST', body: new URLSearchParams({ confirmation: preview.confirmation || 'BESTATTER-FALL-ZURUECK' }), feedback: false, loadingLabel: 'Fall wird zurückgeholt …' })
				state.caseRestore = null
				notifySuccess(`Fall ${result.caseNumber} ist zurück: ${Number(result.files || 0) + Number(result.identicalFiles || 0)} Dokument(e)${Number(result.calendarPlanned || 0) ? `, ${Number(result.calendarPlanned)} Termin(e)/Aufgabe(n) werden in den Kalendern neu angelegt` : ''}.`)
				await loadBackups()
				try { state.cases = await api(ctx.urls.cases, { feedback: false, loadingLabel: false }) } catch (_) { /* Liste lädt beim nächsten Aufruf */ }
				if (ctx.openCaseById) await ctx.openCaseById(result.caseId).catch(() => render())
				else render()
			} catch (error) {
				notifyError(error.message)
				event.target.disabled = false
			}
		})
	}

	/** 0.78.0 – Automatische Sicherung nach Zeitplan (Hintergrundjob, alle 15 Minuten geprüft). */
	function backupScheduleView(status, settings) {
		const schedule = { frequency: 'OFF', hour: 1, weekday: 7, kind: 'PACKAGE', autoCleanup: true, ...(settings.schedule || status.settings || {}) }
		const option = (value, label, selected) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`
		const hours = Array.from({ length: 24 }, (_, hour) => option(hour, `${String(hour).padStart(2, '0')}:00 Uhr`, schedule.hour)).join('')
		const weekdays = [[1, 'Montag'], [2, 'Dienstag'], [3, 'Mittwoch'], [4, 'Donnerstag'], [5, 'Freitag'], [6, 'Samstag'], [7, 'Sonntag']].map(([value, label]) => option(value, label, schedule.weekday)).join('')
		const when = (value) => value ? new Date(value).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '–'
		const last = status.lastResult || null
		const lastText = !last ? 'noch keine' : last.status === 'RUNNING'
			? `läuft seit ${when(last.startedAt)}`
			: `${when(last.finishedAt || last.startedAt)} – ${last.status === 'OK' ? 'erfolgreich' : last.status === 'WARN' ? 'unvollständig' : 'fehlgeschlagen'}${last.file ? ` (${esc(last.file)})` : ''}${(last.deleted || []).length ? `, ${last.deleted.length} abgelaufene Sicherung(en) gelöscht` : ''}${last.message ? `: ${esc(last.message)}` : ''}`
		const lastClass = last?.status === 'ERROR' ? 'status-error' : last?.status === 'WARN' ? '' : 'ready'
		const cronWarning = schedule.frequency !== 'OFF' && status.cronMode && status.cronMode !== 'cron'
			? `<p class="bp-warning">Die Nextcloud-Hintergrundaufgaben laufen nicht über Cron (${esc(status.cronMode)}). Die automatische Sicherung startet dann nur, wenn jemand Nextcloud öffnet, und kann im Browser abbrechen. Bitte unter Verwaltungseinstellungen → Grundeinstellungen „Cron“ wählen.</p>` : ''
		const overdue = schedule.frequency !== 'OFF' && status.overdue ? '<p class="bp-warning">Die letzte fällige automatische Sicherung ist nicht gelaufen. Läuft der Nextcloud-Cron?</p>' : ''
		return `<section class="bp-field-section bp-backup-schedule"><div class="bp-panel-head"><div><h3>Automatische Sicherung</h3><p class="bp-muted">Legt nach Zeitplan eine Sicherung an und löscht danach auf Wunsch fristabgelaufene Sicherungen. Uhrzeit in der Zeitzone ${esc(status.timezone || 'Europe/Berlin')}. Voraussetzung ist der Nextcloud-Cron.</p></div></div>${cronWarning}${overdue}<form id="backup-schedule" class="bp-form-grid"><label><span>Rhythmus</span><select name="frequency">${option('OFF', 'Aus', schedule.frequency)}${option('DAILY', 'Täglich', schedule.frequency)}${option('WEEKLY', 'Wöchentlich', schedule.frequency)}</select></label><label><span>Uhrzeit</span><select name="hour">${hours}</select></label><label><span>Wochentag</span><select name="weekday" ${schedule.frequency === 'WEEKLY' ? '' : 'disabled'}>${weekdays}</select><small>nur bei „Wöchentlich“</small></label><label><span>Art der Sicherung</span><select name="kind">${option('PACKAGE', 'Vollständiges Sicherungspaket', schedule.kind)}${option('SNAPSHOT', 'Schneller App-Snapshot', schedule.kind)}</select></label><label class="bp-inline-check"><input type="checkbox" name="autoCleanup" ${schedule.autoCleanup ? 'checked' : ''}> Abgelaufene Sicherungen danach automatisch löschen</label><div class="bp-row-actions"><button type="submit" class="bp-primary">Zeitplan speichern</button></div></form><div class="bp-backup-schedule-status"><p><b>Nächste automatische Sicherung:</b> ${schedule.frequency === 'OFF' ? 'keine – Zeitplan ist aus' : esc(when(status.nextRun))}</p><p><b>Letzte automatische Sicherung:</b> <span class="bp-status ${lastClass}">${lastText}</span></p></div></section>`
	}

	function bindBackupRestore() {
		bindCaseRestore()
		const scheduleForm = document.getElementById('backup-schedule')
		scheduleForm?.querySelector('[name="frequency"]')?.addEventListener('change', (event) => { scheduleForm.querySelector('[name="weekday"]').disabled = event.target.value !== 'WEEKLY' })
		scheduleForm?.addEventListener('submit', async (event) => {
			event.preventDefault(); const values = new FormData(event.currentTarget)
			const current = state.backupOperations?.settings?.schedule || {}
			const schedule = { frequency: values.get('frequency'), hour: Number(values.get('hour')), weekday: Number(values.get('weekday') ?? current.weekday ?? 7), kind: values.get('kind'), autoCleanup: values.get('autoCleanup') === 'on' }
			try { await api(`${backupsUrl()}/settings`, { method: 'PUT', body: new URLSearchParams({ settings: JSON.stringify({ schedule }) }), feedback: false, loadingLabel: 'Zeitplan wird gespeichert …' }); notifySuccess(schedule.frequency === 'OFF' ? 'Die automatische Sicherung ist ausgeschaltet.' : 'Der Zeitplan der automatischen Sicherung wurde gespeichert.'); await loadBackups(); render() } catch (error) { notifyError(error.message) }
		})
		document.getElementById('backup-settings')?.addEventListener('submit', async (event) => {
			event.preventDefault(); const values = new FormData(event.currentTarget)
			try { await api(`${backupsUrl()}/settings`, { method: 'PUT', body: new URLSearchParams({ settings: JSON.stringify({ directory: values.get('directory'), snapshotRetentionDays: Number(values.get('snapshotRetentionDays')), packageRetentionDays: Number(values.get('packageRetentionDays')), keepPackages: Number(values.get('keepPackages')) }) }), feedback: false, loadingLabel: 'Sicherungseinstellungen werden gespeichert …' }); notifySuccess('Sicherungsordner und Aufbewahrungsfristen wurden gespeichert.'); await loadBackups(); render() } catch (error) { notifyError(error.message) }
		})
		document.getElementById('cleanup-backups')?.addEventListener('click', async () => {
			const expired = (state.backupOperations?.items || []).filter((item) => item.expired).length
			if (!expired) { notifyWarning('Nach den eingestellten Fristen sind derzeit keine Sicherungen zu löschen.'); return }
			if (!await confirmAction(`${expired} fristabgelaufene Sicherung(en) einschließlich zugehöriger Prüfsummendateien löschen? Die neuesten ${Number(state.backupOperations?.settings?.keepPackages || 3)} gültigen Sicherungspakete bleiben geschützt.`, { title: 'Alte Sicherungen bereinigen', confirmLabel: 'Fristabgelaufene löschen', danger: true })) return
			try { const result = await api(`${backupsUrl()}/cleanup`, { method: 'POST', feedback: false, loadingLabel: 'Alte Sicherungen werden bereinigt …' }); notifySuccess(`${result.deleted?.length || 0} Sicherung(en) wurden gelöscht.${result.skipped?.length ? ` ${result.skipped.length} blieben aus Sicherheitsgründen erhalten.` : ''}`); await loadBackups(); render() } catch (error) { notifyError(error.message) }
		})
		document.getElementById('create-backup')?.addEventListener('click', async () => {
			try {
				const result = await api(backupsUrl(), { method: 'POST', feedback: false, loadingLabel: 'App-Snapshot wird erstellt …' })
				notifySuccess(`App-Snapshot ${String(result.path || '').split(/[\\/]/).pop() || ''} wurde erstellt und mit Prüfsumme protokolliert.`)
				await loadBackups(); render()
			} catch (error) { notifyError(error.message) }
		})
		document.getElementById('create-backup-package')?.addEventListener('click', async () => {
			try { const result = await api(backupsUrl(), { method: 'POST', body: new URLSearchParams({ includeFiles: 'true' }), feedback: false, loadingLabel: 'Vollständiges Sicherungspaket wird erstellt …' }); if (result.status === 'WARN') notifyError(`Das Paket wurde mit ${result.errors?.length || 0} Dateifehlern erstellt und darf nicht für Restore oder Purge verwendet werden.`); else notifySuccess(`Sicherungspaket mit ${Number(result.fileCount || 0).toLocaleString('de-DE')} Dateien wurde erstellt und geprüft.`); await loadBackups(); render() } catch (error) { notifyError(error.message) }
		})
		root.querySelectorAll('.verify-backup').forEach((button) => button.addEventListener('click', async () => {
			try {
				const result = await api(`${backupsUrl()}/${encodeURIComponent(button.dataset.backupFile)}/verify`, { method: 'POST', feedback: false, loadingLabel: 'Sicherung wird geprüft …' })
				notifySuccess(`Sicherung ist gültig: ${Number(Object.values(result.tables || {}).reduce((sum, count) => sum + Number(count || 0), 0)).toLocaleString('de-DE')} Datensätze, App-Version ${result.appVersion || 'unbekannt'}.`)
			} catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.download-backup').forEach((button) => button.addEventListener('click', async () => {
			try { const saved = await download(`${backupsUrl()}/${encodeURIComponent(button.dataset.backupFile)}/download`, button.dataset.backupFile, { saveAs: true, description: 'Bestatter-Sicherung' }); if (saved) notifySuccess(`${saved} wurde am ausgewählten Ort gespeichert.`) }
			catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.delete-backup').forEach((button) => button.addEventListener('click', async () => {
			const name = button.dataset.backupFile
			if (!await confirmAction(`Die Sicherung „${name}“ und ihre Prüfsummendatei endgültig vom Server löschen?`, { title: 'Sicherung löschen', confirmLabel: 'Endgültig löschen', danger: true })) return
			try { await api(`${backupsUrl()}/${encodeURIComponent(name)}`, { method: 'DELETE', feedback: false, loadingLabel: 'Sicherung wird gelöscht …' }); notifySuccess(`${name} wurde gelöscht.`); await loadBackups(); render() } catch (error) { notifyError(error.message) }
		}))
	}

	async function loadOperationsCockpit() {
		state.operationsCockpit = await api(cockpitUrl(), { feedback: false, loadingLabel: 'Betriebs-Cockpit wird aktualisiert …' })
		return state.operationsCockpit
	}

	function operationsCockpitView() {
		const report = state.operationsCockpit
		if (!report) return '<section class="bp-panel"><p class="bp-empty">Das Betriebs-Cockpit wurde noch nicht geladen.</p><button class="bp-primary" id="refresh-operations-cockpit">Jetzt laden</button></section>'
		const summary = report.summary || {}
		const statusLabels = { OK: 'Betrieb unauffällig', WARN: 'Hinweise vorhanden', ERROR: 'Handlungsbedarf' }
		const cards = [
			['Fehlgeschlagene Ablaufaktionen', summary.failedWorkflows, 'workflow', 'Systemprüfung öffnen'],
			['Offene Paperless-Jobs', summary.openPaperlessJobs, 'paperless', 'Paperless öffnen'],
			['Fehlgeschlagene Paperless-Jobs', summary.failedPaperlessJobs, 'paperless', 'Paperless öffnen'],
			['Nicht zugeordnete Dokumente', summary.unassignedPaperlessDocuments, 'inbox', 'Dokumenteingang öffnen'],
			['Aufbewahrung fällig', summary.retentionDue, 'retention', 'Aufbewahrung öffnen'],
			['Abgeschlossene Fälle mit offenen Nebenaufträgen', summary.inconsistentSideOrderCases, 'cockpit', 'Details unten prüfen'],
		]
		const workflowRows = (report.workflowRuns?.items || []).map((item) => `<tr><td>${esc(item.createdAt ? new Date(item.createdAt).toLocaleString('de-DE') : '–')}</td><td>${esc(item.caseNumber || 'ohne Fallbezug')}</td><td>${esc(item.sourceTitle || item.actionKey)}</td><td class="bp-error-text">${esc(item.error)}</td><td>${item.caseId ? `<button type="button" class="bp-secondary cockpit-open-case" data-case-id="${Number(item.caseId)}">Fall öffnen</button>` : '–'}</td></tr>`).join('')
		const paperlessRows = (report.paperless?.items || []).map((item) => `<tr><td>${esc(item.status)}</td><td>${esc(item.operation)}</td><td>${esc(item.caseNumber || 'nicht zugeordnet')}</td><td>${esc(item.title || item.externalDocumentId || '–')}</td><td>${Number(item.attempts || 0)}</td><td class="bp-error-text">${esc(item.error || '–')}</td><td>${item.caseId ? `<button type="button" class="bp-secondary cockpit-open-case" data-case-id="${Number(item.caseId)}">Fall öffnen</button>` : `<button type="button" class="bp-secondary cockpit-target" data-target="inbox">Eingang öffnen</button>`}</td></tr>`).join('')
		const retentionRows = (report.retention?.items || []).map((item) => `<tr><td>${esc(item.caseNumber || '–')}</td><td>${esc(item.lastChanged || '–')}</td><td>${esc(item.individualDueDate || report.retention.cutoff || '–')}</td><td>${item.id ? `<button type="button" class="bp-secondary cockpit-open-case" data-case-id="${Number(item.id)}">Fall öffnen</button>` : '–'}</td></tr>`).join('')
		const inconsistentRows = (report.inconsistentSideOrderCases?.items || []).map((item) => `<tr><td>${esc(item.caseNumber)}</td><td>${esc(item.sideOrderNumber)}</td><td>${esc(item.status)}</td><td><button type="button" class="bp-secondary cockpit-open-case" data-case-id="${Number(item.id)}">Fall öffnen</button></td></tr>`).join('')
		const maintenance = report.maintenance || {}
		return `<section class="bp-panel bp-operations-cockpit"><div class="bp-panel-head"><div><h3>Betriebs-Cockpit</h3><p class="bp-muted">Zentrale, rein lesende Übersicht über technische und organisatorische Ausnahmefälle.</p></div><button type="button" class="bp-primary" id="refresh-operations-cockpit">Aktualisieren</button></div><div class="bp-system-summary status-${String(report.overall || 'WARN').toLowerCase()}"><b>${esc(statusLabels[report.overall] || report.overall)}</b><span>Stand ${esc(report.generatedAt ? new Date(report.generatedAt).toLocaleString('de-DE') : '–')}</span></div><div class="bp-cockpit-grid">${cards.map(([label, value, target, action]) => `<article class="bp-cockpit-card ${Number(value || 0) > 0 ? 'has-items' : ''}"><p class="bp-eyebrow">${esc(label)}</p><strong>${Number(value || 0)}</strong><button type="button" class="bp-secondary cockpit-target" data-target="${target}">${esc(action)}</button></article>`).join('')}<article class="bp-cockpit-card ${maintenance.stale || maintenance.status !== 'OK' ? 'has-items' : ''}"><p class="bp-eyebrow">Wartungsjob</p><strong>${maintenance.stale ? 'Überfällig' : esc(maintenance.status || 'Unbekannt')}</strong><p>${maintenance.lastRun ? `Zuletzt ${esc(new Date(maintenance.lastRun).toLocaleString('de-DE'))}` : 'Noch kein Lauf dokumentiert.'}</p><button type="button" class="bp-secondary cockpit-target" data-target="system">Systemprüfung öffnen</button></article></div><details open><summary>Fehlgeschlagene Ablaufaktionen (${Number(summary.failedWorkflows || 0)})</summary><div class="bp-table-scroll"><table><thead><tr><th>Zeitpunkt</th><th>Fall</th><th>Aktion</th><th>Fehler</th><th></th></tr></thead><tbody>${workflowRows || '<tr><td colspan="5" class="bp-empty">Keine fehlgeschlagenen Ablaufaktionen.</td></tr>'}</tbody></table></div></details><details><summary>Offene und fehlgeschlagene Paperless-Jobs</summary><div class="bp-table-scroll"><table><thead><tr><th>Status</th><th>Vorgang</th><th>Fall</th><th>Dokument</th><th>Versuche</th><th>Fehler</th><th></th></tr></thead><tbody>${paperlessRows || '<tr><td colspan="7" class="bp-empty">Keine offenen Paperless-Jobs.</td></tr>'}</tbody></table></div></details><details ${inconsistentRows?'open':''}><summary>Abgeschlossene Fälle mit offenen Nebenaufträgen (${Number(summary.inconsistentSideOrderCases || 0)})</summary><p class="bp-muted">Rein lesende Diagnose; es erfolgt keine automatische Statusänderung.</p><div class="bp-table-scroll"><table><thead><tr><th>Fall</th><th>Nebenauftrag</th><th>Status</th><th></th></tr></thead><tbody>${inconsistentRows || '<tr><td colspan="4" class="bp-empty">Keine widersprüchlichen Fallzustände.</td></tr>'}</tbody></table></div></details><details><summary>Fällige Aufbewahrungsfälle (${Number(summary.retentionDue || 0)})</summary><p class="bp-muted">Diese Liste ist eine Vorschau. Das Cockpit löscht und anonymisiert keine Daten.</p><div class="bp-table-scroll"><table><thead><tr><th>Fall</th><th>Abgeschlossen</th><th>Fällig / Stichtag</th><th></th></tr></thead><tbody>${retentionRows || '<tr><td colspan="4" class="bp-empty">Keine fälligen Fälle.</td></tr>'}</tbody></table></div></details></section>`
	}

	function bindOperationsCockpit() {
		document.getElementById('refresh-operations-cockpit')?.addEventListener('click', async () => { try { await loadOperationsCockpit(); render() } catch (error) { notifyError(error.message) } })
		root.querySelectorAll('.cockpit-open-case').forEach((button) => button.addEventListener('click', async () => {
			try { state.currentCase = await api(`${ctx.urls.cases}/${button.dataset.caseId}`, { feedback: false }); state.currentCaseId = Number(button.dataset.caseId); state.view = 'case-detail'; state.caseTab = 'overview'; render() } catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.cockpit-target').forEach((button) => button.addEventListener('click', async () => {
			try {
				const target = button.dataset.target
				if (target === 'cockpit') { [...(button.closest('.bp-operations-cockpit')?.querySelectorAll('details') || [])].find((entry)=>entry.textContent.includes('Abgeschlossene Fälle mit offenen Nebenaufträgen'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return }
				if (target === 'inbox') { state.view = 'inbox'; await ctx.loadPaperlessInbox(); render(); return }
				state.view = 'administration'
				state.administrationTab = target === 'paperless' ? 'paperless' : 'system'
				if (target === 'paperless') await ctx.loadPaperlessConfiguration()
				else await loadSystemCheck()
				render()
			} catch (error) { notifyError(error.message) }
		}))
	}

	async function loadSystemCheck() {
		const [report, installation, retention, retentionPreview, auditIntegrity, storage] = await Promise.all([api(systemCheckUrl(), { feedback: false, loadingLabel: 'Systemprüfung wird ausgeführt …' }), api(installationSettingsUrl(), { feedback: false }), api(retentionUrl(), {feedback:false}), api(`${retentionUrl()}/preview`, {feedback:false}), api(`${ctx.apiBase}/operations/audit-integrity`, {feedback:false}), api(`${ctx.apiBase}/storage`, {feedback:false}).catch((error) => ({ error: error.message }))])
		state.storageStatus = storage
		await loadFolderPlan()
		state.systemCheck = report
		state.installationSettings = installation
		state.retentionPolicy = retention
		state.retentionPreview = retentionPreview
		state.auditIntegrity = auditIntegrity
		if (ctx.loadAppUpdate) await ctx.loadAppUpdate() // 0.92.16: Stand der Prüfung auf neue Versionen
		return state.systemCheck
	}

	async function loadReportingSummary() {
		const filters=state.reportFilters||{from:'',to:'',branch:'ALL'}
		const query=new URLSearchParams(filters)
		state.reportSummary=await api(`${reportSummaryUrl()}?${query}`,{feedback:false,loadingLabel:'Auswertungen werden vorbereitet …'})
		return state.reportSummary
	}

	function reportingView() {
		const filters=state.reportFilters||{from:'',to:'',branch:'ALL'}; const summary=state.reportSummary||{}; const kpis=summary.kpis||{}; const active=state.reportingSection||'overview'
		const branches=(state.branches||[]).filter((entry)=>entry.active).map((entry)=>`<option value="${esc(entry.key)}" ${filters.branch===entry.key?'selected':''}>${esc(entry.name)}</option>`).join('')
		const generatedIndicators=(kpis.generatedIndicators||[]).filter((item)=>item.Wert!==''&&item.Wert!==null&&item.Wert!==undefined)
		const reports=[['cases','Fallübersicht','Fälle',summary.cases,'Fallnummer, Person, Status, Bestattungsart und Zuständigkeit.'],['services','Leistungsstatus','Positionen',summary.services,'Beauftragte, erbrachte und fakturierte Mengen mit Abrechenbarkeit.'],['invoices','Rechnungen bis Ausgabe','Rechnungen',summary.invoices,'Rechnungsstatus und Summen; ohne Zahlungsüberwachung oder Mahnwesen.'],['branches','Rechnungsvolumen je Niederlassung','Niederlassungen',summary.branches,'Nicht stornierte Rechnungsbeträge nach Niederlassung, bis zur Rechnungsstellung.'],['workload','Planbelastung je Mitarbeiter','Aktivitäten',summary.workload,'Planzeit und dokumentierte Istzeit; keine Auslastungsquote ohne Dienstpläne.'],['indicators','Kennzahlenbericht','Kennzahlen',generatedIndicators.length,'Berechenbare Plan-/Ist-, Prozess-, Frist- und Leistungsstruktur-KPIs mit Qualitätsstatus.']]
		const navigation=[['overview','Übersicht'],['employees','Mitarbeiter & Zeit'],['operations','Fälle & Leistungen'],['finance','Finanzen'],['indicators','Kennzahlenbericht'],['exports','CSV-Exporte']].map(([key,label])=>`<button type="button" class="${active===key?'active':''}" data-report-section="${key}">${label}</button>`).join('')
		const qualityChecks=kpis.quality?.checks||[]; const qualityByKey=Object.fromEntries(qualityChecks.map((item)=>[item.key,item])); const qualityLabel=(status)=>({OK:'Plausibel',WARN:'Hinweis',ERROR:'Prüfen',NOT_AVAILABLE:'Nicht verfügbar'}[status]||status); const qualityBadge=(key)=>{const item=qualityByKey[key];return item?`<span class="bp-kpi-quality status-${String(item.status).toLowerCase()}" title="${esc(item.message)}">${esc(qualityLabel(item.status))}</span>`:''}; const display=(value,empty='–')=>value===null||value===undefined||value===''?empty:value
		const cards=(items)=>`<div class="bp-report-grid">${items.map(([label,value,description,key])=>`<article><p class="bp-eyebrow">${esc(label)} ${qualityBadge(key)}</p><strong>${esc(value)}</strong><p>${esc(description)}</p></article>`).join('')}</div>`
		const hours=(minutes)=>`${(Number(minutes||0)/60).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})} Std.`
		const employeeRows=(kpis.employees||[]).map((item)=>`<tr><td>${esc(item.name)}</td><td>${Number(item.openTasks||0)}</td><td>${Number(item.completedTasks||0)}</td><td>${Number(item.overdueTasks||0)}</td><td>${Number(item.appointments||0)}</td><td>${esc(hours(item.plannedMinutes))}</td><td>${Number(item.actualMinutes||0)>0?esc(hours(item.actualMinutes)):'–'}</td><td>${Number(item.actualTimeCoveragePercent||0).toLocaleString('de-DE')} %</td></tr>`).join('')
		const indicatorStatusLabel=(status)=>({BELASTBAR:'Belastbar',BERECHNET:'Berechnet',EINGESCHRAENKT:'Eingeschränkte Datenbasis'}[status]||status)
		const indicatorRows=generatedIndicators.map((item)=>`<tr><td><b>${esc(item.Kennzahl)}</b></td><td class="number"><b>${Number(item.Wert).toLocaleString('de-DE',{maximumFractionDigits:2})} ${esc(item.Einheit||'')}</b>${item['Bezugswert netto EUR']!==''?`<small>${Number(item['Bezugswert netto EUR']).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})} EUR netto</small>`:''}</td><td><span class="bp-kpi-quality status-${item.Status==='EINGESCHRAENKT'?'warn':'ok'}">${esc(indicatorStatusLabel(item.Status))}</span></td><td>${esc(item['Datenbasis / Einschränkung']||'')}</td></tr>`).join('')
		const qualityView=`<section class="bp-compliance-note"><h3>Datenqualität und Plausibilität</h3><p>Die Kennzahlen werden nur so belastbar wie die zugrunde liegenden Erfassungen. Die Prüfung ersetzt keine fachliche Kontrolle.</p><ul class="bp-report-quality">${qualityChecks.map((item)=>`<li class="status-${String(item.status).toLowerCase()}"><b>${esc(item.label)}: ${esc(qualityLabel(item.status))}</b><span>${esc(item.message)}${item.coveragePercent!==null&&item.coveragePercent!==undefined?` (${Number(item.coveragePercent).toLocaleString('de-DE')} % Abdeckung)`:''}</span></li>`).join('')}</ul></section>`
		const sections={overview:`${cards([['Offene Fälle',Number(kpis.openCases||0),'Aktive Fälle im ausgewählten Zeitraum.'],['Offene Aufgaben',Number(kpis.openTasks||0),'Noch nicht erledigte Aufgaben.'],['Überfällige Aufgaben',Number(kpis.overdueTasks||0),'Fälligkeit liegt vor dem aktuellen Zeitpunkt.'],['Termine',Number(kpis.appointments||0),'Interne und externe Termine im Zeitraum.'],['Planbelastung',hours(kpis.plannedMinutes),'Disposition aus Termindauern und Aufgabenschätzungen.','planned_time'],['Istzeit-Abdeckung',`${Number(kpis.actualTimeCoveragePercent||0).toLocaleString('de-DE')} %`,'Anteil der Aktivitäten mit dokumentierter Istzeit.','actual_time'],['Rechnungsvolumen',formatMoney(Math.round(Number(kpis.invoiceGross||0)*100)),'Nicht stornierte Rechnungen bis zur Ausgabe.','invoices']])}${summary.precare?`<h3>Akten und Vorsorgen</h3>${cards([['Sterbefälle',Number(summary.casesByKind?.Sterbefall||0),'Im Zeitraum angelegte Sterbefälle.'],['Aufträge',Number(summary.casesByKind?.Auftrag||0),'Im Zeitraum angelegte Aufträge ohne Sterbefall.'],['Aktive Vorsorgen',Number(summary.precare.active||0),'Beratung, Angebot oder Vertrag (Stand heute).'],['Vorsorgeverträge',Number(summary.precare.contracts||0),'Im Zeitraum abgeschlossen.'],['Eingelöst',Number(summary.precare.redeemed||0),'Im Zeitraum in einen Sterbefall übernommen.'],['Gekündigt / widerrufen',Number(summary.precare.ended||0),'Im Zeitraum beendet.'],['Erfasste Finanzierungen',formatMoney(Number(summary.precare.fundingCents||0)),'Summe der beantragten und aktiven Finanzierungen laufender Vorsorgen (Angabe aus der Akte, keine Buchhaltung).']])}`:''}${qualityView}`,employees:`<section><h3>Planbelastung und Zeiteinsatz</h3><p class="bp-muted">Die Tabelle zeigt Planbelastung. Eine echte Auslastungsquote bleibt ohne Dienstpläne und Kapazitätsdaten bewusst deaktiviert.</p><div class="bp-table-scroll"><table class="bp-report-table"><thead><tr><th>Mitarbeiter/in</th><th>Offen</th><th>Erledigt</th><th>Überfällig</th><th>Termine</th><th>Planzeit</th><th>Ist-Zeit</th><th>Istzeit-Abdeckung</th></tr></thead><tbody>${employeeRows||'<tr><td colspan="8">Keine Aktivitäten im Zeitraum.</td></tr>'}</tbody></table></div></section>${qualityView}`,operations:`${cards([['Fälle',Number(summary.cases||0),'Angelegte Fälle im Filterzeitraum.'],['Leistungspositionen',Number(summary.services||0),'Beauftragte Fallleistungen.'],['Erbrachte Positionen',Number(kpis.performedServices||0),'Positionen mit erfasster Leistungsmenge.'],['Leistungserbringungsgrad',display(kpis.serviceCompletionRate)!== '–' ? `${Number(kpis.serviceCompletionRate).toLocaleString('de-DE')} %` : '–','Erbracht im Verhältnis zur beauftragten Menge.','services'],['Fakturierungsgrad',display(kpis.billingRate)!== '–' ? `${Number(kpis.billingRate).toLocaleString('de-DE')} %` : '–','Fakturiert im Verhältnis zur erbrachten Menge.','services']])}${qualityView}`,finance:`${cards([['Rechnungen',Number(summary.invoices||0),'Erstellte Teil- und Schlussrechnungen.'],['Rechnungsvolumen',formatMoney(Math.round(Number(kpis.invoiceGross||0)*100)),'Bruttosumme ohne stornierte Rechnungen.','invoices'],['Freigegebenes Volumen',formatMoney(Math.round(Number(kpis.committedInvoiceGross||0)*100)),'Ausgegebene Rechnungen ohne Zahlungsüberwachung.','invoices'],['Durchschnittliche Rechnung',kpis.averageInvoiceGross===null?'–':formatMoney(Math.round(Number(kpis.averageInvoiceGross)*100)),'Durchschnittliches Brutto nicht stornierter Rechnungen.','invoices'],['Niederlassungen',Number(summary.branches||0),'Niederlassungen mit Rechnungsbewegung.']])}${qualityView}<p class="bp-compliance-note"><b>Abgrenzung:</b> Zahlungseingänge, Mahnwesen, Storno und Gutschriften bleiben gemäß Fachkonzept OP-Themen.</p>`,indicators:`<section><div class="bp-panel-head"><div><h3>Kennzahlenbericht</h3><p class="bp-muted">Nur bereits berechenbare Kennzahlen im gewählten Zeitraum. Konzeptionelle oder noch nicht konfigurierte Kennzahlen werden nicht als Ergebnis angezeigt.</p></div><button type="button" class="bp-secondary download-report" data-report="indicators">CSV herunterladen</button></div><div class="bp-table-scroll"><table class="bp-report-table"><thead><tr><th>Kennzahl</th><th>Wert</th><th>Datenqualität</th><th>Berechnungsgrundlage</th></tr></thead><tbody>${indicatorRows||'<tr><td colspan="4" class="bp-empty">Für den gewählten Zeitraum sind noch keine Kennzahlen berechenbar.</td></tr>'}</tbody></table></div></section>${qualityView}`,exports:`<section><h3>CSV-Auswertungen</h3><p class="bp-muted">Datensparsame Übergabe an Buchhaltung und interne Steuerung. Jeder Download wird im Audit-Protokoll dokumentiert.</p><div class="bp-report-grid">${reports.map(([key,title,countLabel,count,description])=>`<article><p class="bp-eyebrow">${esc(countLabel)}</p><strong>${Number(count||0)}</strong><h4>${esc(title)}</h4><p>${esc(description)}</p><button type="button" class="bp-secondary download-report" data-report="${key}">CSV herunterladen</button></article>`).join('')}</div></section>`}
		return `<section class="bp-panel bp-reporting"><div class="bp-panel-head"><div><h3>Kennzahlen und Auswertungen</h3><p class="bp-muted">Operative Steuerung bis einschließlich Rechnungsstellung. Filter gelten für alle Ansichten und Exporte.</p></div><button type="button" class="bp-secondary" id="refresh-reports">Zahlen aktualisieren</button></div><form id="report-filters" class="bp-form-grid"><label><span>Von</span><input type="date" name="from" value="${esc(filters.from)}"></label><label><span>Bis</span><input type="date" name="to" value="${esc(filters.to)}"></label><label><span>Niederlassung</span><select name="branch"><option value="ALL">Alle Niederlassungen</option>${branches}</select></label><div class="bp-row-actions"><button class="bp-primary">Filter anwenden</button></div></form><nav class="bp-report-nav" aria-label="Kennzahlenbereiche">${navigation}</nav>${sections[active]||sections.overview}<aside class="bp-compliance-note"><b>Datenschutz:</b> Bankdaten, interne Fallnotizen, Kontaktdetails und Gesundheitsangaben werden in den Standardexporten nicht ausgegeben.</aside></section>`
	}

	function bindReporting() {
		const apply=async()=>{const form=document.getElementById('report-filters');if(form)state.reportFilters=Object.fromEntries(new FormData(form));await loadReportingSummary();render()}
		document.getElementById('report-filters')?.addEventListener('submit',async(event)=>{event.preventDefault();try{await apply()}catch(error){notifyError(error.message)}})
		document.getElementById('refresh-reports')?.addEventListener('click',async()=>{try{await apply()}catch(error){notifyError(error.message)}})
		root.querySelectorAll('.download-report').forEach((button)=>button.addEventListener('click',async()=>{const filters=state.reportFilters||{from:'',to:'',branch:'ALL'};const query=new URLSearchParams(filters);try{await download(`${ctx.apiBase}/reports/${button.dataset.report}.csv?${query}`,`Bestatter-${button.dataset.report}.csv`)}catch(error){notifyError(error.message)}}))
		root.querySelectorAll('[data-report-section]').forEach((button)=>button.addEventListener('click',()=>{state.reportingSection=button.dataset.reportSection;render()}))
	}

	// 0.70.0 (OP-040): gemeinsame Fallablage unabhängig vom angemeldeten Konto
	function storageView() {
		const data = state.storageStatus; if (!data) return ''
		if (data.error) return `<section class="bp-panel"><div class="bp-panel-head"><div><h3>Fallablage</h3><p class="bp-warning">${esc(data.error)}</p></div></div></section>`
		const st = data.status || {}; const plan = data.plan
		const location = { OWN: 'eigener Ordner des Kontos, für die Bestatter-Gruppen freigegeben', TEAMFOLDER: 'Teamordner (Group folder) – alle Mitglieder sehen denselben Ordner', SHARED: 'für das Konto freigegebener Ordner', NOT_CREATED: 'Arbeitsordner noch nicht angelegt' }[st.location] || ''
		const team = st.existingTeamfolder || null
		const mode = st.central ? '<span class="bp-status ready">Zentrale Fallablage aktiv (Ablagekonto)</span>' : (st.teamfolderShared ? '<span class="bp-status ready">Gemeinsame Fallablage im Teamordner</span>' : '<span class="bp-status">Benutzerbezogene Ablage</span>')
		const teamInfo = !st.central && team ? `<p class="bp-muted">Teamordner „${esc(team.name)}“ – eingebunden bei: ${esc((team.members || []).join(', ') || '–')}.</p>` : ''
		const warnings = (st.warnings || []).map((text) => `<p class="bp-warning">${esc(text)}</p>`).join('')
		const shares = st.location === 'OWN' ? `<small>Freigegeben für: ${esc((st.shares || []).join(', ') || '–')}${(st.missingShares || []).length ? ` · fehlt: ${esc(st.missingShares.join(', '))} (wird beim Aktivieren bzw. mit „Freigaben prüfen“ angelegt)` : ''}</small>` : ''
		const sources = plan ? (plan.sources || []).map((source) => `<tr><td>${esc(source.uid)}${source.teamfolder ? ' <small>(Teamordner)</small>' : ''}</td><td class="number">${Number(source.files)}</td><td class="number">${(Number(source.bytes) / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB</td><td>${esc((source.paths || []).join(', '))}</td></tr>`).join('') : ''
		const planWarnings = plan ? (plan.warnings || []).map((text) => `<p class="bp-warning">${esc(text)}</p>`).join('') : ''
		const planHtml = plan ? `${planWarnings}<div class="bp-table-scroll"><table><thead><tr><th>Persönliche Ablage</th><th class="number">Dateien</th><th class="number">Größe</th><th>Ordner</th></tr></thead><tbody>${sources || '<tr><td colspan="4" class="bp-empty">Keine Dateien in persönlichen Ordnern – die zentrale Ablage kann direkt aktiviert werden.</td></tr>'}</tbody></table></div>${plan.files ? `<aside class="bp-compliance-note"><b>Umzug:</b> ${Number(plan.copy)} Dateien werden kopiert, ${Number(plan.same)} sind bereits identisch vorhanden${(plan.conflicts || []).length ? `, ${plan.conflicts.length} gleichnamige abweichende Dateien werden mit „(von …)“ abgelegt` : ''}. Verweise in der Datenbank werden umgeschrieben; die persönlichen Ordner bleiben unverändert erhalten. Ausführen als Nextcloud-Administrator: <code>${esc(data.command)}</code> (Trockenlauf), danach <code>${esc(data.command)} --execute --confirmation=BESTATTER-ABLAGE-ZENTRAL</code>.</aside>` : ''}` : (data.planError ? `<p class="bp-warning">${esc(data.planError)}</p>` : '')
		const accountForm = `<form id="storage-settings" class="bp-form-grid"><label><span>Ablagekonto (Nextcloud-Benutzerkennung)</span><input name="account" value="${esc(st.account || '')}" ${st.central ? 'readonly' : ''} required><small>${esc(location)}</small>${shares}</label><label><span>Arbeitsordner im Ablagekonto</span><input value="${esc(st.rootPath || '')}" readonly><small>Änderbar unter „Installationsparameter“.</small></label><div class="bp-row-actions">${st.central ? '<button class="bp-secondary" name="check">Freigaben prüfen</button>' : '<button class="bp-secondary" name="check">Konto prüfen und vorbereiten</button><button class="bp-primary" name="activate">Zentrale Ablage aktivieren</button>'}</div></form>${st.central ? planWarnings : planHtml}`
		const accountPart = st.central ? accountForm : `<details class="bp-storage-account"><summary>Alternative: Fallakten in einem eigenen Ablagekonto bündeln (bei Teamordner nicht nötig)</summary>${accountForm}</details>`
		return `<section class="bp-panel bp-storage-admin" id="bp-storage-admin"><div class="bp-panel-head"><div><h3>Fallablage</h3><p class="bp-muted">Gemeinsam arbeiten alle Mitglieder, wenn ihr Arbeitsordner „${esc(st.rootPath || 'Bestatter')}“ ein Teamordner ist (App „Team folders“, Gruppe mit Lesen, Schreiben und Löschen – das Nextcloud-Einrichtungspaket legt ihn an). Ein eigenes Ablagekonto ist dafür nicht nötig.</p>${teamInfo}</div>${mode}</div>${warnings}${accountPart}</section>`
	}

	function bindStorageSettings() {
		const form = document.getElementById('storage-settings'); if (!form) return
		form.addEventListener('submit', async (event) => {
			event.preventDefault()
			const activate = event.submitter?.name === 'activate'
			if (activate && !await ctx.confirmAction('Zentrale Fallablage aktivieren? Ab sofort arbeiten alle Personen in derselben Ablage im Konto „' + form.elements.account.value + '“.', { title: 'Zentrale Fallablage', confirmLabel: 'Aktivieren' })) return
			try {
				state.storageStatus = await api(`${ctx.apiBase}/storage`, { method: 'PUT', feedback: false, body: new URLSearchParams({ account: form.elements.account.value, activate: activate ? '1' : '' }) })
				notifySuccess(activate ? 'Zentrale Fallablage aktiv.' : 'Ablagekonto geprüft und vorbereitet.')
				render()
			} catch (error) { notifyError(error.message) }
		})
	}

	function installationSettingsView() {
		const s=state.installationSettings; if(!s)return ''
		// 0.92.2: Nicht gefundene Gruppen direkt am Feld nennen und die passende Gruppen-ID zum Übernehmen anbieten.
		const gc=s.groupCheck||{}
		const groupNote=(field,checks)=>(checks||[]).filter((c)=>c&&c.name&&!c.exists).map((c)=>`<small class="bp-warning-text bp-group-check" data-group-field="${esc(field)}">⚠ „${esc(c.name)}“ wurde in Nextcloud nicht gefunden${c.hint?` – ${esc(c.hint)}`:''}.${c.suggestion?` <button type="button" class="bp-link-button bp-group-suggest" data-field="${esc(field)}" data-from="${esc(c.name)}" data-to="${esc(c.suggestion)}">„${esc(c.suggestion)}“ übernehmen</button>`:''}</small>`).join('')
		return `<section class="bp-panel bp-config-admin" id="bp-installation-settings"><div class="bp-panel-head"><div><h3>Installationsparameter</h3><p class="bp-muted">Gruppen und Ordnerstruktur der Ablage zentral und updatefest konfigurieren.</p></div><span class="bp-save-state" id="installation-settings-state">Änderungen verschieben keine vorhandenen Dateien.</span></div><form id="installation-settings" class="bp-form-grid"><label><span>Bestatter-Mitgliedergruppe</span><input name="memberGroup" value="${esc(s.memberGroup)}" required>${groupNote('memberGroup',[gc.memberGroup])}</label><label><span>Administrationsgruppen</span><input name="adminGroups" value="${esc((s.adminGroups||[]).join(', '))}" required><small>Mehrere Gruppen durch Komma trennen. Eingetragen wird die Gruppen-ID.</small>${groupNote('adminGroups',gc.adminGroups)}</label><label class="bp-span-2"><span>Arbeitsordner (im Ablagekonto bzw. im Benutzerordner)</span><input name="storageRoot" value="${esc(s.storageRoot)}" required><small>Zum Beispiel Bestatter oder Unternehmen/Bestatter.</small></label><label><span>Fallaktenordner</span><input name="casesFolder" value="${esc(s.casesFolder)}" required></label><label><span>Ordner für Aufträge</span><input name="ordersFolder" value="${esc(s.ordersFolder || 'Aufträge')}" required title="Aufträge ohne Sterbefall (Nummer „A-…“), darunter Jahr und Auftragsnummer"></label><label><span>Ordner für Vorsorgen</span><input name="precareFolder" value="${esc(s.precareFolder || 'Vorsorgen')}" required title="Vorsorgen (Nummer „V-…“), darunter Jahr und Vorsorgenummer"></label><label><span>Vorlagenordner</span><input name="templatesFolder" value="${esc(s.templatesFolder)}" required></label><label><span>Temporärer Assistenzordner</span><input name="assistantFolder" value="${esc(s.assistantFolder)}" required></label><label><span>Artikelbilderordner</span><input name="articleImagesFolder" value="${esc(s.articleImagesFolder)}" required></label><label><span>Ordner Belegeingang</span><input name="inboxFolder" value="${esc(s.inboxFolder || 'Belegeingang')}" required title="Eingangsordner im Arbeitsordner: Scanner, Handy-App, Desktop-Sync und Mailanhänge legen Belege hier ab; sie erscheinen im Belegeingang."></label><p class="bp-muted bp-span-2">Unterordner der Fallakte und Funktionsordner (Upload, Auftrag/KVA, Behörden, Rechnungen) werden im Abschnitt „Ordnerplan der Fallakte“ gepflegt.</p><fieldset class="bp-span-2 bp-role-groups"><legend>Rollen für Abläufe (Nextcloud-Gruppen)</legend><p class="bp-muted">Aufgaben aus Abläufen gehen an alle Mitglieder der zugeordneten Gruppe. Leer = Aufgaben dieser Rolle gehen an die Fallverantwortung. Die Gruppen werden in der Nextcloud-Benutzerverwaltung angelegt. Eingetragen wird die Gruppen-ID: Benennt man eine Gruppe in Nextcloud um, ändert sich nur ihr Anzeigename, die ID bleibt.</p><div class="bp-form-grid">${[['BESTATTER','Bestattung'],['BUERO','Büro'],['FAHRER','Fahrer'],['BUCHHALTUNG','Buchhaltung']].map(([key,label])=>`<label><span>${label}</span><input name="role_${key}" value="${esc((s.roleGroups||{})[key]||'')}" placeholder="keine Gruppe">${groupNote(`role_${key}`,[(gc.roleGroups||{})[key]])}</label>`).join('')}</div></fieldset><aside class="bp-compliance-note bp-span-2"><b>Bestehende Installation:</b> Eine Änderung von Arbeits-, Fallakten- oder Vorlagenordner verschiebt keine vorhandenen Ordner; diese vorher administrativ an den neuen Ort verschieben. Unterordner der Fallakte werden dagegen über den Ordnerplan samt vorhandener Fallakten umbenannt.</aside><div class="bp-span-2 bp-row-actions"><button class="bp-primary">Installationsparameter speichern</button></div></form></section>`
	}

	/* 0.72.0: Ordnerplan der Fallakte – Umbenennen, Reihenfolge, neue Ordner, Funktionsordner; mit Vorschau und
	   Übernahme, die vorhandene Fallordner und gespeicherte Pfade mitnimmt. */
	async function loadFolderPlan() {
		try {
			state.folderPlan = await api(`${ctx.apiBase}/folder-plan`, { feedback: false })
			state.folderPlanDraft = { plan: state.folderPlan.plan.map((item) => ({ key: item.key, name: item.name, kinds: [...(item.kinds || [])] })), functions: { ...state.folderPlan.functions } }
			state.folderPlanPreview = null
		} catch (error) { state.folderPlan = { error: error.message } }
	}

	function folderPlanView() {
		const current = state.folderPlan; const draft = state.folderPlanDraft
		if (!current) return ''
		if (current.error) return `<section class="bp-panel"><h3>Ordnerplan der Fallakte</h3><p class="bp-warning">${esc(current.error)}</p></section>`
		const info = Object.fromEntries((current.plan || []).map((item) => [item.key, item]))
		const labels = current.functionLabels || {}
		const rows = draft.plan.map((item, index) => {
			const used = info[item.key] || {}
			const functions = Object.entries(draft.functions).filter(([, key]) => key === item.key).map(([fn]) => labels[fn] || fn)
			const locked = functions.length > 0 || (used.templates || []).length > 0
			const renamed = used.name && used.name !== item.name
			// 0.89.7: „Anlegen bei“ – Vorgangsarten, bei deren Anlage der Ordner entsteht (leer = alle)
			const kindChecks = [['STERBEFALL', 'Sterbefall'], ['AUFTRAG', 'Auftrag'], ['VORSORGE', 'Vorsorge']].map(([kind, label]) => `<label class="bp-inline-check"><input type="checkbox" data-plan-kind="${kind}" ${!(item.kinds || []).length || item.kinds.includes(kind) ? 'checked' : ''}> ${label}</label>`).join('')
			return `<tr data-plan-index="${index}"><td class="bp-plan-order"><button type="button" class="bp-icon-button" data-plan-move="-1" aria-label="Nach oben" ${index === 0 ? 'disabled' : ''}>↑</button><button type="button" class="bp-icon-button" data-plan-move="1" aria-label="Nach unten" ${index === draft.plan.length - 1 ? 'disabled' : ''}>↓</button></td><td><input data-plan-name value="${esc(item.name)}" aria-label="Ordnername" required>${renamed ? `<small>bisher „${esc(used.name)}“</small>` : ''}${item.key ? '' : '<small>neu</small>'}</td><td><code>${esc(item.key || '–')}</code></td><td class="bp-plan-kinds">${kindChecks}</td><td>${[...functions.map((label) => `<span class="bp-status">${esc(label)}</span>`), ...(used.templates || []).length ? [`<small>${(used.templates || []).length} Vorlage(n)</small>`] : []].join(' ') || '<small>–</small>'}</td><td><button type="button" class="bp-secondary" data-plan-remove ${locked ? `disabled title="Wird verwendet – nur umbenennen möglich."` : ''}>Entfernen</button></td></tr>`
		}).join('')
		const functionSelects = Object.keys(labels).map((fn) => `<label><span>${esc(labels[fn])}</span><select data-plan-function="${esc(fn)}">${draft.plan.filter((item) => item.key).map((item) => `<option value="${esc(item.key)}" ${draft.functions[fn] === item.key ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label>`).join('')
		return `<section class="bp-panel bp-folder-plan" id="bp-folder-plan"><div class="bp-panel-head"><div><h3>Ordnerplan der Fallakte</h3><p class="bp-muted">Unterordner umbenennen, neu nummerieren oder ergänzen. Beim Übernehmen werden die Ordner in allen vorhandenen Fallakten umbenannt; Dateien, Links und Rechnungsnachweise bleiben gültig. Funktionsordner und Vorlagen folgen automatisch. „Anlegen bei“ legt fest, bei welchen Vorgangsarten der Ordner gleich mit der Akte entsteht; sonst entsteht er bei Bedarf.</p></div>${current.locked ? '<span class="bp-status">Umstellung läuft …</span>' : ''}</div>
			<div class="bp-table-scroll"><table class="bp-folder-plan-table"><thead><tr><th>Reihenfolge</th><th>Ordnername</th><th>Kennzeichen</th><th>Anlegen bei</th><th>Verwendet als</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
			<div class="bp-row-actions"><button type="button" class="bp-secondary" id="folder-plan-add">Ordner hinzufügen</button></div>
			<div class="bp-form-grid">${functionSelects}</div>
			${folderPlanPreviewView()}
			<div class="bp-row-actions"><button type="button" class="bp-secondary" id="folder-plan-reset">Zurücksetzen</button><button type="button" class="bp-secondary" id="folder-plan-preview">Änderungen prüfen</button><button type="button" class="bp-primary" id="folder-plan-apply" ${state.folderPlanPreview?.canApply && state.folderPlanPreview?.changed ? '' : 'disabled'}>Änderung übernehmen</button></div>
			<small>Für sehr viele Fallakten alternativ: <code>${esc(current.command || 'occ bestatter:case-folder-rename')}</code> (Trockenlauf, dann mit Bestätigung).</small></section>`
	}

	function folderPlanPreviewView() {
		const p = state.folderPlanPreview
		if (!p) return ''
		if (!p.changed) return '<p class="bp-muted">Keine Änderung gegenüber dem gespeicherten Ordnerplan.</p>'
		const refs = Object.values(p.references || {}).reduce((sum, value) => sum + Number(value || 0), 0)
		const items = [
			...(p.renames || []).map((item) => `<li><b>„${esc(item.from)}“ → „${esc(item.to)}“</b>: ${Number(item.caseFolders)} Fallordner${(item.templates || []).length ? `, ${item.templates.length} Vorlage(n)` : ''}</li>`),
			...(p.added || []).map((item) => `<li>Neu: „${esc(item.name)}“ (wird in Fallakten bei Bedarf angelegt)</li>`),
			...(p.removed || []).map((item) => `<li>Entfernt: „${esc(item.name)}“ (leere Ordner bleiben in bestehenden Fallakten liegen)</li>`),
			...(p.functionChanges || []).map((item) => `<li>${esc(item.label)}: „${esc(item.from)}“ → „${esc(item.to)}“</li>`),
			...(p.orderChanged ? ['<li>Reihenfolge geändert</li>'] : []),
			...(p.kindsChanged || []).map((item) => `<li>„${esc(item.name)}“ anlegen bei: ${esc((item.kinds || []).length ? item.kinds.map((kind) => ({ STERBEFALL: 'Sterbefall', AUFTRAG: 'Auftrag', VORSORGE: 'Vorsorge' })[kind]).join(', ') : 'allen Vorgangsarten')}</li>`),
		]
		const problems = [
			...(p.blocked || []).map((item) => `<li>„${esc(item.name)}“ kann nicht entfernt werden: ${esc(item.reasons.join('; '))}. Umbenennen ist möglich.</li>`),
			...(p.conflicts || []).map((item) => `<li>„${esc(item.name)}“ gibt es schon in ${Number(item.count)} Fallakte(n) (z. B. ${esc(item.cases.slice(0, 3).join(', '))}). Bitte dort zuerst zusammenführen oder einen anderen Namen wählen.</li>`),
		]
		return `<div class="bp-folder-plan-preview ${problems.length ? 'bp-error' : 'bp-success'}" role="status"><b>Vorschau</b> (${Number(p.casesScanned || 0)} Fallakten geprüft${refs ? `, ${refs} gespeicherte Verweise werden umgestellt` : ''})<ul>${items.join('')}</ul>${problems.length ? `<ul class="bp-folder-plan-problems">${problems.join('')}</ul>` : ''}</div>`
	}

	function bindFolderPlan() {
		const section = document.getElementById('bp-folder-plan'); if (!section) return
		const draft = state.folderPlanDraft
		const invalidate = () => { state.folderPlanPreview = null; const apply = document.getElementById('folder-plan-apply'); if (apply) apply.disabled = true; section.querySelector('.bp-folder-plan-preview')?.remove() }
		section.querySelectorAll('[data-plan-name]').forEach((input) => input.addEventListener('input', () => { draft.plan[Number(input.closest('tr').dataset.planIndex)].name = input.value; invalidate() }))
		section.querySelectorAll('[data-plan-move]').forEach((button) => button.addEventListener('click', () => { const index = Number(button.closest('tr').dataset.planIndex); const target = index + Number(button.dataset.planMove); [draft.plan[index], draft.plan[target]] = [draft.plan[target], draft.plan[index]]; state.folderPlanPreview = null; render() }))
		section.querySelectorAll('[data-plan-remove]').forEach((button) => button.addEventListener('click', () => { draft.plan.splice(Number(button.closest('tr').dataset.planIndex), 1); state.folderPlanPreview = null; render() }))
		section.querySelectorAll('[data-plan-kind]').forEach((input) => input.addEventListener('change', () => { const row = input.closest('tr'); const kinds = [...row.querySelectorAll('[data-plan-kind]:checked')].map((box) => box.dataset.planKind); draft.plan[Number(row.dataset.planIndex)].kinds = kinds.length === 3 ? [] : kinds; invalidate() }))
		section.querySelectorAll('[data-plan-function]').forEach((select) => select.addEventListener('change', () => { draft.functions[select.dataset.planFunction] = select.value; invalidate() }))
		document.getElementById('folder-plan-add')?.addEventListener('click', () => { draft.plan.push({ key: '', name: '' }); state.folderPlanPreview = null; render(); requestAnimationFrame(() => [...section.ownerDocument.querySelectorAll('#bp-folder-plan [data-plan-name]')].at(-1)?.focus()) })
		document.getElementById('folder-plan-reset')?.addEventListener('click', async () => { await loadFolderPlan(); render() })
		const body = () => new URLSearchParams({ plan: JSON.stringify(draft.plan.map((item) => ({ ...(item.key ? { key: item.key } : {}), name: item.name.trim(), kinds: item.kinds || [] }))), functions: JSON.stringify(draft.functions) })
		document.getElementById('folder-plan-preview')?.addEventListener('click', async () => {
			try { state.folderPlanPreview = await api(`${ctx.apiBase}/folder-plan/preview`, { method: 'POST', feedback: false, loadingLabel: 'Fallakten werden geprüft …', body: body() }); render(); requestAnimationFrame(() => document.querySelector('.bp-folder-plan-preview')?.scrollIntoView({ block: 'nearest' })) } catch (error) { notifyError(error.message) }
		})
		document.getElementById('folder-plan-apply')?.addEventListener('click', async () => {
			const p = state.folderPlanPreview; if (!p?.canApply) return
			const folders = (p.renames || []).reduce((sum, item) => sum + Number(item.caseFolders || 0), 0)
			if (!await ctx.confirmAction(`Ordnerplan übernehmen?${folders ? ` ${folders} Ordner in vorhandenen Fallakten werden umbenannt.` : ''} Während der Umstellung (in der Regel wenige Sekunden) können keine neuen Unterordner angelegt werden.`, { title: 'Ordnerplan übernehmen', confirmLabel: 'Übernehmen' })) return
			try {
				const result = await api(`${ctx.apiBase}/folder-plan`, { method: 'PUT', feedback: false, loadingLabel: 'Ordner werden umbenannt …', body: body() })
				state.installationSettings = result.settings; await loadFolderPlan()
				notifySuccess(`Ordnerplan übernommen${result.renamedFolders ? ` – ${result.renamedFolders} Ordner umbenannt` : ''}.`); render()
			} catch (error) { notifyError(error.message) }
		})
	}

	function bindInstallationSettings() {
		const form = document.getElementById('installation-settings')
		if (!form) return
		const status = () => document.getElementById('installation-settings-state')
		const markUnsaved = () => { const el = status(); if (el) { el.textContent = 'Ungespeicherte Änderungen – „Installationsparameter speichern“ klicken.'; el.dataset.state = 'warning' } }
		form.addEventListener('input', markUnsaved)
		// 0.92.2: vorgeschlagene Gruppen-ID (umbenannte Gruppe, andere Schreibweise) ins Feld übernehmen – gespeichert wird erst mit dem Knopf.
		form.querySelectorAll('.bp-group-suggest').forEach((button) => button.addEventListener('click', () => {
			const input = form.elements[button.dataset.field]
			if (!input) return
			const from = button.dataset.from, to = button.dataset.to
			if (button.dataset.field === 'adminGroups') {
				const names = String(input.value || '').split(',').map((v) => v.trim()).filter(Boolean)
				input.value = [...new Set(names.map((name) => (name === from ? to : name)))].join(', ')
			} else {
				input.value = to
			}
			button.closest('.bp-group-check')?.remove()
			input.focus()
			markUnsaved()
		}))
		form.addEventListener('submit', async (event) => {
			event.preventDefault()
			const values = Object.fromEntries(new FormData(form))
			values.adminGroups = String(values.adminGroups || '').split(',').map((v) => v.trim()).filter(Boolean)
			values.roleGroups = {}
			for (const key of Object.keys(values).filter((k) => k.startsWith('role_'))) { values.roleGroups[key.slice(5)] = String(values[key] || '').trim(); delete values[key] }
			if (state.processAdmin) state.processAdmin = null
			try {
				state.installationSettings = await api(installationSettingsUrl(), { method: 'PUT', feedback: false, body: new URLSearchParams({ settings: JSON.stringify(values) }) })
			} catch (error) {
				const el = status(); if (el) { el.textContent = error.message; el.dataset.state = 'error' }
				return
			}
			// 0.92.2: Systemprüfung gleich neu ausführen, damit die Meldung zum gespeicherten Stand passt.
			let refreshed = true
			try { await loadSystemCheck() } catch { refreshed = false }
			render()
			const el = status()
			if (el) { el.textContent = refreshed ? 'Gespeichert. Systemprüfung aktualisiert.' : 'Gespeichert. Systemprüfung bitte erneut starten.'; el.dataset.state = 'saved' }
			const section = document.getElementById('bp-installation-settings')
			if (section) requestAnimationFrame(() => section.scrollIntoView({ block: 'start' }))
		})
	}

	function operationsReadinessView() {
		const policy=state.retentionPolicy||{}; const preview=state.retentionPreview||{count:0,cases:[]}; const audit=state.auditIntegrity||{}
		return `<section class="bp-panel"><div class="bp-panel-head"><div><h3>Datenschutz und Betriebsverfahren</h3><p class="bp-muted">Aufbewahrungsprüfung, Fall-Export, Audit-Integrität und Wiederherstellungsverfahren.</p></div><span class="bp-status ${audit.status==='OK'?'ready':''}">Audit: ${esc(({OK:'in Ordnung',WARN:'Hinweis',ERROR:'Fehler'})[audit.status]||'nicht geprüft')}</span></div><form id="retention-policy" class="bp-form-grid"><label class="bp-inline-check"><input type="checkbox" name="enabled" ${policy.enabled?'checked':''}> Aufbewahrungsprüfung aktivieren</label><label><span>Regelfrist nach Abschluss</span><input type="number" name="years" min="1" max="30" value="${Number(policy.years||10)}"><small>Jahre; rechtlich durch den Betreiber festzulegen.</small></label><label><span>Vorsorge-Beratung ohne Vertrag</span><input type="number" name="precareConsultationYears" min="1" max="10" value="${Number(policy.precareConsultationYears||2)}"><small>Jahre nach der letzten Änderung. Aktive Vorsorgen sind nie im Löschvorschlag.</small></label><label><span>Aktion nach Fristablauf</span><select name="mode"><option value="ANONYMIZE" ${policy.mode==='ANONYMIZE'?'selected':''}>Anonymisieren</option><option value="DELETE" ${policy.mode==='DELETE'?'selected':''}>Vollständig löschen</option></select></label>${recordCleanupFields(policy.records)}<div class="bp-row-actions"><button class="bp-primary">Richtlinie speichern</button></div></form>${(policy.notices||[]).length?`<aside class="bp-compliance-note bp-retention-notices" role="note"><b>Hinweis:</b><ul>${policy.notices.map((notice)=>`<li>${esc(notice)}</li>`).join('')}</ul></aside>`:''}<aside class="bp-compliance-note"><b>Sicherheitsprinzip:</b> Der Hintergrundjob ermittelt nur fällige Fälle. Eine Verarbeitung erfolgt ausschließlich per OCC mit Bestätigungscode und nach geprüftem Backup.</aside><div class="bp-report-grid"><article><p class="bp-eyebrow">Fällige Fälle</p><strong>${Number(preview.count||0)}</strong><p>Ohne gesetzte Aufbewahrungssperre. Vorschau verändert keine Daten.${(preview.cases||[]).some((item)=>item.kind==='VORSORGE')?` Davon ${(preview.cases||[]).filter((item)=>item.reason==='PRECARE_CONSULTATION').length} Vorsorge-Beratung(en) ohne Vertrag und ${(preview.cases||[]).filter((item)=>item.reason==='PRECARE_ENDED').length} beendete Vorsorge(n).`:''}${Number(preview.excludedActivePrecare||0)?` ${Number(preview.excludedActivePrecare)} aktive Vorsorge(n) ausgenommen.`:''}${(preview.cases||[]).some((item)=>(item.notices||[]).length)?` ${(preview.cases||[]).filter((item)=>(item.notices||[]).length).length} davon mit Hinweisen zur Aufbewahrung (siehe occ bestatter:retention).`:''}</p></article>${recordCleanupCards(preview.records)}<article><p class="bp-eyebrow">Audit-Verkettung</p><strong>${Number(audit.checked||0)}</strong><p>${audit.status==='OK'?'Geprüfte Einträge ohne erkannten Kettenbruch.':esc(audit.message||`${(audit.brokenIds||[]).length} Auffälligkeiten prüfen.`)}${audit.status==='WARN'?' Zwei Vorgänge haben gleichzeitig geschrieben; der Inhalt ist unverändert (Handbuch, Kapitel Administration → Systemprüfung).':''}</p></article><article><p class="bp-eyebrow">Betrieb</p><strong>OCC</strong><p><code>bestatter:backup</code>, <code>bestatter:restore</code> und <code>bestatter:retention</code>. Details im Betriebshandbuch.</p></article></div></section>`
	}

	// 0.92.14: Termine und Aufgaben – Kalender aufräumen (Hintergrundjob) und eigene Löschfristen (per occ, RecordCleanupService).
	function recordCleanupFields(records) {
		if (!records) return ''
		return `<h4 class="bp-form-subhead">Termine und Aufgaben</h4><label class="bp-inline-check"><input type="checkbox" name="calendarArchiveEnabled" ${records.calendarArchiveEnabled ? 'checked' : ''}> Kalender aufräumen</label><label><span>Aus den Kalendern nehmen nach</span><input type="number" name="calendarArchiveMonths" min="1" max="60" value="${Number(records.calendarArchiveMonths || 6)}"><small>Monaten nach Fallabschluss: erledigte Termine und Aufgaben verschwinden aus den Nextcloud-Kalendern und Aufgabenlisten, auch die Kopien. In der Fallakte bleiben sie. Läuft täglich automatisch.</small></label><label><span>Termine und Aufgaben abgeschlossener Fälle löschen nach</span><input type="number" name="recordRetentionYears" min="0" max="30" value="${Number(records.recordRetentionYears || 0)}"><small>Jahren nach Fallabschluss; 0 = erst mit dem Fall (Regelfrist). Nicht bei Legal Hold und Vorsorgen.</small></label><label><span>Erledigte Einträge ohne Fallbezug löschen nach</span><input type="number" name="caselessRecordYears" min="0" max="10" value="${Number(records.caselessRecordYears ?? 1)}"><small>Jahren nach Datum bzw. letzter Änderung; 0 = nie. Gilt für erledigte Aufgaben und bestätigte, abgesagte oder erledigte Termine.</small></label>`
	}

	function recordCleanupCards(records) {
		if (!records) return ''
		const archive = records.calendarArchive || {}
		const deletion = records.deletion || {}
		const last = archive.lastRun
		const lastText = last?.runAt ? ` Zuletzt ${esc(new Date(last.runAt).toLocaleString('de-DE'))}: ${Number(last.archived || 0)} herausgenommen${Number(last.errors || 0) ? `, ${Number(last.errors)} mit Fehler (nächster Lauf versucht es erneut)` : ''}.` : ' Noch kein Lauf.'
		return `<article><p class="bp-eyebrow">Kalender aufräumen</p><strong>${Number(archive.count || 0)}</strong><p>${archive.enabled ? `Termine und Aufgaben aus ${Number(archive.cases || 0)} Fällen, abgeschlossen bis ${esc(formatDayDe(archive.cutoff))}, verlassen beim nächsten täglichen Lauf die Kalender; in der Fallakte bleiben sie.` : 'Ausgeschaltet: Die Einträge bleiben in den Kalendern.'}${lastText}</p></article><article><p class="bp-eyebrow">Termine und Aufgaben löschen</p><strong>${Number(deletion.count || 0)}</strong><p>${Number(deletion.caseRecordCount || 0)} aus ${(deletion.cases || []).length} abgeschlossenen Fällen, ${Number(deletion.caselessCount || 0)} erledigte ohne Fallbezug. Vorschau; gelöscht wird nur mit <code>bestatter:retention</code> bei eingeschalteter Aufbewahrungsprüfung.</p></article>`
	}

	function formatDayDe(value) {
		const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''))
		return match ? `${match[3]}.${match[2]}.${match[1]}` : '–'
	}

	function bindRetentionPolicy(){const form=document.getElementById('retention-policy');if(!form)return;form.addEventListener('submit',async(event)=>{event.preventDefault();const settings={enabled:form.elements.enabled.checked,years:Number(form.elements.years.value),precareConsultationYears:Number(form.elements.precareConsultationYears?.value||2),mode:form.elements.mode.value};if(form.elements.calendarArchiveMonths)settings.records={calendarArchiveEnabled:form.elements.calendarArchiveEnabled.checked,calendarArchiveMonths:Number(form.elements.calendarArchiveMonths.value),recordRetentionYears:Number(form.elements.recordRetentionYears.value),caselessRecordYears:Number(form.elements.caselessRecordYears.value)};try{state.retentionPolicy=await api(retentionUrl(),{method:'PUT',feedback:false,body:new URLSearchParams({settings:JSON.stringify(settings)})});state.retentionPreview=await api(`${retentionUrl()}/preview`,{feedback:false});notifySuccess('Aufbewahrungsrichtlinie gespeichert. Es wurden keine Falldaten verändert.');render()}catch(error){notifyError(error.message)}})}

	function systemCheckView() {
		const report = state.systemCheck
		if (!report) return '<section class="bp-panel"><p class="bp-empty">Die Systemprüfung wurde noch nicht ausgeführt.</p><button class="bp-primary" id="run-system-check">Systemprüfung starten</button></section>'
		const statusLabels = { OK: 'In Ordnung', WARN: 'Hinweis', ERROR: 'Fehler' }
		const checks = (report.checks || []).map((check) => {
			const details = (check.details || []).length ? `<details class="bp-system-details"><summary>Technische Details anzeigen</summary><ul>${check.details.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></details>` : ''
			// 0.92.2: „Systemprüfung öffnen“ zeigt hier auf die Seite selbst und hätte nichts bewirkt – solche Knöpfe entfallen.
			const selfLink = check.action?.view === 'administration' && (check.action.tab || 'system') === 'system' && !check.action.anchor
			const action = check.action?.view && !selfLink ? `<button type="button" class="bp-secondary bp-system-action" data-system-view="${esc(check.action.view)}" data-system-tab="${esc(check.action.tab || '')}" data-system-anchor="${esc(check.action.anchor || '')}" data-system-field="${esc(check.action.field || '')}">${esc(check.action.label || 'Bereich öffnen')}</button>` : ''
			// 0.93.1: mitgelieferte Vorlagenänderung nur auf ausdrückliche Anforderung übernehmen.
			const updateActions = (check.actions || []).map((item) => item.type === 'template-update' ? `<button type="button" class="bp-secondary bp-template-update-apply" data-template-update-file="${esc(item.file || '')}" data-template-update-confirm="${esc(item.confirm || '')}">${esc(item.label || 'Änderung übernehmen')}</button>` : '').join('')
			return `<article class="bp-system-check status-${esc(check.status).toLowerCase()}"><span class="bp-system-check-icon" aria-hidden="true">${check.status === 'OK' ? '✓' : (check.status === 'WARN' ? '!' : '×')}</span><div><h3>${esc(check.label)}</h3><p>${esc(check.message)}</p>${check.hint ? `<p class="bp-system-check-hint"><b>Einordnung:</b> ${esc(check.hint)}</p>` : ''}${details}${action}${updateActions}</div><strong>${esc(statusLabels[check.status] || check.status)}</strong></article>`
		}).join('')
		return `<section class="bp-panel bp-system-report"><div class="bp-panel-head"><div><h3>Abnahme- und Systemprüfung</h3><p class="bp-muted">Rein lesende Prüfung für Version ${esc(report.version)} · Stand ${new Date(report.generatedAt).toLocaleString('de-DE')}.</p></div><button class="bp-primary" id="run-system-check">Erneut prüfen</button></div><div class="bp-system-summary status-${esc(report.overall).toLowerCase()}"><b>Gesamtergebnis: ${esc(statusLabels[report.overall] || report.overall)}</b><span>${Number(report.summary?.ok || 0)} in Ordnung · ${Number(report.summary?.warnings || 0)} Hinweise · ${Number(report.summary?.errors || 0)} Fehler</span></div><div class="bp-system-checks">${checks}</div><p class="bp-muted">Die Prüfung versendet keine E-Mails und verändert keine Fall-, Aufgaben- oder Termindaten.</p></section>`
	}

	function bindSystemCheck() {
		bindInstallationSettings()
		bindFolderPlan()
		bindStorageSettings()
		bindRetentionPolicy()
		document.getElementById('run-system-check')?.addEventListener('click', async () => {
			try { await loadSystemCheck(); render() }
			catch (error) { ctx.notifyError(error.message) }
		})
		root.querySelectorAll('.bp-system-action').forEach((button) => button.addEventListener('click', async () => {
			const view = button.dataset.systemView
			const tab = button.dataset.systemTab
			// 0.92.0: Ziele unter Stammdaten (z. B. Ressourcen, Niederlassungen)
			if (view === 'master-data' && ctx.openMasterData) { await ctx.openMasterData(tab || 'branches'); return }
			if (view === 'administration') {
				state.view = 'administration'; state.administrationTab = tab || 'system'
				if (tab === 'branches') state.branches = await api(`${ctx.apiBase}/branches`)
				if (tab === 'paperless' && ctx.loadPaperlessConfiguration) await ctx.loadPaperlessConfiguration()
			} else if (view === 'customizing') {
				state.view = 'customizing'; state.customizingTab = tab || 'documents'
				if (tab === 'documents') [state.documentTemplates, state.documentTemplateOptions] = await Promise.all([api(`${ctx.apiBase}/document-templates`), api(`${ctx.apiBase}/document-template-options`)])
				if (tab === 'processes' && ctx.loadProcessAdmin) await ctx.loadProcessAdmin()
				if (tab === 'document-kinds' && ctx.loadDocumentKinds) await ctx.loadDocumentKinds()
				// 0.90.3: Terminplanung mit deaktivierten Einträgen (Customizing) und den aktiven für die Formulare
				if (tab === 'scheduling') [state.schedulingAdmin, state.scheduling] = await Promise.all([api(`${ctx.apiBase}/scheduling?all=1`), api(`${ctx.apiBase}/scheduling`)])
			} else if (view === 'task') {
				state.view = 'task'; state.records.task = await api(`${ctx.apiBase}/records/task`)
			} else if (view === 'cases') {
				state.view = 'cases'
			}
			render()
			// 0.70.4: Ziel auf derselben Seite (z. B. „Fallablage öffnen“ in der Systemprüfung) anspringen statt scheinbar nichts zu tun.
			const anchor = button.dataset.systemAnchor
			const target = anchor ? document.getElementById(anchor) : null
			if (target) { requestAnimationFrame(() => target.scrollIntoView({ block: 'start' })); target.classList.add('bp-highlight'); setTimeout(() => target.classList.remove('bp-highlight'), 1600) }
			// 0.92.2: betroffenes Feld (z. B. „Administrationsgruppen“) gleich mit Cursor anbieten.
			const field = button.dataset.systemField
			const input = target && field ? target.querySelector(`[name="${field.replace(/[^A-Za-z0-9_-]/g, '')}"]`) : null
			if (input) requestAnimationFrame(() => { input.scrollIntoView({ block: 'center' }); input.focus({ preventScroll: true }); input.select?.() })
		}))
		root.querySelectorAll('.bp-template-update-apply').forEach((button) => button.addEventListener('click', async () => {
			const file = button.dataset.templateUpdateFile
			if (!file) return
			if (!await confirmAction(button.dataset.templateUpdateConfirm || 'Vorlagendefinition auf die mitgelieferte Fassung setzen?', { title: 'Vorlagenänderung übernehmen', confirmLabel: 'Übernehmen' })) return
			button.disabled = true
			try {
				const result = await api(templateUpdateApplyUrl(file), { method: 'POST', feedback: false, loadingLabel: 'Vorlagendefinition wird übernommen …' })
				notifySuccess(result.message || 'Vorlagendefinition wurde übernommen.')
				await loadSystemCheck()
				render()
			} catch (error) {
				notifyError(error.message)
				button.disabled = false
			}
		}))
	}

	function branchesView() {
		const profiles = state.countryProfiles || []
		const profileOptions = (selected) => profiles.map((profile) => `<option value="${esc(profile.countryCode)}" ${profile.countryCode === selected ? 'selected' : ''} ${profile.ready ? '' : 'disabled'}>${esc(profile.countryCode)} – ${esc(profile.name)}${profile.ready ? '' : ' (vorbereitet)'}</option>`).join('')
		// 0.92.15: Bundesland je Länderprofil – Pflicht in Österreich, optional in Deutschland (Länderfassungen der Behördenvorlagen).
		const statesOf = (code) => profiles.find((profile) => profile.countryCode === code)?.federalStates || []
		const stateOptions = (code, selected) => `<option value="">${code === 'AT' ? 'Bundesland wählen' : 'Kein Bundesland (bundesweite Vorlagen)'}</option>${statesOf(code).map((item) => `<option value="${esc(item.key)}" ${item.key === selected ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}`
		const profileCards = profiles.filter((profile) => profile.ready).map((profile) => `<article class="bp-country-profile" data-country-profile="${esc(profile.countryCode)}"><header><div><b>${esc(profile.countryCode)} – ${esc(profile.name)}</b><small>Gemeinsamer Katalog; diese Sätze erweitern die installationsweit zulässige Auswahl.</small></div><span>${profile.templateNamespace === 'AT' ? 'Regionalvorlagen erforderlich' : 'Basisprofil'}</span></header><div class="bp-form-grid"><label><span>Zulässige Mehrwertsteuersätze</span><input name="vatRates" value="${esc((profile.vatRates || []).join(', '))}"><small>Kommagetrennt, z. B. 0, 10, 13, 20.</small></label><label><span>Standard-Rechnungsprofil</span><select name="invoiceProfile">${[['ZUGFERD','ZUGFeRD'],['XRECHNUNG','XRechnung'],['NONE','Keine E-Rechnung']].map(([value,label]) => `<option value="${value}" ${profile.invoiceProfile === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label><span>Standard-Zahlungs-QR</span><select name="paymentQrStandard"><option value="EPC069-12" ${profile.paymentQrStandard === 'EPC069-12' ? 'selected' : ''}>EPC-SEPA-Zahlcode</option><option value="NONE" ${profile.paymentQrStandard === 'NONE' ? 'selected' : ''}>Kein Zahlungs-QR</option></select></label></div><button type="button" class="bp-secondary save-country-profile">Länderprofil speichern</button><p class="bp-card-state" aria-live="polite"></p></article>`).join('')
		const bankFields = (entry) => `<h4>Bank- und Unternehmensdaten</h4><div class="bp-form-grid"><label><span>Kontoinhaber</span><input name="accountHolder" value="${esc(entry.accountHolder)}"></label><label><span>Bank</span><input name="bankName" value="${esc(entry.bankName)}"></label><label><span>IBAN</span><input name="iban" value="${esc(entry.iban)}" autocomplete="off"></label><label><span>BIC</span><input name="bic" value="${esc(entry.bic)}" autocomplete="off"></label><label><span>Zahlungsziel (Tage)</span><input name="paymentTermDays" type="number" min="0" max="365" value="${Number(entry.paymentTermDays ?? 14)}"></label><label><span>Gläubiger-ID</span><input name="creditorId" value="${esc(entry.creditorId)}"></label><label><span>USt-IdNr.</span><input name="vatId" value="${esc(entry.vatId)}"></label><label><span>Steuernummer</span><input name="taxNumber" value="${esc(entry.taxNumber)}"></label><label><span>Registergericht</span><input name="registerCourt" value="${esc(entry.registerCourt)}"></label><label><span>Registernummer</span><input name="registerNumber" value="${esc(entry.registerNumber)}"></label><label><span>Geschäftsführung</span><input name="managingDirectors" value="${esc(entry.managingDirectors)}"></label><label><span>E-Rechnungs-Adresse</span><input name="electronicAddress" value="${esc(entry.electronicAddress)}"></label></div><div class="bp-row-actions bp-bank-save"></div>`
		const cards = state.branches.map((entry) => `<article class="bp-checklist-editor bp-branch-card" data-branch-id="${entry.id}"><header class="bp-branch-card-head"><h4>${esc(entry.name || 'Neue Niederlassung')}</h4><button type="button" class="bp-primary save-branch" data-id="${entry.id}">Niederlassung speichern</button></header><div class="bp-form-grid"><label><span>Niederlassungsschlüssel</span><input name="key" value="${esc(entry.key)}" pattern="[A-Za-z0-9_\\-]+" required><small>Nur Buchstaben, Ziffern, _ und -; keine Leerzeichen.</small></label><label><span>Name</span><input name="name" value="${esc(entry.name)}" required></label><label><span>Kennung in Fallnummern</span><input name="numberCode" value="${esc(entry.numberCode || '')}" maxlength="5" pattern="[A-Za-z0-9]{1,5}" placeholder="${esc(entry.numberCodeEffective || 'z. B. HB')}"><small>1 bis 5 Großbuchstaben oder Ziffern, z. B. HB oder 01. Leer: ${entry.numberCodeEffective ? `Schlüssel ${esc(entry.numberCodeEffective)}` : 'keine Kennung'}. Wirkt in Fallnummern, wenn sie die Niederlassung enthalten (unten), und in Rechnungsnummern über den Baustein {KENNUNG} (Administration → Rechnungswesen).</small></label><label><span>Länderprofil</span><select name="countryCode">${profileOptions(entry.countryCode || 'DE')}</select><small>Steuert Steuer-, Rechnungs-, Zahlungs- und Vorlagenlogik.</small></label><label class="bp-federal-state ${statesOf(entry.countryCode || 'DE').length ? '' : 'bp-hidden'}"><span>Bundesland</span><select name="federalState">${stateOptions(entry.countryCode || 'DE', entry.federalState || '')}</select><small class="bp-federal-state-hint">${(entry.countryCode || 'DE') === 'AT' ? 'Pflicht in Österreich; wählt die regionalen Vorlagen.' : 'Optional. Ist ein Bundesland gewählt, nehmen Behördenvorlagen zuerst die Landesfassung (Vorlagenordner DE/Kürzel, z. B. DE/HB), sonst die bundesweite Fassung.'}</small></label><label><span>Land im Anschriftentext</span><input name="country" value="${esc(entry.country || 'Deutschland')}"></label><label><span>Rechnungsprofil</span><select name="invoiceProfile">${[['ZUGFERD','ZUGFeRD'],['XRECHNUNG','XRechnung'],['NONE','Keine E-Rechnung']].map(([value,label]) => `<option value="${value}" ${entry.invoiceProfile === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label><span>Zahlungs-QR</span><select name="paymentQrStandard"><option value="EPC069-12" ${entry.paymentQrStandard !== 'NONE' ? 'selected' : ''}>EPC-SEPA-Zahlcode</option><option value="NONE" ${entry.paymentQrStandard === 'NONE' ? 'selected' : ''}>Kein Zahlungs-QR</option></select></label><label><span>Straße und Hausnummer</span><input name="street" value="${esc(entry.street)}"></label><label><span>Postleitzahl</span><input name="postalCode" value="${esc(entry.postalCode)}"></label><label><span>Ort</span><input name="city" value="${esc(entry.city)}"></label><label><span>Telefon</span><input name="phone" value="${esc(entry.phone)}"></label><label><span>E-Mail</span><input name="email" type="email" value="${esc(entry.email)}"></label></div>${ctx.branchLogoBlock(entry)}${bankFields(entry)}<fieldset class="bp-member-picker"><legend>Mitarbeiter aus der Gruppe Bestatter</legend>${state.team.members.map((member) => `<label class="bp-inline-check"><input type="checkbox" name="memberUids" value="${esc(member.uid)}" ${(entry.memberUids || []).includes(member.uid) ? 'checked' : ''}> <span>${esc(member.displayName || member.uid)} <small>${esc(member.uid)}</small></span></label>`).join('') || '<p class="bp-muted">Keine Mitglieder der Gruppe Bestatter gefunden.</p>'}</fieldset><label class="bp-inline-check"><input name="active" type="checkbox" ${entry.active ? 'checked' : ''}> Aktiv</label><p class="bp-card-state" aria-live="polite"></p><div class="bp-row-actions"><button type="button" class="bp-primary save-branch" data-id="${entry.id}">Niederlassung speichern</button><button type="button" class="bp-danger delete-branch" data-id="${entry.id}">Löschen</button><small class="bp-muted">Speichert alle Angaben dieser Niederlassung – auch Kennung, Bank- und Unternehmensdaten sowie die Mitarbeiterzuordnung.</small></div></article>`).join('')
		return `<section class="bp-panel bp-config-admin"><div class="bp-panel-head"><div><h3>Länderprofile</h3><p class="bp-muted">Zentrale Regeln für den gemeinsamen Leistungskatalog. Schweiz und Frankreich bleiben sichtbar vorbereitet, sind aber noch nicht freigegeben.</p></div></div><div class="bp-country-profile-grid">${profileCards}</div></section><section class="bp-panel bp-config-admin"><div class="bp-panel-head"><div><h3>Niederlassungen</h3><p class="bp-muted">Adresse, Kennung, Bank- und Unternehmensdaten, Mitarbeiterzuordnung und verbindliches Länderprofil je Niederlassung. Änderungen gelten erst nach „Niederlassung speichern“.</p></div><button class="bp-primary" id="new-branch">+ Niederlassung</button></div><div class="bp-admin-list">${cards || '<p class="bp-empty">Noch keine Niederlassung angelegt.</p>'}</div></section>${caseNumberSettingsView()}`
	}

	// 0.90.2: Aufbau der Fallnummern, wahlweise mit Kennung der Niederlassung (wie die Rechnungsnummer einstellbar).
	function caseNumberSettingsView() {
		const view = state.caseNumberSettings
		if (!view) return `<section class="bp-panel bp-config-admin" id="case-number-settings" data-loading="1"><div class="bp-panel-head"><div><h3>Fallnummern</h3><p class="bp-muted">Einstellungen werden geladen …</p></div></div></section>`
		const settings = view.settings || {}
		const option = (entries, selected) => Object.entries(entries || {}).map(([key, label]) => `<option value="${esc(key)}" ${key === selected ? 'selected' : ''}>${esc(label)}</option>`).join('')
		const codes = (view.branches || []).filter((entry) => entry.active).map((entry) => `<li><b>${esc(entry.effectiveCode || '–')}</b> ${esc(entry.name)}${entry.numberCode ? '' : entry.effectiveCode ? ' <small>(Niederlassungsschlüssel)</small>' : ' <small>(Kennung fehlt)</small>'}</li>`).join('')
		const problems = (view.problems || []).map((text) => `<li>${esc(text)}</li>`).join('')
		const preview = view.preview || {}
		return `<section class="bp-panel bp-config-admin" id="case-number-settings"><div class="bp-panel-head"><div><h3>Fallnummern</h3><p class="bp-muted">Aufbau der Nummern von Sterbefällen, Aufträgen und Vorsorgen. Ohne Niederlassung bleibt alles wie bisher.</p></div></div><div class="bp-form-grid"><label><span>Aufbau der Fallnummer</span><select name="layout">${option(view.layouts, settings.layout)}</select><small>Aufträge und Vorsorgen behalten ihr A- bzw. V- vorn, z. B. A-HB-2026-0001.</small></label><label><span>Zählweise der Fallnummer</span><select name="scope" ${settings.layout === 'YEAR_SEQ' ? 'disabled' : ''}>${option(view.scopes, settings.scope)}</select><small>Je Niederlassung: jede Kennung zählt ab 0001; gemeinsam: eine Folge für alle.</small></label></div><p><b>Vorschau:</b> <code data-case-number-preview>${esc([preview.STERBEFALL, preview.AUFTRAG, preview.VORSORGE].filter(Boolean).join(' · '))}</code></p>${codes ? `<h4>Kennungen der aktiven Niederlassungen</h4><ul class="bp-case-number-codes">${codes}</ul>` : ''}${problems ? `<div class="bp-warning"><b>Noch nicht nutzbar:</b><ul>${problems}</ul></div>` : ''}<p class="bp-muted">Vergebene Nummern ändern sich nicht. Neue Fälle erhalten die Nummer nach dem eingestellten Aufbau; wechselt ein Fall später die Niederlassung, behält er seine Nummer.</p><p class="bp-card-state" aria-live="polite"></p><button class="bp-primary" id="save-case-number-settings">Fallnummern speichern</button></section>`
	}

	// 0.92.1: Rechnungsnummer wie die Fallnummer wahlweise mit Schlüssel ({BRANCH}) oder Kennung ({KENNUNG}) der Niederlassung.
	function invoiceSettingsView() {
		const s = state.invoiceSettings
		const example = { key: 'STAMMHAUS', code: 'HB', name: '', ...(s.previewBranch || {}) }
		const problems = s.problems || []
		return `<section class="bp-panel bp-config-admin"><div class="bp-panel-head"><div><h3>Rechnungswesen</h3><p class="bp-muted">Nummernkreis, E-Rechnung und Zahlungs-QR zentral konfigurieren.</p></div></div><div class="bp-form-grid" id="invoice-settings"><label><span>Rechnungspräfix</span><input name="prefix" value="${esc(s.prefix)}"><small>Zum Beispiel RE für Rechnung.</small></label><label><span>Präfix Storno und Gutschrift</span><input name="correctionPrefix" value="${esc(s.correctionPrefix || 'GS')}"><small>Eigener fortlaufender Nummernkreis, z. B. ${esc(s.correctionPreview || 'GS-2026-000001')}. Hinweis: Umsatzsteuerlich meint „Gutschrift“ die Abrechnung durch den Leistungsempfänger; wer Verwechslungen vermeiden will, wählt z. B. ST (Storno) oder RK (Rechnungskorrektur). Gleiches Präfix wie Rechnungen = gemeinsamer Nummernkreis.</small></label><label><span>Aufbau der Rechnungsnummer</span><input name="pattern" value="${esc(s.pattern)}" spellcheck="false" autocomplete="off"><small>Bausteine frei kombinieren; ein Klick auf einen Baustein unten fügt ihn an der Schreibmarke ein. {SEQ} ist Pflicht.</small></label><label><span>Länge der laufenden Nummer</span><input name="sequenceLength" type="number" min="3" max="12" value="${Number(s.sequenceLength)}"><small>Beispiel: 6 Stellen ergeben 000001.</small></label><label><span>Zählweise</span><select name="sequenceScope"><option value="YEAR_GLOBAL" ${s.sequenceScope === 'YEAR_GLOBAL' ? 'selected' : ''}>Jährlich, über alle Niederlassungen</option><option value="YEAR_BRANCH" ${s.sequenceScope === 'YEAR_BRANCH' ? 'selected' : ''}>Jährlich je Niederlassung</option><option value="GLOBAL" ${s.sequenceScope === 'GLOBAL' ? 'selected' : ''}>Fortlaufend ohne Jahreswechsel</option></select></label></div><div class="bp-token-help"><h4>Bausteine für die Rechnungsnummer</h4><p class="bp-muted">Technische Schreibweise: jeweils genau ein Paar geschweifter Klammern.</p><dl><div><dt><code>{PREFIX}</code></dt><dd>Das oben eingestellte Rechnungspräfix, z. B. <b>RE</b>.</dd></div><div><dt><code>{YYYY}</code></dt><dd>Das Rechnungsjahr mit vier Stellen, z. B. <b>2026</b>.</dd></div><div><dt><code>{YY}</code></dt><dd>Das Rechnungsjahr mit zwei Stellen, z. B. <b>26</b>.</dd></div><div><dt><code>{SEQ}</code></dt><dd>Die fortlaufende Rechnungsnummer in der eingestellten Länge, z. B. <b>000001</b>.</dd></div><div><dt><code>{CASE}</code></dt><dd>Die Nummer des zugehörigen Sterbefalls, z. B. <b>2026-0006</b>.</dd></div><div><dt><code>{BRANCH}</code></dt><dd>Der Niederlassungsschlüssel des Falls, z. B. <b>${esc(example.key)}</b>.</dd></div><div><dt><code>{KENNUNG}</code></dt><dd>Die Kennung der Niederlassung des Falls (Stammdaten → Niederlassungen, Feld „Kennung in Fallnummern“), z. B. <b>${esc(example.code)}</b>. Ohne Kennung steht dort der Niederlassungsschlüssel.</dd></div></dl><div class="bp-token-buttons" role="group" aria-label="Baustein einfügen"><span class="bp-muted">Einfügen:</span>${INVOICE_NUMBER_TOKENS.map((token) => `<button type="button" class="bp-secondary" data-invoice-token="${token}">${token}</button>`).join('')}</div><div class="bp-token-buttons" role="group" aria-label="Beispiele übernehmen"><span class="bp-muted">Beispiele:</span>${INVOICE_NUMBER_EXAMPLES.map(([pattern, label]) => `<button type="button" class="bp-secondary" data-invoice-pattern="${pattern}" title="${esc(label)}">${pattern}</button>`).join('')}</div><p class="bp-muted">Empfohlener Aufbau: <code>{PREFIX}-{YYYY}-{SEQ}</code> → <b>RE-2026-000001</b>. Die Fallnummer wird zusätzlich als eigene Referenz auf der Rechnung ausgegeben.</p></div><p><b>Aktuelle Vorschau:</b> <code data-invoice-number-preview data-branch-key="${esc(example.key)}" data-branch-code="${esc(example.code)}">${esc(s.preview)}</code> <span class="bp-muted">Rechnung · Storno/Gutschrift: <code data-invoice-correction-preview>${esc(s.correctionPreview || '')}</code>${example.name ? ` · Beispiel: Niederlassung ${esc(example.name)}, Fall 2026-0006` : ''}</span></p>${problems.length ? `<div class="bp-warning" data-invoice-number-problems><b>Hinweis zu {KENNUNG}:</b><ul>${problems.map((problem) => `<li>${esc(problem)}</li>`).join('')}</ul></div>` : ''}<div class="bp-inline-options"><label class="bp-inline-check"><input name="caseReference" type="checkbox" ${s.caseReference ? 'checked' : ''}> Fallnummer als separate Referenz ausgeben</label><label class="bp-inline-check"><input name="zugferdEnabled" type="checkbox" ${s.zugferdEnabled ? 'checked' : ''}> ZUGFeRD 2.5.2 / EN16931</label><label class="bp-inline-check"><input name="xrechnungEnabled" type="checkbox" ${s.xrechnungEnabled ? 'checked' : ''}> XRechnung 3.0.x als CII-XML ausgeben</label><label class="bp-inline-check"><input name="normativeValidationRequired" type="checkbox" ${s.normativeValidationRequired ? 'checked' : ''}> Normative Prüfung vor Ausgabe zwingend verlangen</label><label class="bp-inline-check"><input name="qrEnabled" type="checkbox" ${s.qrEnabled ? 'checked' : ''}> EPC-SEPA-Zahlcode</label></div><aside class="bp-compliance-note"><h4>ZUGFeRD-Ausgabe und Prüfstufen</h4><p><b>Einbettung:</b> Die App bettet die E-Rechnung als <code>factur-x.xml</code> in das Rechnungs-PDF ein; der sichtbare Inhalt bleibt unverändert. Als PDF/A-3 gekennzeichnet wird das PDF, wenn die PDF-Konvertierung PDF/A liefert (EuroOffice wird dafür automatisch angefragt).</p><p><b>Intern geprüft:</b> XML-Aufbau, Pflichtangaben, Steuerkennung, Rechensummen und Steuergruppen. Das findet typische Erfassungsfehler, ist aber keine verbindliche Konformitätsaussage.</p><p><b>Normativ validiert:</b> Ein eingerichteter Mustang-Validator prüft das fertige PDF gegen die offiziellen EN16931-Regeln und PDF/A-3. Nur nach diesem Prüflauf vergibt die App diesen Status und legt einen Prüfbericht ab.</p></aside><p class="bp-card-state" aria-live="polite"></p><button class="bp-primary" id="save-invoice-settings">Rechnungseinstellungen speichern</button></section>`
	}

	async function loadCommercial() {
		if (!state.currentCase?.id) return
		const sideOrderQuery = Number(state.activeSideOrderId || 0) > 0 ? `?sideOrderId=${Number(state.activeSideOrderId)}` : ''
		// 0.88.3: Ankreuzfelder des Auftrags (Vorbelegung aus Leistungen und Bestattungsart) gleich mitladen
		const caseId = state.currentCase.id
		// 0.89.5: typische Fremdkosten des Falls (Knopf „Typische Fremdkosten übernehmen“)
		const [commercial, orderDocuments, typicalCosts] = await Promise.all([api(`${commercialUrl(caseId)}${sideOrderQuery}`), sideOrderQuery ? null : api(`${ctx.apiBase}/cases/${caseId}/order-documents`, { feedback: false }).catch(() => null), sideOrderQuery ? null : api(`${ctx.apiBase}/cases/${caseId}/typical-costs`, { feedback: false, loadingLabel: false }).catch(() => null)])
		state.commercial = commercial
		state.caseTypicalCosts = typicalCosts ? { caseId: Number(caseId), ...typicalCosts } : null
		state.orderSelections = orderDocuments ? { caseId, items: orderDocuments.selections || [] } : null
		state.caseServices = state.commercial.services || state.caseServices
		hydrateServiceDraft()
	}

	function commercialVersionPanel(mode = 'A') {
		const docs = state.commercial.documents || []
		const quotes = docs.filter((item) => item.documentType === 'QUOTE')
		const orders = docs.filter((item) => item.documentType === 'ORDER')
		const hasOrder = orders.length > 0
		// 0.89.10: Fehlt die PDF des aktuellen Nachweises, lässt sie sich nachträglich erzeugen.
		const currentId = Math.max(0, ...(hasOrder ? orders : quotes).filter((item) => !item.sideOrderId).map((item) => Number(item.id)))
		const missingPdf = (item, converted) => !converted && Number(item.id) === currentId && !(state.records?.document || []).some((record) => Number(record.data?.commercialDocumentId) === Number(item.id) && record.data?.pdf)
		const rows = docs.map((item) => { const converted = item.documentType === 'QUOTE' && (hasOrder || item.status === 'UEBERNOMMEN' || item.convertedOrderId); let action = '<span class="bp-muted">Verbindlicher Auftrag</span>'; if (item.documentType === 'QUOTE') action = converted ? '<span class="bp-muted">Übernommen · nur Nachweis</span>' : `<button type="button" class="bp-secondary convert-quote" data-quote-id="${item.id}" title="In Auftrag übernehmen">Einmalig in Auftrag übernehmen</button>`; return `<tr><td>${item.documentType === 'QUOTE' ? 'KVA' : 'Auftrag'}</td><td><b>${esc(item.documentNumber)}</b></td><td>V${item.version}</td><td>${esc(({ FESTGESCHRIEBEN: 'Festgeschrieben', UEBERNOMMEN: 'In Auftrag übernommen', BEAUFTRAGT: 'Beauftragt', STORNIERT: 'Storniert', ENTWURF: 'Entwurf', ABGESCHLOSSEN: 'Abgeschlossen' })[converted ? 'UEBERNOMMEN' : item.status] || item.status)}</td><td>${new Date(item.createdAt).toLocaleString('de-DE')}</td><td>${action}${missingPdf(item, converted) ? ' <button type="button" class="bp-secondary create-commercial-pdf" data-document-id="' + item.id + '" title="Die PDF zu diesem Nachweis fehlt (z. B. weil die PDF-Konvertierung beim Festschreiben nicht verfügbar war).">PDF erzeugen</button>' : ''}</td></tr>` }).join('')
		const freezeButton = !hasOrder && !quotes.length
			? (mode === 'KVA' ? '<button type="button" class="bp-primary" id="freeze-quote" title="KVA-Version festschreiben">KVA als PDF festschreiben</button>' : '<button type="button" class="bp-primary" id="freeze-order" title="Auftrag verbindlich festschreiben">Auftrag verbindlich festschreiben</button>')
			: ''
		return `<section class="bp-field-section bp-commercial-versions"><div class="bp-panel-head"><div><h3>KVA- und Auftragsnachweise</h3><p class="bp-muted">KVA und direkte Aufträge werden als unveränderlicher Nachweis festgeschrieben. Ein KVA kann anschließend genau einmal in einen Auftrag übernommen werden.</p></div>${freezeButton}</div>${orders.length > 1 ? '<div class="bp-warning"><b>Historische Mehrfachaufträge vorhanden.</b> Sie bleiben aus Gründen der Nachvollziehbarkeit sichtbar; eine weitere Übernahme ist technisch gesperrt.</div>' : ''}<div class="bp-table-scroll"><table><thead><tr><th>Art</th><th>Nummer</th><th>Version</th><th>Status</th><th>Erstellt</th><th>Aktion</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="bp-empty">Noch kein festgeschriebener Nachweis.</td></tr>'}</tbody></table></div>${quotes.length || hasOrder ? '' : `<p class="bp-muted">${mode === 'KVA' ? 'Für eine KVA-Übernahme muss zunächst der KVA festgeschrieben werden.' : 'Der direkte Auftrag muss vor der Rechnungsstellung verbindlich festgeschrieben werden.'}</p>`}</section>`
	}

	const incomingClassificationLabels = {
		TRUE_PASS_THROUGH: 'Durchlaufender Posten im fremden Namen',
		THIRD_PARTY_SERVICE: 'Fremdleistung des Bestatters',
		EXPENSE_FEE: 'Auslage / Gebühr',
		NOT_BILLABLE: 'Nicht an Kunden berechnen',
		CLASSIFICATION_PENDING: 'Noch fachlich zu prüfen',
	}
	const incomingStatusLabels = { ENTWURF: 'Erfasst', PRUEFUNG: 'In Prüfung', ZUGEORDNET: 'Übernommen', FREIGEGEBEN: 'Freigegeben', ABGELEHNT: 'Abgelehnt' }
	const incomingFlowSteps = ['Beleg', 'Rechnungsdaten', 'Positionsabgleich', 'Übernahme', 'Freigabe']
	const incomingFlowPosition = { ENTWURF: 2, PRUEFUNG: 3, ZUGEORDNET: 4, FREIGEGEBEN: 5, ABGELEHNT: 0 }

	function incomingFlow(status) {
		const current = incomingFlowPosition[status] ?? 1
		return `<ol class="bp-incoming-flow" aria-label="Bearbeitungsstand Eingangsrechnung">${incomingFlowSteps.map((label, index) => { const position=index+1; const stateClass=status==='ABGELEHNT'?'rejected':position<current?'complete':position===current?'current':'pending'; return `<li class="${stateClass}" ${position===current?'aria-current="step"':''}><span>${position}</span><b>${label}</b></li>` }).join('')}</ol>`
	}

	function incomingInvoicePanel() {
		const data = state.commercial.incomingInvoices || { items: [] }
		const rows = (data.items || []).map((invoice) => {
			const difference = Number(invoice.differenceCents || 0)
			const file = invoice.fileId ? `<button type="button" class="bp-secondary open-incoming-file" data-file-id="${invoice.fileId}">Beleg öffnen</button>` : '<span class="bp-muted">Kein Beleg</span>'
			const edit = invoice.canEdit ? `<button type="button" class="bp-secondary edit-incoming-invoice" data-id="${invoice.id}">Prüfen / bearbeiten</button>` : ''
			const transfer = invoice.canTransfer ? `<button type="button" class="bp-primary transfer-incoming-invoice" data-id="${invoice.id}">Positionen übernehmen</button>` : ''
			const paperless = invoice.paperless ? `<p class="bp-paperless-state"><b>Paperless:</b> ${esc(invoice.paperless.status)}${invoice.paperless.documentId ? ` · Dokument ${esc(invoice.paperless.documentId)}` : ''}${invoice.paperless.error ? ` · ${esc(invoice.paperless.error)}` : ''}${['FAILED','RETRY'].includes(invoice.paperless.status) ? ` <button type="button" class="bp-secondary retry-paperless" data-external-id="${invoice.paperless.id}">Erneut übertragen</button>` : ''}</p>` : '<p class="bp-muted">Paperless: nicht verknüpft oder deaktiviert – der Nextcloud-Beleg ist vollständig nutzbar.</p>'
			const transitions = invoice.status === 'ENTWURF' ? `<button type="button" class="bp-secondary transition-incoming-invoice" data-id="${invoice.id}" data-status="PRUEFUNG">Zur Prüfung</button><button type="button" class="bp-secondary transition-incoming-invoice" data-id="${invoice.id}" data-status="ABGELEHNT">Ablehnen</button>` : invoice.status === 'PRUEFUNG' ? `<button type="button" class="bp-secondary transition-incoming-invoice" data-id="${invoice.id}" data-status="ENTWURF">Zurück zum Entwurf</button><button type="button" class="bp-secondary transition-incoming-invoice" data-id="${invoice.id}" data-status="ABGELEHNT">Ablehnen</button>` : invoice.status === 'ZUGEORDNET' ? `<button type="button" class="bp-primary transition-incoming-invoice" data-id="${invoice.id}" data-status="FREIGEGEBEN">Freigeben</button>` : ''
			const positions = (invoice.items || []).map((item) => `<li><span>${item.position}. ${esc(item.description)}</span><small>${esc(incomingClassificationLabels[item.classification] || item.classification)} · ${esc(item.transferStatus)}</small></li>`).join('')
			const blockers = [Math.abs(difference)>1?`Summendifferenz ${formatMoney(difference)}`:'',Number(invoice.pendingClassifications||0)>0?`${invoice.pendingClassifications} ungeklärte Klassifikation(en)`:'' ].filter(Boolean)
			const next = invoice.status==='ENTWURF'?'Rechnungsdaten und Positionen prüfen und anschließend „Zur Prüfung“ wählen.':invoice.status==='PRUEFUNG'?(blockers.length?`Vor der Übernahme klären: ${blockers.join(' · ')}`:'Alle Prüfungen sind erfüllt. Positionen können jetzt einmalig übernommen werden.'):invoice.status==='ZUGEORDNET'?'Die Positionen sind Fallleistungen zugeordnet. Abschließend fachlich freigeben.':invoice.status==='FREIGEGEBEN'?'Bearbeitung abgeschlossen; die übernommenen Positionen stehen für die Kundenabrechnung bereit.':'Die Eingangsrechnung wurde abgelehnt und wird nicht übernommen.'
			return `<article class="bp-incoming-card status-${String(invoice.status).toLowerCase()}"><div class="bp-panel-head"><div><p class="bp-eyebrow">${esc(invoice.supplierName)}</p><h4>${esc(invoice.supplierInvoiceNumber)}</h4><p class="bp-muted">Rechnung ${esc(invoice.invoiceDate)} · Eingang ${esc(invoice.receivedDate)}${invoice.dueDate ? ` · fällig ${esc(invoice.dueDate)}` : ''}</p></div><span class="bp-status">${esc(incomingStatusLabels[invoice.status]||invoice.status)}</span></div>${incomingFlow(invoice.status)}<div class="bp-incoming-totals"><span>Belegsumme <b>${formatMoney(invoice.declaredGrossCents)}</b></span><span>Positionssumme <b>${formatMoney(invoice.totals?.grossCents)}</b></span><span class="${Math.abs(difference) <= 1 ? 'ok' : 'error'}">Differenz <b>${formatMoney(difference)}</b></span></div><ul class="bp-incoming-positions">${positions}</ul>${paperless}<p class="bp-incoming-next"><b>Nächster Schritt:</b> ${esc(next)}</p>${invoice.notes ? `<p class="bp-muted">${esc(invoice.notes)}</p>` : ''}<div class="bp-row-actions">${file}${edit}${transitions}${transfer}</div></article>`
		}).join('')
		return `<section class="bp-field-section bp-incoming-invoices"><div class="bp-panel-head"><div><h3>Eingangsrechnungen und durchlaufende Posten</h3><p class="bp-muted">Geführte Verarbeitung von Fremdkosten vom Originalbeleg bis zur abrechenbaren Fallleistung. Eine vorhandene Fallleistung stammt aus KVA/Auftrag; fehlt sie, kann kontrolliert eine einmalige Zusatzleistung angelegt werden.</p></div><button type="button" class="bp-primary" id="new-incoming-invoice">+ Eingangsrechnung erfassen</button></div><div class="bp-process-explainer"><b>Was wird abgeglichen?</b><span>Lieferantenrechnung ↔ beauftragte beziehungsweise erbrachte Fallleistung ↔ vorgesehene Kundenabrechnung.</span><small>Eine eigenständige Lieferantenbestellung oder ein Wareneingang wird in dieser Ausbaustufe noch nicht geführt.</small></div><div class="bp-incoming-list">${rows || '<p class="bp-empty">Noch keine Eingangsrechnung für diesen Fall erfasst.</p>'}</div><p class="bp-muted">Der Ablauf funktioniert vollständig ohne Paperless-ngx. Eine spätere Paperless-Anbindung unterstützt nur Eingang und Datenerkennung; Prüfung, Zuordnung und Freigabe bleiben in der Bestatter-App.</p></section>`
	}

	function showIncomingInvoiceForm(invoice = null) {
		const units = state.commercial.incomingInvoices?.units || ['STK', 'PAUSCHAL', 'STD', 'KM', 'TAG']
		const classifications = state.commercial.incomingInvoices?.classifications || Object.keys(incomingClassificationLabels)
		const services = state.caseServices.items || []
		const serviceOptions = (value = 0) => `<option value="0">Keine passende Position – einmalige Zusatzleistung anlegen</option>${services.map((service) => `<option value="${service.id}" ${Number(value) === Number(service.id) ? 'selected' : ''}>${esc(service.articleNumber)} · ${esc(service.title)}</option>`).join('')}`
		const serviceSummary = (value = 0) => { const service=services.find((entry)=>Number(entry.id)===Number(value)); return service?`Auftrags-/Fallleistung: ${esc(service.title)} · beauftragt ${esc(formatQuantity(service.quantity,service.quantityDecimals))} ${esc(service.unit)} · VK netto ${formatMoney(service.unitPriceCents)}`:'Keine passende Auftragsposition: Bei der Übernahme wird eine einmalige, nur diesem Fall zugeordnete Zusatzleistung angelegt.' }
		const row = (item = {}) => `<div class="bp-incoming-item" data-incoming-item><div class="bp-incoming-item-head"><b>Rechnungsposition</b><button type="button" class="bp-danger remove-incoming-item">Position entfernen</button></div><div class="bp-incoming-supplier-fields bp-form-grid"><label class="bp-span-2"><span>Bezeichnung laut Lieferantenrechnung</span><input name="description" value="${esc(item.description || '')}" required></label><label><span>Berechnete Menge</span><input name="supplierQuantity" type="number" min="0.001" step="0.001" value="${Number(item.supplierQuantity ?? 1)}" required></label><label><span>Einheit</span><select name="unit">${units.map((unit) => `<option ${unit === (item.unit || 'STK') ? 'selected' : ''}>${esc(unit)}</option>`).join('')}</select></label><label><span>Einkaufspreis netto je Einheit</span><input name="supplierUnit" type="number" min="0" step="0.01" value="${(Number(item.supplierUnitCents || 0) / 100).toFixed(2)}" required></label><label><span>Vorsteuer laut Beleg</span><select name="supplierVatRate">${[0,7,19].map((rate) => `<option value="${rate}" ${rate === Number(item.supplierVatRate ?? 19) ? 'selected' : ''}>${rate}%</option>`).join('')}</select></label></div><div class="bp-incoming-match-fields bp-form-grid" hidden><label class="bp-span-2"><span>1. Fachlich einordnen</span><select name="classification">${classifications.map((value) => `<option value="${value}" ${value === (item.classification || 'CLASSIFICATION_PENDING') ? 'selected' : ''}>${esc(incomingClassificationLabels[value] || value)}</option>`).join('')}</select><small>„Durchlaufender Posten“ nur wählen, wenn die steuerliche Einordnung verbindlich geklärt ist.</small></label><label class="bp-span-2"><span>2. Vorhandener Auftrags-/Fallleistung zuordnen</span><select name="caseServiceId">${serviceOptions(item.caseServiceId)}</select><small class="bp-service-match-summary">${serviceSummary(item.caseServiceId)}</small></label><label><span>3. Kundenmenge</span><input name="customerQuantity" type="number" min="0.001" step="0.001" value="${Number(item.customerQuantity ?? item.supplierQuantity ?? 1)}"></label><label><span>Verkaufspreis netto je Einheit</span><input name="customerUnit" type="number" min="0" step="0.01" value="${(Number(item.customerUnitCents ?? item.supplierUnitCents ?? 0) / 100).toFixed(2)}"></label><label><span>Umsatzsteuer Kunde</span><select name="customerVatRate">${[0,7,19].map((rate) => `<option value="${rate}" ${rate === Number(item.customerVatRate ?? item.supplierVatRate ?? 19) ? 'selected' : ''}>${rate}%</option>`).join('')}</select></label><label class="bp-span-2"><span>Begründung bei Preis-, Mengen- oder Steuerabweichung</span><input name="varianceReason" value="${esc(item.varianceReason || '')}" placeholder="z. B. Zusatzlieferung oder vereinbarter Verkaufspreis"></label></div></div>`
		const items = invoice?.items?.length ? invoice.items : [{}]
		root.insertAdjacentHTML('beforeend', `<div class="bp-modal"><form id="incoming-invoice-form" class="bp-wide-modal bp-incoming-wizard" data-step="1"><div class="bp-panel-head"><div><h2>${invoice ? 'Eingangsrechnung prüfen' : 'Eingangsrechnung erfassen'}</h2><p class="bp-muted">Schrittweise vom Originalbeleg zur kontrollierten Fallzuordnung.</p></div><button type="button" class="bp-secondary" id="cancel-incoming-invoice">Schließen</button></div><ol class="bp-wizard-steps" aria-label="Schritte der Eingangsrechnungsverarbeitung">${['Beleg und Kopf','Lieferantenpositionen','Zuordnung','Prüfung','Abschluss'].map((label,index)=>`<li><button type="button" data-incoming-step="${index+1}" ${index?'disabled':''}><span>${index+1}</span>${label}</button></li>`).join('')}</ol><section data-incoming-stage="1"><div class="bp-process-explainer"><b>Originalbeleg unverändert ablegen</b><span>Die Datei wird unter „06 Abrechnung“ gespeichert und gegen bereits erfasste Belege geprüft.</span></div><div class="bp-form-grid"><label><span>Lieferant</span><input name="supplierName" list="incoming-suppliers" value="${esc(invoice?.supplierName || '')}" required><datalist id="incoming-suppliers">${contactsByCategory('Lieferant').map((contact) => `<option value="${esc(contact.title)}"></option>`).join('')}</datalist></label><label><span>Lieferanten-Rechnungsnummer</span><input name="supplierInvoiceNumber" value="${esc(invoice?.supplierInvoiceNumber || '')}" required></label><label><span>Rechnungsdatum</span><input name="invoiceDate" type="date" value="${esc(invoice?.invoiceDate || new Date().toISOString().slice(0,10))}" required></label><label><span>Eingangsdatum</span><input name="receivedDate" type="date" value="${esc(invoice?.receivedDate || new Date().toISOString().slice(0,10))}" required></label><label><span>Fällig am</span><input name="dueDate" type="date" value="${esc(invoice?.dueDate || '')}"></label><label><span>Bruttobetrag laut Beleg</span><input name="declaredGross" type="number" min="0.01" step="0.01" value="${(Number(invoice?.declaredGrossCents || 0)/100).toFixed(2)}" required></label>${invoice ? '<div class="bp-span-2 bp-success"><b>Originalbeleg ist bereits abgelegt.</b> Beim Bearbeiten wird die Originaldatei nicht verändert.</div>' : '<label class="bp-span-2"><span>Originalbeleg</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/tiff,application/xml,text/xml" required><small>PDF, Bild oder strukturierte XML-Rechnung; maximal 50 MB.</small></label>'}<label class="bp-span-2"><span>Prüfnotiz</span><textarea name="notes" rows="2">${esc(invoice?.notes || '')}</textarea></label></div></section><section class="bp-field-section bp-incoming-items-stage" hidden><div class="bp-panel-head"><div><h3 id="incoming-stage-title">Lieferantenpositionen erfassen</h3><p class="bp-muted" id="incoming-stage-hint"></p></div><button type="button" class="bp-secondary" id="add-incoming-item">+ Position</button></div><div id="incoming-item-list">${items.map(row).join('')}</div></section><section data-incoming-stage="4" hidden><h3>Prüfergebnis</h3><div id="incoming-review" class="bp-incoming-review" aria-live="polite"></div></section><section data-incoming-stage="5" hidden><h3>Entwurf sicher speichern</h3><div class="bp-process-explainer"><b>Noch keine automatische Übernahme</b><span>Nach dem Speichern bleibt die Eingangsrechnung kontrollierbar. Erst „Zur Prüfung“ und anschließend „Positionen übernehmen“ erzeugt beziehungsweise aktualisiert abrechenbare Fallleistungen.</span><small>Damit werden ungeprüfte Lieferantenwerte niemals automatisch an den Kunden weiterberechnet.</small></div></section><div class="bp-wizard-actions"><button type="button" class="bp-secondary" id="incoming-step-back" hidden>Zurück</button><span class="bp-card-state" id="incoming-save-state" aria-live="polite"></span><button type="button" class="bp-primary" id="incoming-step-next">Weiter</button><button class="bp-primary" id="incoming-submit" hidden>${invoice?'Änderungen speichern':'Entwurf speichern'}</button></div></form></div>`)
		const form = document.getElementById('incoming-invoice-form')
		const number=(value)=>Number(String(value||0).replace(',','.'))
		const collectData=()=>{const invoiceItems=[...form.querySelectorAll('[data-incoming-item]')].map((element)=>({description:element.querySelector('[name="description"]').value,supplierQuantityMilli:Math.round(number(element.querySelector('[name="supplierQuantity"]').value)*1000),unit:element.querySelector('[name="unit"]').value,supplierUnitCents:Math.round(number(element.querySelector('[name="supplierUnit"]').value)*100),supplierVatRate:Number(element.querySelector('[name="supplierVatRate"]').value),classification:element.querySelector('[name="classification"]').value,caseServiceId:Number(element.querySelector('[name="caseServiceId"]').value),customerQuantityMilli:Math.round(number(element.querySelector('[name="customerQuantity"]').value)*1000),customerUnitCents:Math.round(number(element.querySelector('[name="customerUnit"]').value)*100),customerVatRate:Number(element.querySelector('[name="customerVatRate"]').value),varianceReason:element.querySelector('[name="varianceReason"]').value}));return{supplierName:form.elements.supplierName.value,supplierInvoiceNumber:form.elements.supplierInvoiceNumber.value,invoiceDate:form.elements.invoiceDate.value,receivedDate:form.elements.receivedDate.value,dueDate:form.elements.dueDate.value,declaredGrossCents:Math.round(number(form.elements.declaredGross.value)*100),notes:form.elements.notes.value,items:invoiceItems}}
		const updateMatchSummaries=()=>form.querySelectorAll('[data-incoming-item]').forEach((element)=>{const select=element.querySelector('[name="caseServiceId"]');element.querySelector('.bp-service-match-summary').innerHTML=serviceSummary(select.value);select.onchange=()=>{element.querySelector('.bp-service-match-summary').innerHTML=serviceSummary(select.value)}})
		const bindRows = () => { form.querySelectorAll('.remove-incoming-item').forEach((button) => { button.onclick = () => { if (form.querySelectorAll('[data-incoming-item]').length > 1) { button.closest('[data-incoming-item]').remove(); updateReview() } } }); updateMatchSummaries() }
		const validateVisible=()=>{const required=[...form.querySelectorAll(':not([hidden]) input[required], :not([hidden]) select[required]')].filter((field)=>field.offsetParent!==null);for(const field of required){if(!field.checkValidity()){field.reportValidity();return false}}return true}
		const updateReview=()=>{const data=collectData();let positionsGross=0;let pending=0;let newServices=0;let variances=0;data.items.forEach((item)=>{const net=Math.round(item.supplierQuantityMilli*item.supplierUnitCents/1000);positionsGross+=net+Math.round(net*item.supplierVatRate/100);if(item.classification==='CLASSIFICATION_PENDING')pending++;if(!item.caseServiceId)newServices++;if(item.varianceReason.trim())variances++});const difference=data.declaredGrossCents-positionsGross;document.getElementById('incoming-review').innerHTML=`<div class="bp-review-grid"><article class="${Math.abs(difference)<=1?'ok':'error'}"><b>Summenabgleich</b><span>Beleg ${formatMoney(data.declaredGrossCents)} · Positionen ${formatMoney(positionsGross)}</span><small>${Math.abs(difference)<=1?'Beträge stimmen überein.':`Differenz ${formatMoney(difference)} – bitte Positionen korrigieren.`}</small></article><article class="${pending?'warning':'ok'}"><b>Fachliche Einordnung</b><span>${pending?`${pending} Position(en) noch ungeklärt`:'Alle Positionen klassifiziert'}</span></article><article><b>Zuordnung</b><span>${data.items.length-newServices} vorhandene Fallleistung(en)</span><small>${newServices} einmalige Zusatzleistung(en)</small></article><article><b>Abweichungen</b><span>${variances} begründete Abweichung(en)</span></article></div><p class="bp-muted">Der Entwurf darf unvollständig gespeichert werden. Summendifferenzen und ungeklärte Klassifikationen sperren später die Übernahme.</p>`}
		let step=1
		const setStep=(next)=>{step=Math.max(1,Math.min(5,next));form.dataset.step=String(step);form.querySelector('[data-incoming-stage="1"]').hidden=step!==1;form.querySelector('.bp-incoming-items-stage').hidden=![2,3].includes(step);form.querySelectorAll('.bp-incoming-supplier-fields').forEach((element)=>element.hidden=step!==2);form.querySelectorAll('.bp-incoming-match-fields').forEach((element)=>element.hidden=step!==3);form.querySelector('[data-incoming-stage="4"]').hidden=step!==4;form.querySelector('[data-incoming-stage="5"]').hidden=step!==5;form.querySelector('#incoming-step-back').hidden=step===1;form.querySelector('#incoming-step-next').hidden=step===5;form.querySelector('#incoming-submit').hidden=step!==5;form.querySelector('#incoming-stage-title').textContent=step===2?'Lieferantenpositionen erfassen':'Positionen fachlich zuordnen';form.querySelector('#incoming-stage-hint').textContent=step===2?'Werte exakt vom Originalbeleg übernehmen.':'Gegen vorhandene Fallleistungen aus KVA/Auftrag abgleichen oder als einmalige Zusatzleistung kennzeichnen.';form.querySelectorAll('[data-incoming-step]').forEach((button,index)=>{button.disabled=index+1>step+1;button.closest('li').className=index+1<step?'complete':index+1===step?'current':'pending';button.setAttribute('aria-current',index+1===step?'step':'false')});if(step===4)updateReview();form.querySelector('.bp-wide-modal')?.scrollTo?.({top:0,behavior:'smooth'})}
		bindRows(); document.getElementById('cancel-incoming-invoice').onclick = () => root.querySelector('.bp-modal').remove(); document.getElementById('add-incoming-item').onclick = () => { document.getElementById('incoming-item-list').insertAdjacentHTML('beforeend', row()); bindRows() };form.querySelector('#incoming-step-back').onclick=()=>setStep(step-1);form.querySelector('#incoming-step-next').onclick=()=>{if(validateVisible())setStep(step+1)};form.querySelectorAll('[data-incoming-step]').forEach((button)=>button.onclick=()=>{const target=Number(button.dataset.incomingStep);if(target<step||validateVisible())setStep(target)})
		form.onsubmit = async (event) => { event.preventDefault(); const status=document.getElementById('incoming-save-state'); status.textContent='Speichert …'; status.dataset.state='saving'; const data=collectData(); const body=invoice?new URLSearchParams({data:JSON.stringify(data)}):new FormData(); if(!invoice){body.append('data',JSON.stringify(data));if(form.elements.file.files[0])body.append('file',form.elements.file.files[0])} try{await api(invoice?`${ctx.apiBase}/incoming-invoices/${invoice.id}`:`${ctx.apiBase}/cases/${state.currentCase.id}/incoming-invoices`,{method:invoice?'PUT':'POST',body,feedback:false,loadingLabel:'Eingangsrechnung wird gespeichert …'});root.querySelector('.bp-modal').remove();await loadCommercial();render();notifySuccess('Eingangsrechnung wurde als kontrollierbarer Entwurf gespeichert. Nächster Schritt: zur Prüfung geben.')}catch(error){status.textContent=error.message;status.dataset.state='error'} }
	}

	function bindIncomingInvoices() {
		document.getElementById('new-incoming-invoice')?.addEventListener('click', () => showIncomingInvoiceForm())
		root.querySelectorAll('.edit-incoming-invoice').forEach((button) => button.addEventListener('click', () => showIncomingInvoiceForm((state.commercial.incomingInvoices?.items || []).find((item) => item.id === Number(button.dataset.id)))))
		root.querySelectorAll('.open-incoming-file').forEach((button) => button.addEventListener('click', () => window.open(OC.generateUrl(`/f/${button.dataset.fileId}`), '_blank', 'noopener')))
		root.querySelectorAll('.retry-paperless').forEach((button) => button.addEventListener('click', async () => { try { await api(`${ctx.apiBase}/integrations/paperless/documents/${button.dataset.externalId}/retry`, { method:'POST' }); await loadCommercial(); render() } catch(error) { notifyError(error.message) } }))
		root.querySelectorAll('.transfer-incoming-invoice').forEach((button) => button.addEventListener('click', async () => { if(!await confirmAction('Die klassifizierten Positionen jetzt einmalig als abrechenbare Fallleistungen übernehmen?',{title:'Positionen übernehmen',confirmLabel:'Übernehmen'}))return;try{await api(`${ctx.apiBase}/incoming-invoices/${button.dataset.id}/transfer`,{method:'POST'});await loadCommercial();render();notifySuccess('Die Positionen wurden nachvollziehbar in die Fallabrechnung übernommen.')}catch(error){notifyError(error.message)} }))
		root.querySelectorAll('.transition-incoming-invoice').forEach((button) => button.addEventListener('click', async () => { let reason='';if(button.dataset.status==='ABGELEHNT')reason=await promptAction('Grund der Ablehnung','',{title:'Eingangsrechnung ablehnen',label:'Begründung',multiline:true})||'';try{await api(`${ctx.apiBase}/incoming-invoices/${button.dataset.id}/transition`,{method:'POST',body:new URLSearchParams({status:button.dataset.status,reason})});await loadCommercial();render()}catch(error){notifyError(error.message)} }))
	}

	function financesPanel() {
		const check = state.commercial.billingCheck || { result: 'OK', exceptions: [] }
		const sideOrder = state.commercial.sideOrder || null
		const services = state.caseServices.items || []
		const statusLabels = state.commercial.statuses?.serviceLabels || {}
		const statusText = (item) => item.serviceStatusLabel || statusLabels[item.serviceStatus] || item.serviceStatus
		const serviceRows = services.filter((item) => item.serviceStatus !== 'STORNIERT' || Number(item.invoicedQuantityMilli || 0) > 0).map((item) => {
			if (item.isPackageHeader) return `<tr id="bp-service-row-${item.id}" class="bp-service-row-package"><td><b>${esc(item.positionLabel || '')} ${esc(item.title)}</b><small>${esc(item.articleNumber)} · Paket mit ${Number(item.childCount || 0)} Bestandteilen</small></td><td class="number">1 Paket</td><td colspan="4"><small class="bp-muted">Erfassung je Bestandteil oder für das ganze Paket.</small></td><td class="number">${formatMoney(item.packageGrossCents)}</td><td><span class="bp-status-chip">${esc(statusText(item))}</span></td><td colspan="2"></td><td><button class="bp-secondary package-complete" data-service-id="${item.id}" ${item.serviceStatus === 'STORNIERT' ? 'disabled' : ''}>Paket erbracht</button></td></tr>`
			const rest = Math.max(0, (Number(item.performedQuantityMilli) - Number(item.invoicedQuantityMilli)) / 1000)
			const child = Number(item.parentServiceId || 0) > 0
			return `<tr id="bp-service-row-${item.id}" class="${child ? 'bp-service-row-child' : ''}"><td class="${child ? 'bp-package-child' : ''}"><b>${esc(item.positionLabel || '')} ${esc(item.title)}</b><small>${esc(item.articleNumber)}${child && item.packageTitle ? ` · aus ${esc(/^paket\b/i.test(String(item.packageTitle || '')) ? item.packageTitle : `Paket ${item.packageTitle}`)}` : ''}</small></td><td class="number">${formatQuantity(item.quantity, item.quantityDecimals)} ${esc(unitLabels[item.unit] || item.unit)}</td><td><input class="bp-compact-input" type="number" min="0" step="${quantityStep(item.quantityDecimals)}" data-performed="${item.id}" value="${Number(item.performedQuantity || 0)}" aria-label="Erbrachte Menge ${esc(item.title)}"><small>${esc(unitLabels[item.unit] || item.unit)}</small></td><td class="number">${formatQuantity(Number(item.invoicedQuantityMilli) / 1000, item.quantityDecimals)}</td><td class="number"><b>${formatQuantity(rest, item.quantityDecimals)}</b></td><td class="number">${formatMoney(item.unitPriceCents)}</td><td class="number">${formatMoney(item.performedGrossCents)}</td><td><span class="bp-status-chip" title="Ergibt sich aus beauftragter, erbrachter und berechneter Menge">${esc(statusText(item))}</span></td><td><select data-billability="${item.id}">${(state.commercial.statuses?.billability || []).map((status) => `<option value="${esc(status)}" ${status === item.billability ? 'selected' : ''}>${esc(BILLABILITY_LABELS[status] || status)}</option>`).join('')}</select></td><td><input class="bp-reason-input" data-service-reason="${item.id}" value="${esc(item.classificationReason)}" placeholder="Begründung bei Abweichung"></td><td><button class="bp-secondary save-lifecycle" data-service-id="${item.id}" ${item.serviceStatus === 'STORNIERT' ? 'disabled' : ''}>Speichern</button></td></tr>`
		}).join('')
		// 0.92.11: Noch nicht erbrachte Leistungen sind vor einer Teilrechnung normal. Sie erscheinen gesammelt als ein Hinweis
		// statt als je ein rotes „KRITISCH“; für die Schlussrechnung bleiben sie Pflicht (Prüfung im Schlussrechnungsdialog).
		const notPerformed = (check.exceptions || []).filter((item) => item.rule === 'PERFORMANCE_MISSING')
		const otherExceptions = (check.exceptions || []).filter((item) => item.rule !== 'PERFORMANCE_MISSING')
		const checkResult = otherExceptions.some((item) => item.severity === 'KRITISCH') ? 'KRITISCH' : (otherExceptions.length ? 'WARNUNG' : (notPerformed.length ? 'OFFEN' : 'OK'))
		const notPerformedHint = notPerformed.length ? `<li class="severity-hinweis"><b>HINWEIS · Noch nicht erbracht (${notPerformed.length})</b><span>Für eine Teilrechnung kein Hindernis. Vor der Schlussrechnung müssen diese Leistungen als erbracht erfasst oder anders klassifiziert sein: ${esc(notPerformed.map((item) => item.label).join(' · '))}</span></li>` : ''
		const exceptions = notPerformedHint + otherExceptions.map((item) => `<li class="severity-${item.severity.toLowerCase()}"><b>${esc(item.severity)} · ${esc(item.label)}</b><span>${esc(item.message)}</span>${Number(item.serviceId) > 0 ? `<button type="button" class="bp-secondary jump-to-service" data-service-id="${item.serviceId}">Zur Leistung springen ↓</button>` : ''}</li>`).join('')
		const invoices = (state.commercial.invoices || []).map((item) => { const correction=(item.documentKind||'INVOICE')!=='INVOICE'; const actions=(correction?{ENTWURF:[['PRUEFUNG','Zur Prüfung']],PRUEFUNG:[['ENTWURF','Zurück zum Entwurf'],['FREIGEGEBEN','Freigeben']],FREIGEGEBEN:[['VERSENDET','Versand dokumentieren'],['BEZAHLT','Erstattung dokumentieren']],VERSENDET:[['BEZAHLT','Erstattung dokumentieren']]}:{ENTWURF:[['PRUEFUNG','Zur Prüfung']],PRUEFUNG:[['ENTWURF','Zurück zum Entwurf'],['FREIGEGEBEN','Freigeben']],FREIGEGEBEN:[['VERSENDET','Versand dokumentieren']],VERSENDET:[['TEILBEZAHLT','Teilzahlung'],['BEZAHLT','Bezahlt']],TEILBEZAHLT:[['BEZAHLT','Bezahlt']]})[item.status]||[]; const transitions=actions.map(([status,label])=>{ /* 0.92.9: „Freigeben“ erst nach dem verbindlichen Prüfdokument */ const blocked=status==='FREIGEGEBEN'&&!item.closureManifest; return `<button class="${status==='FREIGEGEBEN'?'bp-primary':'bp-secondary'} transition-invoice" data-invoice-id="${item.id}" data-invoice-number="${esc(item.invoiceNumber)}" data-document-kind="${esc(item.documentKindLabel||'Rechnung')}" data-status="${status}"${blocked?' disabled title="Zuerst „Verbindliches Prüfdokument erzeugen“ – die Freigabe setzt den unveränderlichen PDF-Abschluss voraus."':(correction&&status==='BEZAHLT'?' title="Nur nötig, wenn zur korrigierten Rechnung bereits Geld eingegangen war und es erstattet oder verrechnet wurde."':'')}>${label}</button>` }).join(''); const cancel=['ENTWURF','PRUEFUNG'].includes(item.status)?`<button class="bp-secondary transition-invoice" data-invoice-id="${item.id}" data-status="STORNIERT" title="Der Entwurf wurde nicht ausgestellt; die Nummer wird als verworfen dokumentiert.">Entwurf verwerfen</button>`:''; const activeCorrections=(item.corrections||[]).filter((c)=>c.status!=='STORNIERT'); const corrections=!correction&&item.correctable?`${activeCorrections.length?'':`<button class="bp-secondary create-cancellation" data-invoice-id="${item.id}" data-invoice-number="${esc(item.invoiceNumber)}" title="Hebt die ausgestellte Rechnung vollständig auf (eigener Beleg mit Bezug auf die Rechnung).">Stornorechnung</button>`}${activeCorrections.some((c)=>c.kind==='CANCELLATION')?'':`<button class="bp-secondary create-credit-note" data-invoice-id="${item.id}" title="Mindert einzelne Positionen um Menge oder Preis (Rechnungskorrektur).">Gutschrift</button>`}`:''; const relation=correction?`<small>${esc(item.documentKindLabel)} zu ${esc(item.referenceInvoiceNumber||'')}${item.correctionReason?` · ${esc(item.correctionReason)}`:''}</small>`:(item.cancelledByNumber?`<small>storniert durch ${esc(item.cancelledByNumber)}</small>`:((item.corrections||[]).filter((c)=>c.status!=='STORNIERT').length?`<small>Korrektur: ${esc((item.corrections||[]).filter((c)=>c.status!=='STORNIERT').map((c)=>c.number).join(', '))}</small>`:'')); const preview=`<button class="bp-secondary preview-invoice-document" data-invoice-id="${item.id}" data-invoice-number="${esc(item.invoiceNumber)}" title="Nebenwirkungsfreie PDF-Vorschau der Rechnung, ohne Dokumentablage oder Rechnungsabschluss.">Vorschau</button>`; const generate=item.status==='PRUEFUNG'?`<button class="bp-secondary generate-invoice-document" data-invoice-id="${item.id}" title="Erzeugt den unveränderlichen PDF-Rechnungsabschluss als Grundlage für die anschließende Freigabe.">${item.closureManifest?'Verbindliches Prüfdokument erneut erzeugen':'Verbindliches Prüfdokument erzeugen'}</button>`:''; const period=item.servicePeriodFrom||item.servicePeriodTo?`${item.servicePeriodFrom?new Date(`${item.servicePeriodFrom}T00:00:00`).toLocaleDateString('de-DE'):'…'} – ${item.servicePeriodTo?new Date(`${item.servicePeriodTo}T00:00:00`).toLocaleDateString('de-DE'):'…'}`:'nicht angegeben'; return `<tr class="${correction?'bp-invoice-correction':''}"><td><b>${esc(item.invoiceNumber)}</b><small>${esc(item.invoiceTypeLabel || 'Teilrechnung')}${correction?'':` · Folge ${Number(item.invoiceSequence || 1)}`}</small>${relation}</td><td>${(()=>{const code=correction&&item.status==='BEZAHLT'?'ERSTATTET':item.status;return `<span class="bp-status-chip" data-invoice-status="${esc(code)}">${esc(INVOICE_STATUS_LABELS[code]||code)}</span>`})()}</td><td>${formatMoney(item.totals.grossCents)}${Number(item.priorGrossCents || 0) ? `<small>Frühere Rechnungen: ${formatMoney(item.priorGrossCents)}</small>` : ''}</td><td><span>${esc(period)}</span><small>${(item.items||[]).length} Position(en)</small></td><td>${new Date(item.createdAt).toLocaleDateString('de-DE')}</td><td><div class="bp-row-actions">${preview}${generate}${transitions}${corrections}${cancel}</div>${item.status==='PRUEFUNG'?`<small>Unveränderlicher PDF-Abschluss; der Beleg bleibt bis „Freigeben“ im Prüfstatus.${item.documentKind==='CANCELLATION'?' Mit der Freigabe wird die Rechnung storniert.':''}</small>`:''}</td></tr>` }).join('')
		const ordered = state.caseServices.totals || {}; const performed = state.caseServices.performanceTotals || {}; const invoiced = state.caseServices.invoicedTotals || {}; const outstanding = state.caseServices.outstandingTotals || {}
		return `<section class="bp-panel bp-finances"><div class="bp-page-head"><div><p class="bp-eyebrow">${sideOrder ? `Nebenauftrag ${esc(sideOrder.sideOrderNumber)}` : 'Leistung bis Rechnung'}</p><h2>Abrechnung${sideOrder ? ` · ${esc(`${sideOrder.firstName} ${sideOrder.lastName}`.trim())}` : ''}</h2><p class="bp-muted">Erbrachte Mengen klassifizieren, Abrechnung prüfen und Teil- oder Schlussrechnung erzeugen. Es werden keine E-Mails versendet.</p></div>${sideOrder ? '<button type="button" class="bp-secondary" id="back-to-side-orders-finances">Zur Nebenauftragsübersicht</button>' : ''}</div><section class="bp-field-section"><h3>Leistungserfassung</h3><p class="bp-muted">Die Einheit und zulässigen Nachkommastellen stammen aus dem Leistungskatalog. Erfasst werden die erbrachte Menge und die Abrechnungsklassifikation; der Status (beauftragt, teilweise erbracht, erbracht, teilweise berechnet, berechnet) ergibt sich daraus automatisch. Jede erbrachte, als ABRECHENBAR klassifizierte Restmenge steht für Teil- oder Schlussrechnung bereit. Pakete werden je Bestandteil abgerechnet; „Paket erbracht“ setzt alle Bestandteile auf die beauftragte Menge.</p><div class="bp-table-scroll"><table><thead><tr><th>Leistung</th><th>Beauftragt</th><th>Erbracht</th><th>Bereits fakturiert</th><th>Offene Restmenge</th><th>Einzel netto</th><th>Erbracht brutto</th><th>Status</th><th>Klassifikation</th><th>Begründung</th><th></th></tr></thead><tbody>${serviceRows || '<tr><td colspan="11" class="bp-empty">Keine Leistungen vorhanden.</td></tr>'}</tbody></table></div><div class="bp-totals"><span>Beauftragt brutto <b>${formatMoney(ordered.grossCents)}</b></span><span>Erbracht netto <b>${formatMoney(performed.netCents)}</b></span><span>MwSt. erbracht <b>${formatMoney(performed.vatCents)}</b></span><span class="grand">Erbracht brutto <b>${formatMoney(performed.grossCents)}</b></span><span>Bereits fakturiert <b>${formatMoney(invoiced.grossCents)}</b></span><span>Noch abrechenbar <b>${formatMoney(outstanding.grossCents)}</b></span></div></section>${sideOrder ? '' : incomingInvoicePanel()}<section class="bp-field-section"><div class="bp-panel-head"><div><h3>Abrechnungssicherheitsprüfung</h3><span class="bp-check-result result-${checkResult.toLowerCase()}">${esc(checkResult === 'OFFEN' ? 'Leistungen offen' : checkResult)}</span></div><button class="bp-secondary" id="run-billing-check">Prüfung aktualisieren</button></div><ul class="bp-billing-exceptions">${exceptions || '<li class="severity-ok"><b>Keine Abweichung</b><span>Alle abrechnungsrelevanten Regeln sind erfüllt.</span></li>'}</ul><div class="bp-head-actions"><button class="bp-secondary create-invoice" data-invoice-type="PARTIAL">Teilrechnung auswählen</button><button class="bp-primary create-invoice" data-invoice-type="FINAL">Schlussrechnung vorbereiten</button></div><p class="bp-muted">Bei Teilrechnungen wählen Sie Positionen, Teilmengen und Leistungszeitraum. Die Schlussrechnung übernimmt alle offenen Restmengen und sperrt danach weitere Rechnungsentwürfe.</p></section><section class="bp-field-section"><h3>Rechnungen</h3><div class="bp-table-scroll"><table class="bp-invoice-table"><thead><tr><th>Nummer / Art</th><th>Status</th><th>Brutto</th><th>Leistungszeitraum</th><th>Erstellt</th><th>Aktion</th></tr></thead><tbody>${invoices || '<tr><td colspan="6" class="bp-empty">Noch keine Rechnung.</td></tr>'}</tbody></table></div></section></section>`
	}

	function administration() {
		const tabs = (active) => `<div class="bp-subtabs bp-admin-tabs"><div><button ${active === 'onboarding' ? 'class="active"' : ''} data-administration-tab="onboarding">Ersteinrichtung</button><button ${active === 'cockpit' ? 'class="active"' : ''} data-administration-tab="cockpit">Betriebs-Cockpit</button><button ${active === 'invoices' ? 'class="active"' : ''} data-administration-tab="invoices">Rechnungswesen</button><button ${active === 'paperless' ? 'class="active"' : ''} data-administration-tab="paperless">Paperless</button><button ${active === 'reports' ? 'class="active"' : ''} data-administration-tab="reports">Kennzahlen & Auswertungen</button><button ${active === 'assistant' ? 'class="active"' : ''} data-administration-tab="assistant">Assistenz</button><button ${active === 'backup' ? 'class="active"' : ''} data-administration-tab="backup">Backup & Restore</button><button ${active === 'setup' ? 'class="active"' : ''} data-administration-tab="setup">Einrichtungspaket</button><button ${active === 'system' ? 'class="active"' : ''} data-administration-tab="system">Systemprüfung</button></div><span class="bp-admin-version"><span class="bp-version-badge" title="Installierte Bestatter-App-Version">Version ${esc(ctx.appVersion || '–')}</span>${ctx.appUpdateBadge ? ctx.appUpdateBadge() : ''}</span></div>`
		if (state.administrationTab === 'onboarding') return `${tabs('onboarding')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Ersteinrichtung</h2><p class="bp-muted">Installation kontrolliert betriebsbereit machen oder den aktuellen Einrichtungsstand prüfen.</p></div></div>${onboardingView()}`
		if (state.administrationTab === 'cockpit') return `${tabs('cockpit')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Betriebs-Cockpit</h2><p class="bp-muted">Handlungsbedarf aus Ablaufaktionen, Paperless, Aufbewahrung und Wartung an einer Stelle.</p></div></div>${operationsCockpitView()}`
		if (state.administrationTab === 'invoices') return `${tabs('invoices')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Rechnungswesen</h2></div></div>${invoiceSettingsView()}`
		if (state.administrationTab === 'paperless') return `${tabs('paperless')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Paperless-Integration</h2><p class="bp-muted">Optionale Dokumentautomatisierung ohne Abhängigkeit der Fachprozesse.</p></div></div>${ctx.paperlessSettingsView()}`
		if (state.administrationTab === 'reports') return `${tabs('reports')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Kennzahlen und Auswertungen</h2><p class="bp-muted">Fälle, Auslastung, Leistungen und Rechnungsstellung nachvollziehbar auswerten.</p></div></div>${reportingView()}`
		if (state.administrationTab === 'assistant') return `${tabs('assistant')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Schnellerfassung und KI-Assistenz</h2></div></div>${assistantSettingsView()}${ctx.helpFeedbackView ? ctx.helpFeedbackView() : ''}`
		if (state.administrationTab === 'backup') return `${tabs('backup')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Backup und Restore</h2><p class="bp-muted">App-Snapshots kontrolliert sichern und Wiederherstellungen sicher vorbereiten.</p></div></div>${backupRestoreView()}`
		if (state.administrationTab === 'setup') return `${tabs('setup')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Einrichtungspaket</h2><p class="bp-muted">Kundenspezifische Einrichtung – Leistungskatalog, Preislisten, Dokumentvorlagen, Auftragsformulare, Ablaufvorlagen und Logos – als Paket übertragen.${handbookMoreLink('administration-einrichtungspaket', esc)}</p></div></div>${ctx.setupPackageView()}`
		if (state.administrationTab === 'system') return `${tabs('system')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Abnahme und Stabilität</h2><p class="bp-muted">Technische Betriebsbereitschaft prüfen, ohne Daten zu verändern.</p></div></div>${ctx.operatingModeSection ? ctx.operatingModeSection() : ''}${ctx.appUpdateSection ? ctx.appUpdateSection() : ''}${storageView()}${installationSettingsView()}${folderPlanView()}${operationsReadinessView()}${systemCheckView()}`
		// 0.92.0: Leistungen und Niederlassungen stehen unter Stammdaten; ohne gültigen Reiter die Ersteinrichtung.
		return `${tabs('onboarding')}<div class="bp-page-head"><div><p class="bp-eyebrow">Administration</p><h2>Ersteinrichtung</h2><p class="bp-muted">Installation kontrolliert betriebsbereit machen oder den aktuellen Einrichtungsstand prüfen.</p></div></div>${onboardingView()}`
	}

	function assistantSettingsView() {
		const settings = state.assistantConfiguration || {}; const providers = settings.providers || {}
		return `<section class="bp-panel"><div class="bp-panel-head"><div><h3>Funktionsstufen</h3><p class="bp-muted">Alle Stufen bleiben unabhängig abschaltbar. Externe KI-Anbieter sind aus Datenschutzgründen standardmäßig nicht zugelassen.</p></div><span class="bp-save-state" id="assistant-settings-state" ${state.assistantSettingsStatus ? `data-state="${esc(state.assistantSettingsStatus.state)}"` : ''}>${esc(state.assistantSettingsStatus?.text || 'Gespeicherter Stand')}</span></div><form id="assistant-settings" class="bp-form-grid">
			<label class="bp-inline-check"><input type="checkbox" name="guidedCaptureEnabled" ${settings.guidedCaptureEnabled ? 'checked' : ''}> Geführte Schnellerfassung aktivieren</label>
			<label class="bp-inline-check"><input type="checkbox" name="speechInputEnabled" ${settings.speechInputEnabled ? 'checked' : ''}> Spracheingabe aktivieren</label>
			<label class="bp-inline-check"><input type="checkbox" name="assistantEnabled" ${settings.assistantEnabled ? 'checked' : ''}> Bestatter-Assistent aktivieren</label>
			<label class="bp-inline-check bp-span-2"><input type="checkbox" name="webResearchEnabled" ${settings.webResearchEnabled ? 'checked' : ''}> Kontrollierte Internetrecherche für öffentliche Organisationen aktivieren</label>
			<p class="bp-muted bp-span-2">Bei der Recherche werden ausschließlich Organisation und Ort an OpenStreetMap/Nominatim übertragen. Fall- und Personendaten werden nicht übermittelt. Treffer müssen vor der Kontaktanlage geprüft und bestätigt werden. Aufruf im Bestatter-Assistenten über „Stelle recherchieren“ oder zum Beispiel mit „Recherchiere Standesamt in Bremen und lege einen Kontakt an“. Voraussetzungen: Bestatter-Assistent eingeschaltet, Nextcloud Kontakte aktiv und ausgehende HTTPS-Verbindung des Servers zu nominatim.openstreetmap.org – die Systemprüfung zeigt den Stand.${helpExplainButton('h-internetrecherche-oeffentlicher-stellen-einrichten', esc)}</p>
			<label class="bp-span-2"><span>Kontakt-E-Mail für OpenStreetMap (optional)</span><input type="email" name="webResearchContact" value="${esc(settings.webResearchContact || '')}" placeholder="z. B. it@example.org" autocomplete="email"><small>Wird nur bei eingeschalteter Recherche mitgesendet, damit OpenStreetMap bei auffälliger Nutzung nachfragen kann, statt den Zugang zu sperren.</small></label>
			<label class="bp-inline-check bp-span-2"><input type="checkbox" name="speechProviderApproved" ${settings.speechProviderApproved ? 'checked' : ''}> Den aktuell in Nextcloud konfigurierten Speech-to-Text-Provider nach technischer und datenschutzrechtlicher Prüfung für sensible Falldaten freigeben</label>
			<label class="bp-inline-check bp-span-2"><input type="checkbox" name="ocrProviderApproved" ${settings.ocrProviderApproved ? 'checked' : ''}> Die Nextcloud-Texterkennung (OCR) für Auftragserfassungsbögen nach technischer und datenschutzrechtlicher Prüfung freigeben${settings.providers?.ocr ? '' : ' <small>(derzeit kein OCR-Provider in Nextcloud eingerichtet)</small>'} <small>Ist Paperless mit Dokumenttyp für Erfassungsbögen eingerichtet, liest Paperless die Bögen.</small></label>
			<label><span>Sprache</span><input name="language" value="${esc(settings.language || 'de')}" pattern="[a-z]{2,3}(-[a-z]{2})?"></label>
			<label><span>Audio-Aufbewahrung</span><select name="audioRetention"><option value="DELETE_AFTER_TRANSCRIPTION">Nach Transkription sofort löschen</option></select><small>Eine längere Speicherung ist aus Datenschutzgründen im aktuellen Entwicklungsstand nicht zugelassen.</small></label>
			<div class="bp-span-2 bp-provider-status"><b>Speech-to-Text:</b> ${providers.speechToText ? '<span class="bp-success">verfügbar</span>' : '<span class="bp-warning">noch nicht eingerichtet</span>'}<b>Text-/LLM-Provider:</b> ${providers.textToText ? '<span class="bp-success">verfügbar</span>' : '<span class="bp-warning">noch nicht eingerichtet</span>'}<b>Chat für die Bedienhilfe:</b> ${state.help?.chat ? '<span class="bp-success">verfügbar</span>' : '<span class="bp-warning">noch nicht eingerichtet – die Bedienhilfe zeigt die passenden Handbuchstellen</span>'}${helpExplainButton('h-text-und-chat-anbieter-llm-fuer-die-bedienhilfe-einrichten', esc)}</div>
			<div class="bp-span-2 bp-row-actions"><button class="bp-primary">Einstellungen speichern</button></div>
		</form></section>`
	}

	function bindAssistantSettings() {
		const form = document.getElementById('assistant-settings'); if (!form) return
		// 0.90.1: Der Speicherstand übersteht das Neuzeichnen nach dem Speichern (vorher stand danach wieder der Grundtext).
		form.addEventListener('change', () => { state.assistantSettingsStatus = { text: 'Ungespeicherte Änderungen', state: 'pending' }; const status = document.getElementById('assistant-settings-state'); if (status) { status.textContent = state.assistantSettingsStatus.text; status.dataset.state = 'pending' } })
		form.addEventListener('submit', async (event) => {
			event.preventDefault(); const status = document.getElementById('assistant-settings-state'); const values = Object.fromEntries(new FormData(form))
			for (const key of ['ocrProviderApproved','guidedCaptureEnabled','speechInputEnabled','assistantEnabled','webResearchEnabled','speechProviderApproved']) values[key] = form.elements[key].checked
			status.textContent = 'Speichert …'; status.dataset.state = 'saving'
			try { state.assistantConfiguration = await api(`${ctx.apiBase}/assistant/configuration`, { method: 'PUT', feedback: false, body: new URLSearchParams({ configuration: JSON.stringify(values) }) }); state.assistantSettingsStatus = { text: `Gespeichert um ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr – die Einstellungen gelten sofort`, state: 'saved' }; render() }
			catch (error) { state.assistantSettingsStatus = { text: error.message, state: 'error' }; status.textContent = error.message; status.dataset.state = 'error' }
		})
	}

	const articleTypeLabel = (value) => (state.articleTypes || []).find((type) => type.value === value)?.label || value
	const taxClassLabel = (value) => { const entry = (state.taxClasses || []).find((item) => item.value === value); return entry ? `${entry.value} – ${entry.label}` : value }
	const catalogOption = (list, value) => list.map((entry) => `<option value="${esc(entry.value)}" ${entry.value === value ? 'selected' : ''}>${esc(entry.label)}</option>`).join('')
	const groupSelectOptions = (selected = '', includeInactive = false) => {
		const groups = (state.catalogGroups || []).filter((group) => includeInactive || group.active || group.key === selected)
		const areas = (state.catalogAreas || []).filter((area) => groups.some((group) => group.areaKey === area.key))
		return areas.map((area) => `<optgroup label="${esc(area.key)} · ${esc(area.name)}">${groups.filter((group) => group.areaKey === area.key).map((group) => `<option value="${esc(group.key)}" ${group.key === selected ? 'selected' : ''}>${esc(group.key)} · ${esc(group.name)}</option>`).join('')}</optgroup>`).join('')
	}
	const applyCatalog = (catalog) => ctx.applyCatalog(catalog)
	const reloadCatalog = async () => applyCatalog(await api(articleUrl()))

	/** 0.89.5: Eine neue Installation startet mit leerem Katalog; Inhalte kommen mit dem Einrichtungspaket. */
	function emptyCatalogHint() {
		if ((state.articles || []).length || (state.catalogGroups || []).length) return ''
		return `<aside class="bp-warning bp-reference-notice" data-catalog-empty><b>Leerer Leistungskatalog</b> Bereiche, Warengruppen und Artikel kommen mit dem Einrichtungspaket – oder werden hier angelegt bzw. per CSV importiert. Ankreuzfelder, typische Fremdkosten und Auftragsformulare verweisen auf Warengruppen und Artikelnummern und wirken erst mit einem Katalog. <button type="button" class="bp-secondary" data-administration-tab="setup">Einrichtungspaket einspielen</button>${helpExplainButton('h-neue-installation-leistungskatalog-ablaeufe-und-marker-fehlen', esc)}</aside>`
	}

	function catalogAdminView(tabsHtml = '') {
		const tab = state.catalogAdminTab || 'articles'
		const subtabs = `<div class="bp-subtabs"><div>${[['articles', 'Artikel'], ['groups', 'Warengruppen'], ['prices', 'Preislisten'], ['forms', 'Auftragsformulare']].map(([key, label]) => `<button type="button" data-catalog-admin-tab="${key}" ${tab === key ? 'class="active"' : ''}>${label}</button>`).join('')}</div></div>`
		const body = tab === 'groups' ? catalogGroupsView() : tab === 'prices' ? priceListsView() : tab === 'forms' ? ctx.orderFormAdminView() : catalogArticlesView()
		return `${tabsHtml}<div class="bp-page-head"><div><p class="bp-eyebrow">Stammdaten → Leistungen</p><h2>Leistungskatalog</h2><p class="bp-muted">Artikelstamm nach SAP-Vorbild: Bereich → Warengruppe → Artikel mit Artikelart und Steuerklasse, Preise aus Preislisten mit Gültigkeit, Pakete als Stückliste.</p></div><div class="bp-head-actions"><button class="bp-primary" id="new-article">+ Artikel anlegen</button><input id="catalog-csv-file" type="file" accept=".csv,text/csv" hidden></div></div>${emptyCatalogHint()}${subtabs}${body}`
	}

	// Excel-Austausch je Reiter: Download und Upload stehen direkt über der jeweiligen Tabelle.
	function catalogCsvBar(kind, title, hint, ids = {}) {
		return `<div class="bp-csv-bar"><div><b>${esc(title)}</b><small>${esc(hint)}</small></div><div class="bp-row-actions"><button type="button" class="bp-secondary" data-csv-export="${kind}" ${ids.export ? `id="${ids.export}"` : ''}>Als CSV herunterladen</button><button type="button" class="bp-secondary" data-csv-import="${kind}" ${ids.import ? `id="${ids.import}"` : ''}>Aus CSV aktualisieren</button></div></div>`
	}

	function catalogArticlesView() {
		const filter = state.catalogAdminFilter || { query: '', area: 'ALL', group: 'ALL', type: 'ALL', status: 'ACTIVE' }
		const query = String(filter.query || '').toLocaleLowerCase('de-DE')
		const articles = (state.articles || []).filter((article) => (filter.status === 'ALL' || (filter.status === 'ACTIVE' ? article.active : !article.active))
			&& (filter.area === 'ALL' || article.areaKey === filter.area) && (filter.group === 'ALL' || article.articleGroup === filter.group) && (filter.type === 'ALL' || article.articleType === filter.type)
			&& (!query || [article.articleNumber, article.searchTerm, article.shortName, article.longText, article.articleGroupName].join(' ').toLocaleLowerCase('de-DE').includes(query)))
		const basisNote = (article) => article.priceBasis && article.priceBasis !== 'FIXED' && article.articleType !== 'PAKET' ? `<small>${esc(priceBasisLabel(article.priceBasis))}</small>` : ''
		const priceCell = (article) => (article.articleType === 'PAKET' && article.bom?.pricing === 'ITEMS' ? '<span class="bp-muted">Summe der Positionen</span>' : article.priceOnEntry ? `<span class="bp-muted">im Fall</span>${article.guidePriceCents !== null && article.guidePriceCents !== undefined ? `<small>Richtwert ${formatMoney(article.guidePriceCents)}</small>` : ''}` : article.hasPrice ? `${formatMoney(article.salesPriceCents)}<small>ab ${esc(new Date(`${article.priceValidFrom}T00:00:00`).toLocaleDateString('de-DE'))}</small>` : '<span class="bp-warning">kein Preis</span>') + basisNote(article)
		const rows = articles.map((article) => `<tr><td><b>${esc(article.articleNumber)}</b><small>${esc(article.searchTerm || '')}</small></td><td><b>${esc(article.shortName)}</b><small>${esc(article.longText || '')}</small>${article.articleType === 'PAKET' ? `<small>Stückliste: ${(article.bom?.items || []).length} Positionen · ${article.bom?.pricing === 'HEADER' ? 'Festpreis' : 'Summe'}</small>` : ''}</td><td>${esc(article.articleGroup)} · ${esc(article.articleGroupName)}<small>${esc(article.areaName || '')}</small></td><td>${esc(article.articleTypeLabel)}</td><td title="${esc(taxClassLabel(article.taxClass))}">${esc(article.articleType === 'PAKET' ? '–' : article.taxClass)}</td><td>${esc(unitLabels[article.unit] || article.unit)}</td><td class="number">${priceCell(article)}</td><td>${article.active ? 'aktiv' : '<span class="bp-muted">inaktiv</span>'}</td><td><span class="bp-row-actions"><button class="bp-secondary edit-article" data-article-id="${article.id}">Bearbeiten</button><button class="bp-danger delete-article" data-article-id="${article.id}">Löschen</button></span></td></tr>`).join('')
		const areaOptions = (state.catalogAreas || []).map((area) => `<option value="${esc(area.key)}" ${filter.area === area.key ? 'selected' : ''}>${esc(area.key)} · ${esc(area.name)}</option>`).join('')
		const groupOptions = (state.catalogGroups || []).filter((group) => filter.area === 'ALL' || group.areaKey === filter.area).map((group) => `<option value="${esc(group.key)}" ${filter.group === group.key ? 'selected' : ''}>${esc(group.key)} · ${esc(group.name)}</option>`).join('')
		return `<section class="bp-panel bp-article-admin">${catalogCsvBar('articles', 'Leistungskatalog (CSV für Excel)', 'Alle Artikel mit Warengruppe, Steuerklasse, Standardpreis und Stückliste. Änderungen in Excel bearbeiten und wieder hochladen; ein geänderter VK gilt ab heute, sofern „Preis gültig ab“ nicht auf ein späteres Datum gesetzt wird.', { export: 'export-articles', import: 'import-articles' })}<div class="bp-service-toolbar" id="catalog-admin-filter"><label><span>Suche</span><input name="query" value="${esc(filter.query || '')}" placeholder="Nummer, Suchbegriff oder Text"></label><label><span>Bereich</span><select name="area"><option value="ALL">Alle Bereiche</option>${areaOptions}</select></label><label><span>Warengruppe</span><select name="group"><option value="ALL">Alle Warengruppen</option>${groupOptions}</select></label><label><span>Artikelart</span><select name="type"><option value="ALL">Alle Artikelarten</option>${catalogOption(state.articleTypes || [], filter.type)}</select></label><label><span>Status</span><select name="status">${[['ACTIVE', 'nur aktive'], ['INACTIVE', 'nur inaktive'], ['ALL', 'alle']].map(([value, label]) => `<option value="${value}" ${filter.status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div><p class="bp-muted">${articles.length} von ${(state.articles || []).length} Artikeln · Artikelnummern sind nach der Anlage schreibgeschützt. Nummernkreis: Warengruppe + zweistellige Folge (z. B. 21010).</p><div class="bp-table-scroll"><table><thead><tr><th>Nummer / Suchbegriff</th><th>Kurztext / Verkaufstext</th><th>Warengruppe</th><th>Artikelart</th><th title="Steuerklasse">St.</th><th>Einheit</th><th class="number">VK Standard</th><th>Status</th><th>Aktionen</th></tr></thead><tbody>${rows || '<tr><td colspan="9" class="bp-empty">Keine Artikel für diesen Filter.</td></tr>'}</tbody></table></div></section>`
	}

	function catalogGroupsView() {
		const areas = state.catalogAreas || []
		const areaSelect = (selected) => areas.map((area) => `<option value="${esc(area.key)}" ${area.key === selected ? 'selected' : ''}>${esc(area.key)} · ${esc(area.name)}</option>`).join('')
		const counts = {}
		for (const article of state.articles || []) counts[article.articleGroup] = (counts[article.articleGroup] || 0) + 1
		const row = (group = {}, isNew = false) => `<tr data-catalog-group="${esc(group.key || '')}" ${isNew ? 'data-new-group="1"' : ''}><td><input data-group-field="key" value="${esc(group.key || '')}" ${isNew ? 'placeholder="z. B. 240"' : 'readonly'} aria-label="Schlüssel"></td><td><input data-group-field="name" value="${esc(group.name || '')}" aria-label="Bezeichnung"></td><td><select data-group-field="areaKey">${areaSelect(group.areaKey || areas[0]?.key)}</select></td><td><input data-group-field="sortOrder" type="number" min="0" value="${Number(group.sortOrder || 0)}" aria-label="Sortierung"></td><td><select data-group-field="selectionRule">${catalogOption(state.selectionRules || [], group.selectionRule || 'MANY')}</select></td><td><select data-group-field="funeralScope">${catalogOption(state.funeralScopes || [], group.funeralScope || 'ALL')}</select></td><td><label class="bp-inline-check"><input data-group-field="active" type="checkbox" ${group.active !== false ? 'checked' : ''}> aktiv</label></td><td class="number">${isNew ? '' : counts[group.key] || 0}</td><td><span class="bp-row-actions"><button type="button" class="bp-secondary save-catalog-group">${isNew ? 'Anlegen' : 'Speichern'}</button>${isNew || counts[group.key] ? '' : '<button type="button" class="bp-danger delete-catalog-group">Löschen</button>'}</span></td></tr>`
		const areaRows = areas.map((area) => `<tr data-catalog-area="${esc(area.key)}"><td><b>${esc(area.key)}</b></td><td><input data-area-field="name" value="${esc(area.name)}" aria-label="Bezeichnung des Bereichs"></td><td><input data-area-field="sortOrder" type="number" min="0" value="${Number(area.sortOrder || 0)}" aria-label="Sortierung"></td><td><button type="button" class="bp-secondary save-catalog-area">Speichern</button></td></tr>`).join('')
		return `<section class="bp-panel bp-custom-table"><div class="bp-panel-head"><div><h3>Warengruppen</h3><p class="bp-muted">Der Schlüssel ist fest und wird von Artikeln, Variantenregeln und Fallpositionen referenziert; Bezeichnung, Sortierung und Regeln sind jederzeit änderbar. „Höchstens eine“ bzw. „genau eine“ Position gilt je Auftrag einschließlich Paketbestandteilen; „genau eine“ wird bei der Festschreibung geprüft. Der Bestattungsbezug blendet die Gruppe im Katalog passend zur Bestattungsart ein.</p></div></div>${catalogCsvBar('groups', 'Warengruppen (CSV für Excel)', 'Schlüssel, Bezeichnung, Bereich, Sortierung, Auswahlregel, Bestattungsbezug und Status. Neue Schlüssel werden angelegt, vorhandene aktualisiert.')}<div class="bp-table-scroll"><table><thead><tr><th>Schlüssel</th><th>Bezeichnung</th><th>Bereich</th><th>Sortierung</th><th>Auswahlregel</th><th>Bestattungsbezug</th><th>Status</th><th class="number">Artikel</th><th></th></tr></thead><tbody>${(state.catalogGroups || []).map((group) => row(group)).join('')}${row({}, true)}</tbody></table></div></section><section class="bp-panel bp-custom-table"><div class="bp-panel-head"><div><h3>Bereiche</h3><p class="bp-muted">Oberste Gliederungsebene des Katalogs (entspricht der ersten Ziffer des Nummernkreises).</p></div></div><div class="bp-table-scroll"><table><thead><tr><th>Schlüssel</th><th>Bezeichnung</th><th>Sortierung</th><th></th></tr></thead><tbody>${areaRows}</tbody></table></div></section>`
	}

	function priceListsView() {
		const lists = state.priceLists || []
		const selectedId = Number(state.selectedPriceListId || lists[0]?.id || 0)
		const selected = lists.find((list) => Number(list.id) === selectedId)
		const usedBranches = new Set(lists.map((list) => list.branchKey).filter(Boolean))
		const branchOptions = (state.branches || []).filter((branch) => !usedBranches.has(branch.key)).map((branch) => `<option value="${esc(branch.key)}">${esc(branch.name)}</option>`).join('')
		const items = Number(state.priceListItemsFor || 0) === selectedId ? state.priceListItems || [] : null
		const articleOptions = (state.articles || []).filter((article) => article.active && !(article.articleType === 'PAKET' && article.bom?.pricing === 'ITEMS')).sort((left, right) => String(left.articleNumber).localeCompare(String(right.articleNumber), 'de', { numeric: true })).map((article) => `<option value="${article.id}">${esc(article.articleNumber)} · ${esc(article.shortName)}</option>`).join('')
		const today = localDay()
		const itemRows = items === null ? '<tr><td colspan="6" class="bp-empty">Preise werden geladen …</td></tr>' : items.map((item) => `<tr class="${item.current ? 'bp-row-current' : ''}"><td><b>${esc(item.articleNumber)}</b> ${esc(item.shortName)}</td><td class="number">${formatMoney(item.priceCents)}</td><td>${esc(new Date(`${item.validFrom}T00:00:00`).toLocaleDateString('de-DE'))}</td><td>${item.validTo ? esc(new Date(`${item.validTo}T00:00:00`).toLocaleDateString('de-DE')) : 'unbefristet'}</td><td>${item.current ? '<b>gültig</b>' : item.validFrom > today ? 'geplant' : 'abgelaufen'}</td><td><button type="button" class="bp-danger delete-price-item" data-price-item="${item.id}">Löschen</button></td></tr>`).join('') || '<tr><td colspan="6" class="bp-empty">Noch keine Preise in dieser Preisliste.</td></tr>'
		return `<section class="bp-panel"><div class="bp-panel-head"><div><h3>Preislisten</h3><p class="bp-muted">Es gilt immer die einheitliche Standardpreisliste. Eine Preisliste je Niederlassung enthält nur abweichende Preise und hat für Fälle dieser Niederlassung Vorrang. Ein neuer Preis gilt ab dem gewählten Tag; der bisherige Preis endet automatisch am Vortag. Bereits erfasste Fallpositionen behalten ihren Preis.</p></div></div><div class="bp-form-grid"><label><span>Preisliste</span><select id="price-list-select">${lists.map((list) => `<option value="${list.id}" ${Number(list.id) === selectedId ? 'selected' : ''}>${esc(list.name)}${list.branchName ? ` (${esc(list.branchName)})` : ''} · ${list.itemCount} Preise${list.active ? '' : ' · inaktiv'}</option>`).join('')}</select></label>${branchOptions ? `<label><span>Preisliste für Niederlassung anlegen</span><span class="bp-row-actions"><select id="new-price-list-branch">${branchOptions}</select><button type="button" class="bp-secondary" id="create-price-list">Anlegen</button></span></label>` : ''}${selected && !selected.standard ? `<label><span>Bezeichnung</span><input id="price-list-name" value="${esc(selected.name)}"></label><label class="bp-inline-check"><input id="price-list-active" type="checkbox" ${selected.active ? 'checked' : ''}> aktiv</label><div class="bp-row-actions"><button type="button" class="bp-secondary" id="save-price-list">Preisliste speichern</button><button type="button" class="bp-danger" id="delete-price-list">Preisliste löschen</button></div>` : ''}</div>${selected ? catalogCsvBar('prices', `Preisliste „${selected.name}“ (CSV für Excel)`, 'Alle Preise dieser Liste mit Gültigkeit. Zeilen ohne „Gültig ab“ gelten ab heute; ein neuer Preis beendet den bisherigen am Vortag. „Löschen = ja“ entfernt den Preis mit diesem Beginn.') : ''}</section><section class="bp-panel"><div class="bp-panel-head"><div><h3>Preis erfassen</h3></div></div><form id="price-item-form" class="bp-form-grid"><label class="bp-span-2"><span>Artikel</span><select name="articleId" required><option value="">Artikel wählen</option>${articleOptions}</select></label><label><span>VK netto</span><input name="price" type="number" min="0" step="0.01" required></label><label><span>gültig ab</span><input name="validFrom" type="date" value="${today}" required></label><label><span>gültig bis (optional)</span><input name="validTo" type="date"></label><div class="bp-row-actions"><button class="bp-primary">Preis speichern</button></div></form><div class="bp-table-scroll"><table><thead><tr><th>Artikel</th><th class="number">VK netto</th><th>gültig ab</th><th>gültig bis</th><th>Status</th><th></th></tr></thead><tbody>${itemRows}</tbody></table></div></section>`
	}

	function supplierOptions(value = '') {
		return `<option value=""></option>${contactsByCategory('Lieferant').map((contact) => `<option value="${esc(contact.title)}" ${contact.title === value ? 'selected' : ''}>${esc(contact.title)}</option>`).join('')}`
	}

	function articleOptions(selectedId = 0) {
		return (state.articles || []).filter((article) => article.articleType !== 'PAKET' && article.articleType !== 'AUSLAGE' && (article.active || Number(article.id) === Number(selectedId))).sort((left, right) => String(left.articleNumber).localeCompare(String(right.articleNumber), 'de', { numeric: true })).map((article) => `<option value="${article.id}" ${Number(article.id) === Number(selectedId) ? 'selected' : ''}>${esc(article.articleNumber)} | ${esc(article.shortName)}</option>`).join('')
	}

	function packageComponentRows(items = []) {
		const rows = items.length ? items : [{ itemNo: 10, articleId: 0, quantity: 1, itemType: 'FIXED' }]
		return rows.map((item, index) => `<div class="bp-component-row bp-bom-row"><input class="bom-item-no" type="number" min="1" step="1" value="${Number(item.itemNo || (index + 1) * 10)}" aria-label="Positionsnummer"><select class="component-article" aria-label="Artikel"><option value="">Artikel wählen</option>${articleOptions(item.articleId)}</select><input class="component-quantity" type="number" min="0.001" step="0.001" value="${esc(item.quantity || 1)}" aria-label="Menge"><select class="bom-item-type" aria-label="Positionsart">${catalogOption(state.bomItemTypes || [{ value: 'FIXED', label: 'fest' }, { value: 'OPTIONAL', label: 'optional' }, { value: 'ALTERNATIVE', label: 'Alternative' }], item.itemType || 'FIXED')}</select><input class="bom-alt-group" value="${esc(item.altGroup || '')}" placeholder="Alternativgruppe (z. B. URNE)" aria-label="Alternativgruppe"><label class="bp-inline-check"><input class="bom-default" type="checkbox" ${item.isDefault ? 'checked' : ''}> Standard</label><input class="bom-credit" type="number" min="0" step="0.01" value="${((Number(item.creditCents || 0)) / 100).toFixed(2)}" title="Minderpreis bei Abwahl (nur optionale Positionen, Festpreis-Paket)" aria-label="Minderpreis bei Abwahl"><button type="button" class="bp-danger remove-component">Entfernen</button></div>`).join('')
	}

	function showArticleForm(item = null) {
		const today = localDay()
		const values = item || { articleType: 'DIENSTLEISTUNG', taxClass: 'V', articleGroup: (state.catalogGroups || [])[0]?.key || '', unit: 'PAUSCHAL', quantityDecimals: 0, active: true, purchasePriceCents: 0, salesPriceCents: 0, priceOnEntry: false, guidePriceCents: null, bom: null }
		const units = (state.quantityUnits?.length ? state.quantityUnits : Object.entries(unitLabels).map(([value, label]) => ({ value, label })))
		const bom = values.bom || { pricing: 'HEADER', printMode: 'ITEMS_NO_PRICES', items: [] }
		root.insertAdjacentHTML('beforeend', `<div class="bp-modal"><form id="article-form" class="bp-wide-modal"><div class="bp-panel-head"><div><h2>${item ? `Artikel ${esc(item.articleNumber)} bearbeiten` : 'Artikel anlegen'}</h2><p class="bp-muted">Preise werden netto gepflegt. Steuersatz und Positionstyp ergeben sich aus Steuerklasse und Artikelart; der Steuersatz folgt dem Länderprofil der Niederlassung.</p></div><button type="button" class="bp-secondary" id="cancel-article">Schließen</button></div><div class="bp-form-grid">
			<label><span>Warengruppe</span><select name="articleGroup" required>${groupSelectOptions(values.articleGroup)}</select></label>
			<label><span>Artikelnummer</span><input name="articleNumber" value="${esc(values.articleNumber || '')}" ${item ? 'readonly title="Nach der Anlage schreibgeschützt"' : 'required placeholder="wird aus der Warengruppe vorgeschlagen"'}></label>
			<label><span>Suchbegriff</span><input name="searchTerm" value="${esc(values.searchTerm || '')}" maxlength="60" placeholder="z. B. URNE-STD"></label>
			<label><span>Artikelart</span><select name="articleType">${catalogOption(state.articleTypes || [], values.articleType)}</select></label>
			<label class="bp-span-2"><span>Kurztext</span><input name="shortName" value="${esc(values.shortName || '')}" maxlength="180" required></label>
			<label class="bp-span-2"><span>Verkaufstext (Auftrag, Rechnung)</span><textarea name="longText" rows="2">${esc(values.longText || '')}</textarea></label>
			<label class="bp-span-2"><span>Interner Hinweis (wird nicht gedruckt)</span><textarea name="internalNote" rows="2">${esc(values.internalNote || '')}</textarea></label>
			<label><span>Steuerklasse</span><select name="taxClass">${(state.taxClasses || []).map((entry) => `<option value="${esc(entry.value)}" ${entry.value === values.taxClass ? 'selected' : ''}>${esc(entry.value)} – ${esc(entry.label)} (${entry.rate} % DE)</option>`).join('')}</select><small>A = Auslage im Namen der Angehörigen (durchlaufender Posten, ohne USt). Fremdleistungen, die im eigenen Namen weiterberechnet werden, sind V.</small></label>
			<label><span>Mengeneinheit</span><select name="unit">${units.map((unit) => `<option value="${esc(unit.value)}" ${unit.value === (values.unit || 'STK') ? 'selected' : ''}>${esc(unit.value)} – ${esc(unit.label)}</option>`).join('')}</select><small>Einheiten werden in der Werteliste „Mengeneinheiten“ gepflegt.</small></label>
			<label><span>Nachkommastellen der Menge</span><select name="quantityDecimals">${[0, 1, 2, 3].map((value) => `<option value="${value}" ${value === Number(values.quantityDecimals || 0) ? 'selected' : ''}>${value}${value === 0 ? ' (nur ganze Mengen)' : ''}</option>`).join('')}</select></label>
			<label><span>VK netto (Standardpreisliste)</span><input name="salesPrice" ${PRICE_INPUT_ATTRS} value="${formatPriceInput(values.salesPriceCents || 0)}"><small>${values.hasPrice ? `gültig seit ${esc(new Date(`${values.priceValidFrom}T00:00:00`).toLocaleDateString('de-DE'))}` : 'noch kein Preis'} · Abweichungen je Niederlassung unter „Preislisten“.</small></label>
			<label><span>Preis gültig ab</span><input name="priceValidFrom" type="date" value="${today}"><small>Nur relevant, wenn sich der Preis ändert; der bisherige Preis endet am Vortag.</small></label>
			<label class="bp-inline-check"><input name="priceOnEntry" type="checkbox" ${values.priceOnEntry ? 'checked' : ''}> Preis im Fall erfassen (z. B. Gebühren laut Bescheid)</label>
			<label><span>Richtwert netto (optional)</span><input name="guidePrice" ${PRICE_INPUT_ATTRS} value="${values.guidePriceCents !== null && values.guidePriceCents !== undefined ? formatPriceInput(values.guidePriceCents) : ''}"><small>Orientierung bei der Erfassung; der tatsächliche Preis ist vor der Festschreibung Pflicht.</small></label>
			<label><span>Preisart im Auftrag</span><select name="priceBasis">${priceBasisOptions(values.priceBasis || defaultPriceBasis(values.articleType, values.priceOnEntry, values.guidePriceCents))}</select><small>${esc(PRICE_BASIS_HELP)}</small></label>
			<label><span>Standardlieferant</span><select name="supplierContact">${supplierOptions(values.supplierContact)}</select></label>
			<label><span>EK-Preis netto</span><input name="purchasePrice" ${PRICE_INPUT_ATTRS} value="${formatPriceInput(values.purchasePriceCents || 0)}"></label>
			<label><span>Foto (JPG, PNG, WebP)</span><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"><small>${esc(values.photoPath || 'Noch kein Foto hinterlegt')}</small></label>
			<label class="bp-inline-check"><input name="active" type="checkbox" ${values.active ? 'checked' : ''}> Aktiv und im Auftrag auswählbar</label>
		</div><section id="package-components" class="bp-package-components ${values.articleType === 'PAKET' ? '' : 'bp-hidden'}"><div class="bp-panel-head"><div><h3>Stückliste</h3><p class="bp-muted">Positionen sind fest, optional (im Fall abwählbar) oder Teil einer Alternativgruppe (genau eine wird geliefert, eine ist Standard). Pakete enthalten keine weiteren Pakete und keine Auslagen. Bei Festpreis trägt eine feste Position mit Menge 1 die Rundung der anteiligen Preisverteilung.</p></div><button type="button" class="bp-secondary" id="add-component">+ Position</button></div><div class="bp-form-grid"><label><span>Preisfindung</span><select name="bomPricing">${catalogOption(state.bomPricing || [], bom.pricing)}</select><small>Festpreis: der VK des Paketartikels, anteilig auf die Bestandteile verteilt. Summe: die Preise der Bestandteile.</small></label><label><span>Druck auf Auftrag und Rechnung</span><select name="bomPrintMode">${catalogOption(state.printModes || [], bom.printMode)}</select></label></div><div class="bp-bom-head"><span>Pos.</span><span>Artikel</span><span>Menge</span><span>Art</span><span>Alternativgruppe</span><span>Standard</span><span>Minderpreis</span><span></span></div><div id="component-rows">${packageComponentRows(bom.items || [])}</div></section><div class="bp-modal-actions"><span class="bp-muted">Änderungsdatum: ${esc(values.updatedAt || 'wird beim Speichern gesetzt')}</span><button type="button" class="bp-secondary" id="abort-article">Abbrechen</button><button class="bp-primary">Artikel speichern</button></div></form></div>`)
		const form = document.getElementById('article-form')
		const bindRemove = () => form.querySelectorAll('.remove-component').forEach((button) => { button.onclick = () => { button.closest('.bp-component-row').remove() } })
		bindRemove()
		const syncTypeFields = () => {
			const isPackage = form.elements.articleType.value === 'PAKET'
			document.getElementById('package-components').classList.toggle('bp-hidden', !isPackage)
			form.elements.taxClass.disabled = isPackage
			if (!item && form.elements.articleType.value === 'AUSLAGE') { form.elements.taxClass.value = 'A'; form.elements.priceOnEntry.checked = true }
			// 0.89.5: Preisart nach Artikelart vorbelegen (nur bei neuen Artikeln)
			if (!item) form.elements.priceBasis.value = defaultPriceBasis(form.elements.articleType.value, form.elements.priceOnEntry.checked, priceCents(form.elements.guidePrice.value))
		}
		form.elements.articleType.onchange = syncTypeFields
		syncTypeFields()
		let numberSuggested = !item
		const suggestNumber = async () => {
			if (item || !numberSuggested) return
			try { const result = await api(`${articleUrl()}/next-number?group=${encodeURIComponent(form.elements.articleGroup.value)}`, { feedback: false }); if (numberSuggested) form.elements.articleNumber.value = result.articleNumber || '' } catch { /* Vorschlag ist optional. */ }
		}
		form.elements.articleNumber.addEventListener('input', () => { numberSuggested = form.elements.articleNumber.value.trim() === '' })
		form.elements.articleGroup.onchange = suggestNumber
		suggestNumber()
		// „Abbrechen“ und „Schließen“ verwerfen alle Eingaben; gespeichert wird nur über „Artikel speichern“.
		const closeArticleForm = () => form.closest('.bp-modal')?.remove()
		document.getElementById('cancel-article').onclick = closeArticleForm
		document.getElementById('abort-article').onclick = closeArticleForm
		form.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); closeArticleForm() } })
		document.getElementById('add-component').onclick = () => { const next = (Math.max(0, ...[...form.querySelectorAll('.bom-item-no')].map((input) => Number(input.value || 0))) + 10); document.getElementById('component-rows').insertAdjacentHTML('beforeend', packageComponentRows([{ itemNo: next, articleId: 0, quantity: 1, itemType: 'FIXED' }])); bindRemove() }
		form.onsubmit = async (event) => {
			event.preventDefault()
			const formData = new FormData(form)
			const article = Object.fromEntries(formData)
			delete article.photo; delete article.bomPricing; delete article.bomPrintMode
			article.active = form.elements.active.checked
			article.priceOnEntry = form.elements.priceOnEntry.checked
			article.quantityDecimals = Number(article.quantityDecimals)
			article.taxClass = form.elements.taxClass.value
			if (article.articleType === 'PAKET') {
				article.bom = { pricing: form.elements.bomPricing.value, printMode: form.elements.bomPrintMode.value, items: [...form.querySelectorAll('.bp-bom-row')].map((row) => ({ itemNo: Number(row.querySelector('.bom-item-no').value || 0), articleId: Number(row.querySelector('.component-article').value || 0), quantity: Number(row.querySelector('.component-quantity').value || 1), itemType: row.querySelector('.bom-item-type').value, altGroup: row.querySelector('.bom-alt-group').value.trim(), isDefault: row.querySelector('.bom-default').checked, creditCents: Math.round(Number(row.querySelector('.bom-credit').value || 0) * 100) })).filter((entry) => entry.articleId) }
			}
			try {
				const saved = await api(item ? `${articleUrl()}/${item.id}` : articleUrl(), { method: item ? 'PUT' : 'POST', body: new URLSearchParams({ article: JSON.stringify(article), components: '[]' }) })
				if (formData.get('photo')?.size) { const upload = new FormData(); upload.append('file', formData.get('photo')); await api(`${articleUrl()}/${saved.id}/photo`, { method: 'POST', body: upload }) }
				await reloadCatalog()
				root.querySelector('.bp-modal').remove()
				render()
			} catch (error) { notifyError(error.message) }
		}
	}

	async function loadPriceListItems() {
		const lists = state.priceLists || []
		const id = Number(state.selectedPriceListId || lists[0]?.id || 0)
		if (!id) return
		state.selectedPriceListId = id
		state.priceListItems = await api(`${ctx.apiBase}/price-lists/${id}/items`, { feedback: false })
		state.priceListItemsFor = id
	}

	function bindArticleAdministration() {
		root.querySelectorAll('[data-catalog-admin-tab]').forEach((button) => button.addEventListener('click', async () => {
			state.catalogAdminTab = button.dataset.catalogAdminTab
			if (state.catalogAdminTab === 'prices') { try { await loadPriceListItems() } catch (error) { notifyError(error.message) } }
			if (state.catalogAdminTab === 'forms') { state.orderFormEditor = null; try { await ctx.loadOrderForms() } catch (error) { notifyError(error.message) } }
			render()
		}))
		if ((state.catalogAdminTab || 'articles') === 'prices' && Number(state.priceListItemsFor || 0) !== Number(state.selectedPriceListId || state.priceLists?.[0]?.id || 0)) loadPriceListItems().then(render).catch((error) => notifyError(error.message))
		const filterBar = document.getElementById('catalog-admin-filter')
		filterBar?.querySelectorAll('input, select').forEach((control) => control.addEventListener(control.tagName === 'INPUT' ? 'input' : 'change', () => {
			const filter = { query: '', area: 'ALL', group: 'ALL', type: 'ALL', status: 'ACTIVE', ...(state.catalogAdminFilter || {}) }
			filter[control.name] = control.value
			if (control.name === 'area') filter.group = 'ALL'
			state.catalogAdminFilter = filter
			clearTimeout(filterBar._timer)
			filterBar._timer = setTimeout(() => { render(); const input = document.querySelector(`#catalog-admin-filter [name="${control.name}"]`); if (control.tagName === 'INPUT' && input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length) } }, control.tagName === 'INPUT' ? 200 : 0)
		}))
		root.querySelectorAll('.save-catalog-group').forEach((button) => button.addEventListener('click', async () => {
			const row = button.closest('[data-catalog-group]')
			const value = (name) => row.querySelector(`[data-group-field="${name}"]`)
			const group = { key: value('key').value.trim().toUpperCase(), name: value('name').value.trim(), areaKey: value('areaKey').value, sortOrder: Number(value('sortOrder').value || 0), selectionRule: value('selectionRule').value, funeralScope: value('funeralScope').value, active: value('active').checked }
			const isNew = row.dataset.newGroup === '1'
			try {
				const catalog = await api(isNew ? `${articleGroupUrl()}` : `${articleGroupUrl()}/${encodeURIComponent(group.key)}`, { method: isNew ? 'POST' : 'PUT', body: new URLSearchParams({ group: JSON.stringify(group) }) })
				applyCatalog(catalog); notifySuccess(isNew ? `Warengruppe ${group.key} angelegt.` : `Warengruppe ${group.key} gespeichert.`); render()
			} catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.delete-catalog-group').forEach((button) => button.addEventListener('click', async () => {
			const key = button.closest('[data-catalog-group]').dataset.catalogGroup
			if (!await confirmAction(`Warengruppe ${key} löschen? Das ist nur möglich, solange keine Artikel oder Variantenregeln sie verwenden.`, { title: 'Warengruppe löschen', confirmLabel: 'Löschen', danger: true })) return
			try { applyCatalog(await api(`${articleGroupUrl()}/${encodeURIComponent(key)}`, { method: 'DELETE' })); render() } catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.save-catalog-area').forEach((button) => button.addEventListener('click', async () => {
			const row = button.closest('[data-catalog-area]')
			try { applyCatalog(await api(`${ctx.apiBase}/article-areas/${encodeURIComponent(row.dataset.catalogArea)}`, { method: 'PUT', body: new URLSearchParams({ area: JSON.stringify({ name: row.querySelector('[data-area-field="name"]').value, sortOrder: Number(row.querySelector('[data-area-field="sortOrder"]').value || 0) }) }) })); notifySuccess('Bereich gespeichert.'); render() } catch (error) { notifyError(error.message) }
		}))
		document.getElementById('price-list-select')?.addEventListener('change', async (event) => { state.selectedPriceListId = Number(event.target.value); try { await loadPriceListItems() } catch (error) { notifyError(error.message) } render() })
		document.getElementById('create-price-list')?.addEventListener('click', async () => {
			try {
				const created = await api(`${ctx.apiBase}/price-lists`, { method: 'POST', body: new URLSearchParams({ branchKey: document.getElementById('new-price-list-branch').value }) })
				state.priceLists = await api(`${ctx.apiBase}/price-lists`, { feedback: false }); state.selectedPriceListId = created.id; await loadPriceListItems(); render()
			} catch (error) { notifyError(error.message) }
		})
		document.getElementById('save-price-list')?.addEventListener('click', async () => {
			try { await api(`${ctx.apiBase}/price-lists/${state.selectedPriceListId}`, { method: 'PUT', body: new URLSearchParams({ priceList: JSON.stringify({ name: document.getElementById('price-list-name').value, active: document.getElementById('price-list-active').checked }) }) }); state.priceLists = await api(`${ctx.apiBase}/price-lists`, { feedback: false }); render() } catch (error) { notifyError(error.message) }
		})
		document.getElementById('delete-price-list')?.addEventListener('click', async () => {
			if (!await confirmAction('Diese Preisliste mit allen ihren Preisen löschen? Fälle der Niederlassung verwenden danach die Standardpreisliste; bereits erfasste Positionen bleiben unverändert.', { title: 'Preisliste löschen', confirmLabel: 'Löschen', danger: true })) return
			try { await api(`${ctx.apiBase}/price-lists/${state.selectedPriceListId}`, { method: 'DELETE' }); state.priceLists = await api(`${ctx.apiBase}/price-lists`, { feedback: false }); state.selectedPriceListId = state.priceLists[0]?.id || 0; await loadPriceListItems(); render() } catch (error) { notifyError(error.message) }
		})
		document.getElementById('price-item-form')?.addEventListener('submit', async (event) => {
			event.preventDefault()
			const form = event.target
			try {
				state.priceListItems = await api(`${ctx.apiBase}/price-lists/${state.selectedPriceListId}/items`, { method: 'PUT', body: new URLSearchParams({ articleId: form.elements.articleId.value, price: form.elements.price.value, validFrom: form.elements.validFrom.value, validTo: form.elements.validTo.value }) })
				state.priceListItemsFor = Number(state.selectedPriceListId)
				await reloadCatalog(); notifySuccess('Preis gespeichert.'); render()
			} catch (error) { notifyError(error.message) }
		})
		root.querySelectorAll('.delete-price-item').forEach((button) => button.addEventListener('click', async () => {
			if (!await confirmAction('Diesen Preis löschen? Ohne gültigen Preis gilt die Standardpreisliste bzw. der Artikel hat keinen Preis.', { title: 'Preis löschen', confirmLabel: 'Löschen', danger: true })) return
			try { await api(`${ctx.apiBase}/price-list-items/${button.dataset.priceItem}`, { method: 'DELETE' }); await loadPriceListItems(); await reloadCatalog(); render() } catch (error) { notifyError(error.message) }
		}))
		const csvUrl = (kind) => kind === 'groups' ? `${ctx.apiBase}/article-groups` : kind === 'prices' ? `${ctx.apiBase}/price-lists/${Number(state.selectedPriceListId || (state.priceLists || [])[0]?.id || 0)}` : articleUrl()
		root.querySelectorAll('[data-csv-export]').forEach((button) => button.addEventListener('click', async () => {
			const kind = button.dataset.csvExport
			try { await download(`${csvUrl(kind)}/export.csv`, kind === 'groups' ? 'Bestatter-Warengruppen.csv' : kind === 'prices' ? 'Bestatter-Preisliste.csv' : 'Bestatter-Leistungskatalog.csv') } catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('[data-csv-import]').forEach((button) => button.addEventListener('click', () => {
			const input = document.getElementById('catalog-csv-file'); input.dataset.kind = button.dataset.csvImport; input.value = ''; input.click()
		}))
		document.getElementById('new-article')?.addEventListener('click', () => showArticleForm())
		root.querySelectorAll('.edit-article').forEach((button) => button.addEventListener('click', () => showArticleForm(state.articles.find((article) => article.id === Number(button.dataset.articleId)))))
		root.querySelectorAll('.delete-article').forEach((button) => button.addEventListener('click', async () => {
			if (!await confirmAction('Artikel wirklich entfernen? Bei Verwendung in einem Fall oder einer Stückliste wird er zum Schutz der Historie nur deaktiviert.', { title: 'Artikel entfernen', confirmLabel: 'Entfernen', danger: true })) return
			try { await api(`${articleUrl()}/${button.dataset.articleId}`, { method: 'DELETE' }); await reloadCatalog(); render() } catch (error) { notifyError(error.message) }
		}))
		document.getElementById('catalog-csv-file')?.addEventListener('change', async (event) => {
			if (!event.target.files.length) return
			const kind = event.target.dataset.kind || 'articles'
			const body = new FormData(); body.append('file', event.target.files[0])
			const labels = { articles: 'Leistungskatalog', groups: 'Warengruppen', prices: 'Preisliste' }
			try {
				const result = await api(`${csvUrl(kind)}/import`, { method: 'POST', body, feedback: false, loadingLabel: `${labels[kind]} wird aus CSV aktualisiert …` })
				applyCatalog(result)
				if (kind === 'prices') { state.priceLists = result.lists || state.priceLists; state.priceListItems = result.items || []; state.priceListItemsFor = Number(state.selectedPriceListId || (state.priceLists || [])[0]?.id || 0) }
				notifySuccess(kind === 'groups' ? `${result.created} Warengruppen angelegt, ${result.updated} aktualisiert.` : kind === 'prices' ? `${result.saved} Preise gespeichert, ${result.unchanged} unverändert, ${result.deleted} gelöscht.` : `${result.imported} Artikel wurden importiert oder aktualisiert; ${result.deleted || 0} wurden gelöscht oder deaktiviert.`)
				render()
			} catch (error) { notifyError(error.message) }
			event.target.value = ''
		})
	}


	return { branchesView, catalogAdminView, invoiceSettingsView, assistantSettingsView, reportingView, loadReportingSummary, operationsCockpitView, loadOperationsCockpit, bindOperationsCockpit, bindReporting, loadCommercial, commercialVersionPanel, financesPanel, administration, articleOptions, packageComponentRows, supplierOptions, showArticleForm, bindArticleAdministration, bindIncomingInvoices, bindAssistantSettings, loadSystemCheck, bindSystemCheck, loadBackups, bindBackupRestore, loadOnboarding, bindOnboarding }
}
