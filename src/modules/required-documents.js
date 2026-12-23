/**
 * 0.92.23: Erforderliche Unterlagen je Familienstand – Liste im Reiter „Dokumente“ (Gruppe „Offen“), Kennzeichen
 * „Unterlagen vollständig“, Liste für Angehörige, Kennzeichnung fehlender Stammdatenfelder, Customizing-Seite
 * „Erforderliche Unterlagen“ sowie „Angaben aus Dokument lesen“ (Abgleich mit den Stammdaten).
 *
 * Die Auswertung liefert der Server (RequiredDocumentRules) mit der Vollständigkeitsprüfung
 * (state.caseCompleteness.requiredDocuments); die Oberfläche rechnet nicht selbst nach.
 */
import { fileIcon } from './icons.js'
import { readableDocument } from './documents-list.js'

export const STATE_CLASSES = {
	OFFEN: 'bp-status-warning', UNKLAR: 'bp-status-warning', ANGEFORDERT: 'bp-status-info', ORIGINAL: 'bp-status-ok', SCAN: 'bp-status-ok',
	ERFASST: 'bp-status-ok', NICHT_VORHANDEN: '', ENTFAELLT: '',
}

const CIVIL_STATUS_FIELDS = {
	verheiratet: ['marriage_date', 'marriage_place'],
	verwitwet: ['marriage_date', 'marriage_place', 'spouse_date_of_death'],
	geschieden: ['marriage_date', 'marriage_place', 'divorce_date'],
	lebenspartnerschaft: ['partnership_date'],
}
export const NEEDED_FIELD_LABELS = {
	civil_status: 'Familienstand', marriage_date: 'Datum der Eheschließung', marriage_place: 'Ort der Eheschließung', spouse_date_of_death: 'Todesdatum Ehepartner/in',
	divorce_date: 'Datum der Scheidung / Aufhebung', partnership_date: 'Datum der Begründung der Lebenspartnerschaft', social_security_number: 'Rentenversicherungsnummer',
	health_insurance: 'Krankenkasse', health_insurance_number: 'Versichertennummer',
}

/** Familienstand als Schlüssel wie RequiredDocumentRules::civilStatus ('' = unbekannt). */
export function civilStatusKey(data = {}) {
	const value = String(data.civil_status || '').trim().toLocaleLowerCase('de-DE')
	if (value.includes('lebenspartner')) return 'lebenspartnerschaft'
	return ['ledig', 'verheiratet', 'verwitwet', 'geschieden'].includes(value) ? value : ''
}

/**
 * Stammdatenfelder, die für Familienstand und Unterlagen gebraucht werden und leer sind (Kennzeichnung in den Stammdaten).
 * Gleiche Regel wie RequiredDocumentRules::missingFields; evaluation (vom Server) entscheidet über die Versichertenkarte.
 */
export function missingMasterFields(data = {}, evaluation = null) {
	if (evaluation && evaluation.applicable === false) return []
	if (evaluation?.complete) return []
	const has = (key) => String(data[key] ?? '').trim() !== ''
	const status = civilStatusKey(data)
	const keys = status ? [...(CIVIL_STATUS_FIELDS[status] || [])] : ['civil_status']
	const pension = String(data.receives_pension ?? '') !== '0' // wie RequiredDocumentRules::pension
	if (pension && !has('pension_insurance_number')) keys.push('social_security_number')
	const card = !evaluation || (evaluation.items || []).some((item) => item.key === 'KRANKENVERSICHERTENKARTE')
	if (card) keys.push('health_insurance', 'health_insurance_number')
	return keys.filter((key) => !has(key))
}

/** Kurzfassung „4 von 9 Unterlagen“, offene Pflicht- und Kann-Unterlagen. */
export function summary(evaluation = null) {
	if (!evaluation || evaluation.applicable === false) return null
	const open = Number(evaluation.openRequired || 0) + Number(evaluation.openOptional || 0)
	return { done: Number(evaluation.done || 0), total: Number(evaluation.total || 0), open: evaluation.complete ? 0 : open, openRequired: evaluation.complete ? 0 : Number(evaluation.openRequired || 0), complete: Boolean(evaluation.complete), ready: Boolean(evaluation.ready) }
}

/** Dokumentarten der Unterlagenliste – deren Ablaufschritte „Dokument eingegangen“ erscheinen nicht doppelt unter „Offen“. */
export function checklistKinds(evaluation = null) {
	return new Set((evaluation?.items || []).map((item) => String(item.documentKind || '').toUpperCase()).filter(Boolean))
}

/** Vorlagen, vor deren Erzeugung fehlende Unterlagen für das Standesamt angezeigt werden (nur Warnung). */
export const REGISTRY_TEMPLATES = ['STERBEFALLANZEIGE_STANDESAMT', 'UEBERGABE_STANDESAMT']

/** Offene Unterlagen für das Standesamt (Warnung vor der Sterbefallanzeige). */
export function openRegistryDocuments(evaluation = null) {
	if (!evaluation || evaluation.applicable === false || evaluation.complete) return []
	return (evaluation.items || []).filter((item) => item.open && item.purpose === 'STANDESAMT').map((item) => item.name)
}

export function createRequiredDocumentsModule(ctx) {
	const { root, state, apiBase } = ctx
	const api = (...args) => ctx.api(...args)
	const esc = (...args) => ctx.esc(...args)
	const render = (...args) => ctx.render(...args)
	const notifyError = (...args) => ctx.notifyError(...args)
	const notifySuccess = (...args) => ctx.notifySuccess(...args)
	const caseUrl = () => `${apiBase}/cases/${Number(state.currentCase?.id || 0)}`

	/** Auswertung des geöffneten Falls (aus der Vollständigkeitsprüfung). */
	function evaluation() {
		const completeness = state.caseCompleteness
		if (!completeness || Number(completeness.caseId) !== Number(state.currentCase?.id)) return null
		return completeness.requiredDocuments || null
	}

	async function afterChange(result, message = '') {
		const caseId = Number(state.currentCase?.id || 0)
		if (result?.case) state.currentCase = { ...state.currentCase, ...result.case }
		try { state.caseCompleteness = await api(`${apiBase}/cases/${caseId}/completeness`, { feedback: false, loadingLabel: false }) } catch (_) { /* Anzeige bleibt bis zum nächsten Laden */ }
		await Promise.all([ctx.loadProcess ? ctx.loadProcess(caseId).catch(() => null) : null, ctx.loadRecordType ? ctx.loadRecordType('task', caseId).catch(() => null) : null])
		render()
		if (message) notifySuccess(message)
	}

	async function updateItem(key, item, message) {
		try {
			const result = await api(`${caseUrl()}/required-documents/${encodeURIComponent(key)}`, { method: 'PUT', feedback: false, body: new URLSearchParams({ item: JSON.stringify(item), expectedUpdatedAt: state.currentCase?.updatedAt || '' }) })
			await afterChange(result, message)
		} catch (error) { notifyError(error.message) }
	}

	// ------------------------------------------------------------------ Reiter „Dokumente“

	function row(item) {
		const done = item.done
		const chip = `<span class="bp-status ${STATE_CLASSES[item.state] || ''}">${esc(item.stateLabel)}</span>`
		const meta = [item.receivedAt ? `eingegangen ${esc(germanDay(item.receivedAt))}` : '', item.requestedFrom ? `angefordert bei ${esc(item.requestedFrom)}` : '', item.note ? esc(item.note) : '', item.changedBy && !item.receivedAt ? `${esc(item.changedBy)}${item.date ? `, ${esc(germanDay(item.date))}` : ''}` : ''].filter(Boolean).join(' · ')
		const fieldItem = !item.documentKind
		const actions = []
		if (!done && item.requirement === 'OPTIONAL' && item.answer === '' && !fieldItem) {
			actions.push(`<span class="bp-reqdoc-question">Vorhanden?</span><button type="button" class="bp-link-button" data-reqdoc-answer="${esc(item.key)}" data-answer="JA">ja</button><button type="button" class="bp-link-button" data-reqdoc-answer="${esc(item.key)}" data-answer="NEIN">nein</button>`)
		}
		if (!done && fieldItem) actions.push('<button type="button" class="bp-link-button" data-case-tab="master">Stammdaten öffnen</button>')
		if (!done && !fieldItem && (item.requirement === 'REQUIRED' || item.answer === 'JA')) actions.push(`<button type="button" class="bp-link-button" data-expected-upload="${esc(item.documentKind)}">Hochladen</button>`)
		const menu = [
			!done && !fieldItem ? `<button type="button" data-reqdoc-status="${esc(item.key)}" data-status="ANGEFORDERT">Angefordert …</button>` : '',
			!done && !fieldItem ? `<button type="button" data-reqdoc-status="${esc(item.key)}" data-status="ORIGINAL">Original liegt vor</button>` : '',
			!done && item.requirement === 'OPTIONAL' && !fieldItem ? `<button type="button" data-reqdoc-status="${esc(item.key)}" data-status="NICHT_VORHANDEN">Gibt es nicht</button>` : '',
			!done ? `<button type="button" data-reqdoc-status="${esc(item.key)}" data-status="ENTFAELLT">Entfällt …</button>` : '',
			item.status !== 'OFFEN' || item.answer !== '' ? `<button type="button" data-reqdoc-status="${esc(item.key)}" data-status="OFFEN">Zurücksetzen</button>` : '',
		].filter(Boolean).join('')
		const more = menu ? `<details class="bp-doc-more"><summary class="bp-icon-action" aria-label="Weitere Angaben zu ${esc(item.name)}" title="Weitere Angaben">⋮</summary><div class="bp-doc-menu" role="menu">${menu}</div></details>` : ''
		const hint = [item.requirementLabel, item.alternatives ? `ersatzweise: ${item.alternatives}` : ''].filter(Boolean).join(' · ')
		return `<article class="bp-doc-row bp-reqdoc-row ${done ? 'is-done' : ''}" data-reqdoc-key="${esc(item.key)}"><span class="bp-doc-row-icon">${fileIcon}</span><span class="bp-doc-row-name"><b>${esc(item.name)}</b><small class="bp-muted">${esc(hint)}</small></span>${chip}<span class="bp-doc-row-meta">${meta || '–'}</span><span class="bp-doc-row-actions">${actions.join('')}${more}</span></article>`
	}

	/** Abschnitt „Unterlagen der Angehörigen“ am Anfang der Gruppe „Offen“ (itemHtml = Zeilenhülle der Dokumentliste). */
	function requiredDocumentsSection(itemHtml = (group, text, html) => html, searchText = (...parts) => parts.join(' ').toLocaleLowerCase('de-DE')) {
		const data = evaluation()
		if (!data || data.applicable === false) return ''
		const info = summary(data)
		const status = data.civilStatusKnown ? `Familienstand: ${esc(data.civilStatusLabel)}` : '<span class="bp-warning-text">Familienstand fehlt – die Liste zeigt nur Unterlagen, die immer gebraucht werden.</span> <button type="button" class="bp-link-button" data-case-tab="master">Stammdaten öffnen</button>'
		const completeBanner = data.complete ? `<p class="bp-reqdoc-complete">Als vollständig gekennzeichnet${data.completeBy ? ` von ${esc(data.completeBy)}` : ''}${data.completeAt ? ` am ${esc(germanDay(data.completeAt))}` : ''}${data.completeNote ? ` – ${esc(data.completeNote)}` : ''}.</p>` : ''
		const head = `<div class="bp-reqdoc-head"><div><h4>Unterlagen der Angehörigen</h4><small class="bp-muted">${status} · ${info.done} von ${info.total} erledigt${info.openRequired ? ` · <b>${info.openRequired} Pflicht offen</b>` : ''}</small></div><div class="bp-row-actions"><button type="button" class="bp-secondary" data-reqdoc-print>Liste für Angehörige</button><button type="button" class="${data.complete ? 'bp-secondary' : 'bp-primary'}" data-reqdoc-complete="${data.complete ? '0' : '1'}">${data.complete ? 'Kennzeichen zurücknehmen' : 'Unterlagen vollständig'}</button></div></div>${completeBanner}`
		const rows = (data.items || []).map((item) => itemHtml('open', searchText(item.name, item.stateLabel, item.requirementLabel, 'unterlage'), row(item))).join('')
		return `<div class="bp-reqdoc" data-reqdoc>${head}${rows || '<p class="bp-empty">Für diesen Familienstand ist keine Unterlage hinterlegt (Customizing → Erforderliche Unterlagen).</p>'}</div>`
	}

	/** Zeile „Unterlagen 4 von 9“ für die Übersicht (Karte „Verstorbene“). */
	function glanceDocuments() {
		const info = summary(evaluation())
		if (!info) return null
		return { text: info.complete ? 'vollständig (gekennzeichnet)' : `${info.done} von ${info.total}${info.openRequired ? ` · ${info.openRequired} Pflicht offen` : ''}`, missing: info.complete ? [] : (evaluation().openRequiredNames || []) }
	}

	async function changeStatus(key, status) {
		const item = (evaluation()?.items || []).find((entry) => entry.key === key)
		if (!item) return
		if (status === 'ENTFAELLT') {
			const note = await ctx.promptAction(`Warum entfällt „${item.name}“?`, item.waiver || '', { title: 'Unterlage entfällt', label: 'Begründung', required: !item.waiver, multiline: true, help: item.waiver ? 'Vorschlag aus der Liste – bei Bedarf ändern.' : '' })
			if (note === null) return
			await updateItem(key, { status, note: note || item.waiver, answer: item.answer }, `„${item.name}“ entfällt.`)
			return
		}
		if (status === 'ANGEFORDERT') {
			const from = await ctx.promptAction(`Bei wem wurde „${item.name}“ angefordert?`, item.requestedFrom || '', { title: 'Unterlage angefordert', label: 'Angefordert bei (z. B. Standesamt, Angehörige)', required: false })
			if (from === null) return
			await updateItem(key, { status, requestedFrom: from, answer: item.answer === 'NEIN' ? '' : item.answer }, `„${item.name}“ als angefordert vermerkt.`)
			return
		}
		const messages = { ORIGINAL: `„${item.name}“: Original liegt vor.`, NICHT_VORHANDEN: `„${item.name}“ gibt es nicht.`, OFFEN: `„${item.name}“ zurückgesetzt.` }
		await updateItem(key, status === 'OFFEN' ? { status: 'OFFEN', answer: '', note: '', requestedFrom: '' } : { status, answer: status === 'NICHT_VORHANDEN' ? 'NEIN' : item.answer }, messages[status] || '')
	}

	async function toggleComplete(on) {
		const data = evaluation()
		if (!data) return
		let note = ''
		if (on) {
			const open = data.openRequiredNames || []
			const result = await ctx.promptAction(open.length ? `Es fehlen noch Pflichtunterlagen: ${open.join(', ')}. Bitte begründen, warum die Unterlagen trotzdem vollständig sind.` : 'Die Unterlagen werden als vollständig gekennzeichnet. Offene Ablaufschritte zu den Unterlagen werden erledigt.', '', { title: 'Unterlagen vollständig', label: open.length ? 'Begründung (Pflicht)' : 'Bemerkung (optional)', required: open.length > 0, multiline: true })
			if (result === null) return
			note = result
		} else if (!await ctx.confirmAction({ title: 'Kennzeichen zurücknehmen', message: 'Die Unterlagen gelten wieder als offen. Ablaufschritte, die nur wegen des Kennzeichens erledigt wurden, werden wieder geöffnet.', confirmLabel: 'Zurücknehmen' })) return
		try {
			const result = await api(`${caseUrl()}/required-documents-complete`, { method: 'PUT', feedback: false, body: new URLSearchParams({ complete: on ? '1' : '0', note, expectedUpdatedAt: state.currentCase?.updatedAt || '' }) })
			await afterChange(result, on ? 'Unterlagen als vollständig gekennzeichnet.' : `Kennzeichen zurückgenommen${result.reopened ? ` – ${result.reopened} Schritt(e) wieder offen` : ''}.`)
		} catch (error) { notifyError(error.message) }
	}

	/** „Liste für Angehörige“: Vorlage „Benötigte Unterlagen“ erzeugen (wie „Vorschau / erzeugen“). */
	function printList() {
		const template = (state.documentTemplates || []).find((entry) => entry.key === 'UNTERLAGEN_ANGEHOERIGE' && entry.active)
		if (!template || !ctx.showDocumentDialog) { ctx.notifyWarning?.('Die Vorlage „Benötigte Unterlagen“ ist nicht aktiv (Customizing → Dokumentvorlagen).'); return }
		void ctx.showDocumentDialog(template.key)
	}

	/** Warnung vor der Sterbefallanzeige bzw. Übergabe ans Standesamt (keine Sperre). */
	async function confirmRegistryDocuments(templateKey = '') {
		if (!REGISTRY_TEMPLATES.includes(String(templateKey).toUpperCase())) return true
		const open = openRegistryDocuments(evaluation())
		if (!open.length) return true
		return ctx.confirmAction({ title: 'Unterlagen für das Standesamt fehlen', message: 'Für das Standesamt fehlen noch Unterlagen. Sie können das Dokument trotzdem erzeugen.', details: open, confirmLabel: 'Trotzdem erzeugen' })
	}

	/**
	 * 0.93.1: Markierungen, Hinweise und Zähler im Stammdatenformular sofort nachziehen (ohne Neuaufbau).
	 * Die vollständige Berechnung liegt im Fallmodul, weil dort auch die Sterbefallanzeige-Marken und
	 * Zähler je Unterreiter entstehen; ohne dieses Modul werden hier nur die Unterlagen-Marken gepflegt.
	 */
	function refreshNeededMarks(data = null) {
		if (typeof ctx.refreshMasterNeeds === 'function') {
			ctx.refreshMasterNeeds(data)
			return
		}
		const form = root?.querySelector('#case-form')
		if (!form) return
		const needed = new Set(evaluation() ? missingMasterFields(state.currentCase?.masterData || {}, evaluation()) : [])
		form.querySelectorAll('label[data-field]').forEach((label) => {
			const key = label.dataset.field
			const mark = label.querySelector(':scope > span > .bp-needed-mark:not(.bp-registry-needed-mark)')
			if (needed.has(key) && !mark) {
				label.dataset.needed = '1'
				label.querySelector(':scope > span')?.insertAdjacentHTML('afterbegin', '<abbr class="bp-needed-mark" title="Wird für die Unterlagen bzw. Abmeldungen gebraucht">!</abbr> ')
			} else if (!needed.has(key) && mark) {
				delete label.dataset.needed
				if (mark.nextSibling?.nodeType === 3 && mark.nextSibling.textContent === ' ') mark.nextSibling.remove()
				mark.remove()
			}
		})
	}

	// ------------------------------------------------------------------ Angaben aus Dokument lesen

	let readPoll = null
	async function openDocumentRead(recordId, { force = false, auto = false } = {}) {
		const caseId = Number(state.currentCase?.id || 0)
		if (!caseId || !recordId) return
		let result
		try { result = await api(`${caseUrl()}/documents/${Number(recordId)}/read`, { method: 'POST', feedback: false, loadingLabel: auto ? false : 'Angaben werden gelesen …', body: new URLSearchParams({ force: force ? '1' : '0' }) }) }
		catch (error) { if (!auto) notifyError(error.message); return }
		if (auto && result.status === 'READY' && !(result.suggestions || []).some((entry) => entry.state !== 'SAME')) { notifySuccess(`${result.title}: Angaben gelesen – alles stimmt mit den Stammdaten überein.`); return }
		if (auto && ['UNAVAILABLE', 'NO_TEXT'].includes(result.status)) { ctx.notifyWarning?.(`${result.title}: ${result.message}`); return }
		showReadDialog(result)
	}

	function readTable(result) {
		const rows = (result.suggestions || []).map((entry) => {
			const stateText = { EMPTY: 'fehlt in der Akte', SAME: 'stimmt überein', DIFFERENT: 'weicht ab' }[entry.state]
			const box = entry.state === 'SAME' ? '<span class="bp-reqdoc-same" aria-label="stimmt überein">✓</span>' : `<input type="checkbox" name="apply" value="${esc(entry.field)}" ${entry.select ? 'checked' : ''} aria-label="${esc(entry.label)} übernehmen">`
			return `<tr class="is-${String(entry.state).toLowerCase()}"><td>${box}</td><td><b>${esc(entry.label)}</b><small class="bp-muted">${esc(entry.source || '')}</small></td><td>${esc(entry.currentDisplay || '–')}</td><td><input type="text" name="value:${esc(entry.field)}" value="${esc(germanDay(entry.value))}" aria-label="${esc(entry.label)} laut Dokument" ${entry.state === 'SAME' ? 'readonly' : ''}></td><td><span class="bp-status ${entry.state === 'DIFFERENT' ? 'bp-status-warning' : entry.state === 'SAME' ? 'bp-status-ok' : ''}">${esc(stateText)}</span></td></tr>`
		}).join('')
		return rows ? `<div class="bp-table-wrap"><table class="bp-docread-table"><thead><tr><th><span class="hidden-visually">Übernehmen</span></th><th>Angabe</th><th>In der Akte</th><th>Im Dokument</th><th>Abgleich</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''
	}

	function showReadDialog(result) {
		root.querySelector('.bp-docread-modal')?.remove()
		const different = (result.suggestions || []).filter((entry) => entry.state === 'DIFFERENT').length
		const message = result.status === 'RUNNING' ? '<p class="bp-muted" data-docread-wait>Die Texterkennung läuft im Hintergrund – die Angaben erscheinen hier automatisch.</p>' : result.message ? `<p class="${['FAILED', 'UNAVAILABLE', 'NO_TEXT'].includes(result.status) ? 'bp-warning' : 'bp-muted'}">${esc(result.message)}</p>` : ''
		const intro = result.status === 'READY' && (result.suggestions || []).length ? `<p class="bp-muted">Gelesen aus: ${esc(result.source)}. Vorausgewählt sind nur leere Felder mit sicheren Werten. Abweichungen werden nie automatisch übernommen – die Schreibweise ist für das Standesamt maßgeblich.${different ? ` <b>${different} Angabe(n) weichen ab.</b>` : ''}</p>` : ''
		root.insertAdjacentHTML('beforeend', `<div class="bp-modal bp-docread-modal" role="dialog" aria-modal="true" aria-labelledby="docread-title"><form class="bp-wide-modal"><div class="bp-panel-head"><div><p class="bp-eyebrow">${esc(result.kindLabel || 'Dokument')}</p><h2 id="docread-title">Angaben aus dem Dokument</h2><small>${esc(result.title || '')}</small></div><button type="button" class="bp-secondary" data-close-dialog>Schließen</button></div>${message}${intro}${readTable(result)}${result.appliedAt ? `<p class="bp-muted">Zuletzt übernommen: ${esc((result.appliedFields || []).length)} Angabe(n).</p>` : ''}<p class="bp-save-state" aria-live="polite"></p><div class="bp-modal-actions"><button type="button" class="bp-secondary" data-docread-again>Erneut lesen</button><button type="button" class="bp-secondary" data-close-dialog>Schließen</button>${(result.suggestions || []).some((entry) => entry.state !== 'SAME') ? '<button class="bp-primary">Ausgewählte übernehmen</button>' : ''}</div></form></div>`)
		const modal = root.querySelector('.bp-docread-modal')
		const form = modal.querySelector('form')
		const close = () => { clearTimeout(readPoll); modal.remove() }
		modal.querySelectorAll('[data-close-dialog]').forEach((button) => { button.onclick = close })
		modal.addEventListener('keydown', (event) => { if (event.key === 'Escape') close() })
		modal.querySelector('[data-docread-again]').onclick = () => { close(); void openDocumentRead(result.recordId, { force: true }) }
		form.onsubmit = async (event) => {
			event.preventDefault()
			const fields = [...form.querySelectorAll('input[name="apply"]:checked')].map((input) => input.value)
			const status = form.querySelector('.bp-save-state')
			if (!fields.length) { status.textContent = 'Bitte mindestens eine Angabe auswählen.'; status.dataset.state = 'error'; return }
			const values = Object.fromEntries(fields.map((field) => [field, form.elements[`value:${field}`]?.value || '']))
			try {
				const applied = await api(`${caseUrl()}/documents/${Number(result.recordId)}/apply`, { method: 'POST', feedback: false, body: new URLSearchParams({ values: JSON.stringify(values), expectedUpdatedAt: state.currentCase?.updatedAt || '' }) })
				close()
				await afterChange(applied, `${fields.length} Angabe(n) aus „${result.title}“ übernommen.`)
			} catch (error) { status.textContent = error.message; status.dataset.state = 'error' }
		}
		if (result.status === 'RUNNING') {
			let rounds = 0
			const poll = async () => {
				if (!modal.isConnected || ++rounds > 45) return
				try {
					const next = await api(`${caseUrl()}/documents/${Number(result.recordId)}/read`, { feedback: false, loadingLabel: false })
					if (next.status !== 'RUNNING') { if (modal.isConnected) showReadDialog(next); return }
				} catch (_) { /* nächster Versuch */ }
				readPoll = setTimeout(poll, 4000)
			}
			readPoll = setTimeout(poll, 3000)
		}
	}

	// ------------------------------------------------------------------ Customizing → Erforderliche Unterlagen

	async function loadCatalog() {
		state.requiredDocumentsCatalog = await api(`${apiBase}/required-documents`, { feedback: false, loadingLabel: false })
		state.requiredDocumentsDraft = JSON.parse(JSON.stringify(state.requiredDocumentsCatalog.items || []))
		return state.requiredDocumentsCatalog
	}

	function requiredDocumentsAdminView() {
		const catalog = state.requiredDocumentsCatalog
		if (!catalog) { void loadCatalog().then(render).catch((error) => notifyError(error.message)); return '<p class="bp-muted">Liste wird geladen …</p>' }
		const draft = state.requiredDocumentsDraft || []
		const statuses = Object.entries(catalog.civilStatuses || {})
		const requirementOptions = (value) => Object.entries(catalog.requirements || {}).map(([key, label]) => `<option value="${esc(key)}" ${key === value ? 'selected' : ''}>${esc(key === '-' ? '–' : key)} · ${esc(label)}</option>`).join('')
		const kinds = (ctx.state.documentKinds?.kinds || []).filter((kind) => kind.active)
		const kindOptions = (value, fields) => `${fields?.length ? `<option value="" ${value ? '' : 'selected'}>Stammdatenfeld: ${esc(fields.map((field) => catalog.fieldLabels?.[field] || field).join(' / '))}</option>` : ''}${kinds.map((kind) => `<option value="${esc(kind.key)}" ${kind.key === value ? 'selected' : ''}>${esc(kind.name)}</option>`).join('')}${value && !kinds.some((kind) => kind.key === value) ? `<option value="${esc(value)}" selected>${esc(value)} (Dokumentart nicht aktiv)</option>` : ''}`
		const select = (name, index, options, value) => `<select data-reqcat="${index}" data-reqcat-field="${name}">${Object.entries(options).map(([key, label]) => `<option value="${esc(key)}" ${key === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`
		const rows = draft.map((item, index) => `<tr class="${item.active ? '' : 'is-inactive'}"><td><input data-reqcat="${index}" data-reqcat-field="name" value="${esc(item.name)}" maxlength="150" aria-label="Bezeichnung"><input data-reqcat="${index}" data-reqcat-field="alternatives" value="${esc(item.alternatives || '')}" maxlength="300" placeholder="ersatzweise …" aria-label="Ersatzweise"></td><td><select data-reqcat="${index}" data-reqcat-field="documentKind" aria-label="Dokumentart">${kindOptions(item.documentKind, item.fields)}</select></td>${statuses.map(([key, label]) => `<td><select data-reqcat="${index}" data-reqcat-status="${esc(key)}" aria-label="${esc(item.name)} – ${esc(label)}">${requirementOptions(item.requirements?.[key] || '-')}</select></td>`).join('')}<td>${select('condition', index, catalog.conditions || {}, item.condition || '')}</td><td>${select('purpose', index, catalog.purposes || {}, item.purpose || 'STANDESAMT')}</td><td><label class="bp-inline-check"><input type="checkbox" data-reqcat="${index}" data-reqcat-field="active" ${item.active ? 'checked' : ''}> aktiv</label></td></tr>`).join('')
		const editable = catalog.canEdit
		return `<section class="bp-panel bp-custom-table bp-reqdoc-admin"><div class="bp-panel-head"><div><h3>Erforderliche Unterlagen</h3><p class="bp-muted">Welche Unterlagen je Familienstand gebraucht werden: P = Pflicht, V = wenn vorhanden (Frage ja/nein), C = Pflicht, wenn die Bedingung erfüllt ist, – = entfällt. Die Liste steuert den Reiter „Dokumente“ (Gruppe „Offen“), die Vollständigkeit, den Ablaufschritt „je erforderliche Unterlage“ und die Vorlage „Benötigte Unterlagen“. Grundlage der mitgelieferten Liste ist § 38 PStV; Standesämter können weitere Unterlagen verlangen.</p></div><div class="bp-head-actions">${editable ? `<button type="button" class="bp-secondary" data-reqcat-add>+ Unterlage</button><button type="button" class="bp-secondary" data-reqcat-reset ${catalog.custom ? '' : 'disabled'}>Mitgelieferte Liste</button><button type="button" class="bp-primary" data-reqcat-save>Speichern</button>` : '<span class="bp-status">nur lesen</span>'}</div></div><div class="bp-table-wrap"><table class="bp-reqdoc-admin-table"><thead><tr><th>Unterlage</th><th>Dokumentart</th>${statuses.map(([, label]) => `<th>${esc(label)}</th>`).join('')}<th>Bedingung</th><th>Zweck</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div><p class="bp-save-state" id="reqcat-state"></p></section>`
	}

	function readDraftFromDom() {
		const draft = state.requiredDocumentsDraft || []
		root.querySelectorAll('[data-reqcat]').forEach((input) => {
			const item = draft[Number(input.dataset.reqcat)]
			if (!item) return
			if (input.dataset.reqcatStatus) { item.requirements = { ...(item.requirements || {}), [input.dataset.reqcatStatus]: input.value }; return }
			const field = input.dataset.reqcatField
			if (field === 'active') item.active = input.checked
			else if (field === 'documentKind') { item.documentKind = input.value; if (input.value) item.fields = [] }
			else item[field] = input.value
		})
		return draft
	}

	async function saveCatalog() {
		const status = root.querySelector('#reqcat-state')
		try {
			state.requiredDocumentsCatalog = await api(`${apiBase}/required-documents`, { method: 'PUT', feedback: 'Liste der erforderlichen Unterlagen gespeichert.', body: new URLSearchParams({ items: JSON.stringify(readDraftFromDom()) }) })
			state.requiredDocumentsDraft = JSON.parse(JSON.stringify(state.requiredDocumentsCatalog.items || []))
			render()
		} catch (error) { if (status) { status.textContent = error.message; status.dataset.state = 'error' } else notifyError(error.message) }
	}

	// Ereignisse (am Wurzelelement, unabhängig vom Neuzeichnen)
	root?.addEventListener('click', async (event) => {
		const target = event.target instanceof Element ? event.target : null
		if (!target) return
		const answer = target.closest('[data-reqdoc-answer]')
		if (answer) { const item = (evaluation()?.items || []).find((entry) => entry.key === answer.dataset.reqdocAnswer); await updateItem(answer.dataset.reqdocAnswer, { answer: answer.dataset.answer, status: answer.dataset.answer === 'NEIN' ? 'NICHT_VORHANDEN' : 'OFFEN' }, item ? `„${item.name}“: ${answer.dataset.answer === 'JA' ? 'vorhanden – bitte hochladen oder als Original vermerken' : 'gibt es nicht'}.` : ''); return }
		const status = target.closest('[data-reqdoc-status]')
		if (status) { status.closest('details')?.removeAttribute('open'); await changeStatus(status.dataset.reqdocStatus, status.dataset.status); return }
		const complete = target.closest('[data-reqdoc-complete]')
		if (complete) { await toggleComplete(complete.dataset.reqdocComplete === '1'); return }
		if (target.closest('[data-reqdoc-print]')) { printList(); return }
		const read = target.closest('.read-document-data')
		if (read) { read.closest('details')?.removeAttribute('open'); await openDocumentRead(Number(read.dataset.recordId)); return }
		if (target.closest('[data-reqcat-add]')) { readDraftFromDom(); state.requiredDocumentsDraft.push({ key: '', name: 'Neue Unterlage', documentKind: (ctx.state.documentKinds?.kinds || []).find((kind) => kind.active && kind.key === 'SONSTIGES')?.key || 'SONSTIGES', fields: [], requirements: { ledig: 'V', verheiratet: 'V', verwitwet: 'V', geschieden: 'V', lebenspartnerschaft: 'V' }, condition: '', purpose: 'STANDESAMT', alternatives: '', waiver: '', active: true }); render(); return }
		if (target.closest('[data-reqcat-save]')) { await saveCatalog(); return }
		if (target.closest('[data-reqcat-reset]')) {
			if (!await ctx.confirmAction({ title: 'Mitgelieferte Liste', message: 'Die eigene Liste wird verworfen und die mitgelieferte Liste wieder verwendet.', confirmLabel: 'Zurücksetzen', danger: true })) return
			try { state.requiredDocumentsCatalog = await api(`${apiBase}/required-documents/reset`, { method: 'POST', feedback: 'Mitgelieferte Liste wiederhergestellt.' }); state.requiredDocumentsDraft = JSON.parse(JSON.stringify(state.requiredDocumentsCatalog.items || [])); render() } catch (error) { notifyError(error.message) }
		}
	})

	return { readableDocument, refreshNeededMarks, requiredDocumentsSection, requiredDocumentsEvaluation: evaluation, glanceDocuments, confirmRegistryDocuments, openDocumentRead, requiredDocumentsAdminView, loadRequiredDocumentsCatalog: loadCatalog }
}

function germanDay(value = '') {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value))
	return match ? `${match[3]}.${match[2]}.${match[1]}` : String(value)
}
