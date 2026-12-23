import { DEFAULT_ORDER_TYPES } from './case-kinds.js'
import { handbookMoreLink } from './handbook.js'
import { matchListValue } from './value-match.js'

/**
 * 0.92.13: Anlage-Dialog für Sterbefälle, Aufträge ohne Sterbefall und Vorsorgen.
 *
 * Drei Wege in einem Dialog:
 * 1. „Fall aus Dokument anlegen“ – Erfassungsbogen oder anderes Dokument (PDF/Foto) hochladen. Die Texterkennung läuft über
 *    den sicheren Eingang der Schnellerfassung (/assistant/capture-imports); erkannte Angaben erscheinen als Vorschläge mit
 *    Häkchen und füllen leere Felder des Dialogs. Nur angehakte Angaben werden übernommen. Das Dokument wird nach dem
 *    Anlegen in der Akte abgelegt (auch wenn die Texterkennung noch läuft oder nichts gefunden hat).
 * 2. „Vorlage“ – Anlagevorlage aus Customizing → Anlagevorlagen: setzt Bestattungsvariante (bei Vorsorgen den Wunsch), Trauerfeier und bei Aufträgen die
 *    Auftragsart; die hinterlegten Leistungen (und auf Wunsch die typischen Fremdkosten) übernimmt der Server nach dem Anlegen
 *    als Positionen des noch nicht festgeschriebenen Auftrags.
 * 3. Die Pflichtangaben (Name, bei Aufträgen die Auftragsart, bei Vorsorgen das Geburtsdatum, Niederlassung).
 * Danach öffnet sich die Akte im Reiter „Stammdaten“, damit die übrigen Angaben ergänzt werden können; ein Hinweiskasten
 * nennt, was übernommen wurde. „Leere Erfassungsmaske“ (nur Sterbefall) ruft die bisherige Erfassung ctx.showNewCase() auf.
 */
export function createCaseCreateModule(ctx) {
	const { state } = ctx
	const esc = (...args) => ctx.esc(...args)
	const api = (...args) => ctx.api(...args)
	const notifyError = (...args) => ctx.notifyError(...args)
	const notifyWarning = (...args) => (ctx.notifyWarning || ctx.notifyError)(...args)
	const notifySuccess = (...args) => (ctx.notifySuccess || (() => {}))(...args)
	const apiBase = () => ctx.apiBase
	const BUSY = ['UPLOADING', 'UPLOADED', 'OCR_QUEUED', 'OCR_PROCESSING']
	const STATUS_LABELS = { UPLOADING: 'wird hochgeladen', UPLOADED: 'sicher gespeichert', OCR_QUEUED: 'an die Texterkennung übergeben', OCR_PROCESSING: 'Text wird erkannt', EXTRACTION_READY: 'Texterkennung abgeschlossen – Angaben bitte prüfen', REVIEW_REQUIRED: 'kein Text erkannt – das Dokument wird trotzdem abgelegt', MANUAL_REVIEW: 'manuelle Erfassung', OCR_FAILED: 'Texterkennung fehlgeschlagen – das Dokument wird trotzdem abgelegt' }
	/** Angaben, die ein Auftrag ohne Sterbefall aus dem Dokument übernimmt (die übrigen gehören zu einem Sterbefall). */
	const ORDER_CLIENT_FIELDS = ['order_client_relation', 'order_client_first_name', 'order_client_name', 'order_client_mobile', 'order_client_salutation', 'order_client_street', 'order_client_postal_city', 'order_client_email', 'branch', 'case_note'] // 0.92.24: Anrede, Anschrift, E-Mail, Notizen
	const ORDER_DECEASED_FIELDS = ['first_name', 'last_name', 'date_of_death', 'place_of_death', 'date_of_birth']
	/** Vorsorge: Angaben zur vorsorgenden Person (dieselben Feldschlüssel wie im Sterbefall, ohne Sterbe- und Auftraggeberangaben). */
	const PRECARE_FIELDS = ['salutation', 'title', 'first_name', 'last_name', 'birth_name', 'profession', 'date_of_birth', 'birth_place', 'birth_registry_office', 'last_residence', 'last_residence_postal_code', 'last_residence_city', 'civil_status', 'religion', 'spouse_first_name', 'spouse_last_name', 'spouse_date_of_birth', 'spouse_birth_place', 'spouse_residence', 'marriage_date', 'marriage_place', 'pension_insurance_number', 'cemetery_contact', 'funeral_type', 'branch', 'gender', 'pension_institution', 'health_insurance', 'case_note', 'burial_variant_hint']
	const KIND = { STERBEFALL: { label: 'Sterbefall', title: 'Neuen Sterbefall anlegen', plural: 'Sterbefälle', anchor: 'fallakte-neuen-sterbefall-anlegen' }, AUFTRAG: { label: 'Auftrag', title: 'Neuen Auftrag anlegen', plural: 'Aufträge', anchor: 'auftraege-vorsorgen-auftrag-ohne-sterbefall-anlegen' }, VORSORGE: { label: 'Vorsorge', title: 'Neue Vorsorge anlegen', plural: 'Vorsorgen', anchor: 'auftraege-vorsorgen-vorsorge-anlegen' } }
	let dialog = null

	const currentUser = () => state.team?.currentUid || (globalThis.OC?.getCurrentUser && globalThis.OC.getCurrentUser().uid) || ''
	const orderTypes = () => (state.orderTypes?.types?.length ? state.orderTypes.types : DEFAULT_ORDER_TYPES).filter((type) => type.active !== false)
	const variantTree = () => (state.customizing || []).find((list) => list.key === 'BURIAL_VARIANT')?.tree || []
	const token = () => globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replaceAll('-', '') : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`
	const normalize = (value) => String(value || '').toLocaleLowerCase('de').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')

	function variantExists(code, level = variantTree()) {
		return level.some((item) => item.value === code || variantExists(code, item.children || []))
	}
	function rootVariantFor(funeralType) {
		const wanted = normalize(funeralType)
		return wanted ? (variantTree().find((item) => [item.value, item.label].some((candidate) => normalize(candidate) === wanted))?.value || '') : ''
	}
	/** 0.92.24: Variante (mit Eltern) im Baum suchen. */
	function findVariant(code, level = variantTree(), parents = []) {
		for (const item of level) {
			if (item.value === code) return { item, parents }
			const found = findVariant(code, item.children || [], [...parents, item])
			if (found) return found
		}
		return null
	}
	const variantLabel = (code) => findVariant(code)?.item?.label || code
	const variantRoot = (code) => { const found = findVariant(code); return found ? (found.parents[0]?.value || found.item.value) : '' }
	const variantScope = (code) => { const found = findVariant(code); return found ? String((found.parents[0] || found.item)?.metadata?.funeralScope || '') : '' }
	/**
	 * 0.92.24: „Beisetzung laut Notiz“ (FormTextExtractor::BURIAL_HINT_LABELS) einer Variante dieser Installation zuordnen – zuerst
	 * über die mitgelieferten Schlüssel, sonst über die Bezeichnung. Ohne eindeutigen Treffer keine Zuordnung.
	 */
	function variantForHint(hint) {
		const known = { URN_FAMILY: ['FIRE_URN_FAMILY'], URN_ANONYMOUS: ['FIRE_URN_ANONYMOUS'], TREE: ['TREE'], FOREST: ['FOREST'], SEA_BALTIC: ['SEA_BALTIC_FAMILY'], SEA_NORTH: ['SEA_NORTH_FAMILY'], SEA: ['SEA'], URN_HANDOVER: ['URN_HANDOVER'] }[hint] || []
		const direct = known.find((code) => variantExists(code))
		if (direct) return direct
		const patterns = { URN_FAMILY: /urnen.*(famil|grab)|famil.*urne/i, URN_ANONYMOUS: /anonym/i, TREE: /baum|friedwald|ruheforst/i, FOREST: /wald/i, SEA_BALTIC: /ostsee/i, SEA_NORTH: /nordsee/i, SEA: /seebestattung/i, URN_HANDOVER: /urne an|übergabe/i }
		const pattern = patterns[hint]
		if (!pattern) return ''
		const all = []
		const walk = (level) => level.forEach((item) => { all.push(item); walk(item.children || []) })
		walk(variantTree())
		const hits = all.filter((item) => pattern.test(item.label || ''))
		return hits.length === 1 ? hits[0].value : ''
	}
	/**
	 * 0.92.24: Variante aus Bestattungsart, Vorlage und „Beisetzung laut Notiz“. Die Notiz verfeinert nur: Sie ersetzt eine Wurzel
	 * (z. B. „Feuerbestattung“) durch eine passende Untervariante, nie eine genauere Wahl der Vorlage oder eine andere Bestattungsart.
	 */
	function refinedVariant(baseCode, hint, funeralType) {
		const hinted = hint ? variantForHint(hint) : ''
		if (!hinted) return baseCode || rootVariantFor(funeralType)
		if (!baseCode) {
			const root = rootVariantFor(funeralType)
			if (!root) return hinted
			return variantRoot(hinted) === root || (variantScope(root) && variantScope(root) === variantScope(hinted)) ? hinted : root
		}
		const baseIsRoot = variantRoot(baseCode) === baseCode
		if (!baseIsRoot) return baseCode
		return variantRoot(hinted) === baseCode ? hinted : baseCode
	}
	/**
	 * 0.92.24: Anlagevorlage aus den erkannten Angaben vorschlagen, wenn noch keine gewählt ist: passende Bestattungsart,
	 * Trauerfeier ja/nein, Art der Feier (Urne/Sarg) und Untervariante. Nur ein eindeutig bester Treffer wird vorausgewählt.
	 */
	function suggestTemplate(current) {
		const select = current.form.elements.creationTemplate
		if (!select || select.value || current.kind !== 'STERBEFALL') return
		const value = (field) => String(current.suggestions.find((item) => item.field === field && current.accepted[item.field])?.value || '')
		const root = rootVariantFor(value('funeral_type'))
		if (!root) return
		const ceremony = value('with_funeral_ceremony')
		const kindOfCeremony = value('ceremony_kind')
		const hinted = variantForHint(value('burial_variant_hint'))
		if (!ceremony && !kindOfCeremony && !hinted) return // nur die Bestattungsart reicht nicht für eine Vorlage
		const scored = templatesFor('STERBEFALL').filter((template) => template.burialVariantCode && variantRoot(template.burialVariantCode) === root).map((template) => {
			let score = 1
			if (ceremony && template.withCeremony !== '' && template.withCeremony !== undefined) score += template.withCeremony === ceremony ? 2 : -5
			if (hinted && template.burialVariantCode === hinted) score += 2
			const text = `${template.label} ${template.description || ''}`
			if (kindOfCeremony === 'URN') score += /urne/i.test(text) ? 2 : (/sarg/i.test(text) ? -2 : 0)
			if (kindOfCeremony === 'COFFIN') score += /sarg/i.test(text) ? 2 : (/urne/i.test(text) ? -2 : 0)
			return { template, score }
		}).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score)
		if (!scored.length || (scored[1] && scored[1].score === scored[0].score)) return
		select.value = scored[0].template.key
		const EventType = select.ownerDocument?.defaultView?.Event || globalThis.Event
		select.dispatchEvent(new EventType('change'))
		const summary = current.form.querySelector('[data-create-template-summary]')
		if (summary) summary.insertAdjacentHTML('afterbegin', '<p class="bp-muted" data-create-template-suggested>Vorlage aus den Angaben des Dokuments vorgeschlagen – bitte prüfen.</p>')
	}
	function defaultBranch() {
		const branches = (state.branches || []).filter((entry) => entry.active)
		return branches.find((entry) => (entry.memberUids || []).includes(currentUser()))?.key || branches[0]?.key || ''
	}

	async function loadTemplates() {
		if (state.creationTemplateSelection) return state.creationTemplateSelection
		try { state.creationTemplateSelection = await api(`${apiBase()}/creation-templates/selection`, { feedback: false, loadingLabel: false }) } catch { state.creationTemplateSelection = { templates: [] } }
		return state.creationTemplateSelection
	}
	/**
	 * Texterkennung beim Öffnen frisch abfragen: Die Startdaten stammen vom Seitenaufruf. Wurde Paperless bzw. die
	 * Nextcloud-Texterkennung danach eingerichtet, zeigte der Dialog sonst bis zum Neuladen „nicht eingerichtet“.
	 */
	async function refreshOcr() {
		try {
			const configuration = await api(`${apiBase()}/assistant/configuration`, { feedback: false, loadingLabel: false })
			if (configuration?.ocr) state.assistantConfiguration = { ...(state.assistantConfiguration || {}), ...configuration }
		} catch { /* Stand der Startdaten bleibt */ }
	}
	async function loadOrderTypes() {
		if (state.orderTypes?.types?.length) return
		try { state.orderTypes = await api(`${apiBase()}/order-types`, { feedback: false, loadingLabel: false }) } catch { /* Grundarten aus case-kinds.js */ }
	}

	/** Vorlagen für eine Vorgangsart (und bei Aufträgen nur passende oder allgemeine Auftragsarten). */
	function templatesFor(kind) {
		return (state.creationTemplateSelection?.templates || []).filter((template) => (template.caseKinds || []).includes(kind))
	}

	/** Kurzbeschreibung, was eine Vorlage bewirkt (unter der Auswahl). */
	function templateSummary(template, kind = 'STERBEFALL') {
		if (!template) return '<p class="bp-muted">Ohne Vorlage: Bestattungsart (bei Vorsorgen der Wunsch) und Leistungen erfassen Sie in der Akte.</p>'
		const parts = []
		if (template.orderTypeLabel) parts.push(`Auftragsart: ${esc(template.orderTypeLabel)}`)
		if (template.burialVariantCode) parts.push(`${kind === 'VORSORGE' ? 'Bestattungswunsch' : 'Bestattungsart'}: ${esc(template.burialVariantLabel || template.burialVariantCode)}${variantExists(template.burialVariantCode) ? '' : ' <span class="bp-warning-text">(Variante fehlt in dieser Installation – wird nicht gesetzt)</span>'}`)
		if (template.withCeremony === '1') parts.push('mit Trauerfeier')
		if (template.withCeremony === '0') parts.push('ohne Trauerfeier')
		const lines = (template.articles || []).map((entry) => `<li>${entry.quantity !== 1 ? `${esc(String(entry.quantity).replace('.', ','))} × ` : ''}${esc(entry.title || entry.article)} <small>(${esc(entry.article)})</small>${entry.active ? '' : ' <span class="bp-warning-text">– nicht im Katalog bzw. inaktiv, wird übersprungen</span>'}</li>`).join('')
		return `<div class="bp-create-template-summary">${template.description ? `<p>${esc(template.description)}</p>` : ''}${parts.length ? `<p>${parts.join(' · ')}</p>` : ''}${lines ? `<p class="bp-muted">Leistungen, die als Entwurf übernommen werden:</p><ul>${lines}</ul>` : ''}${template.typicalCosts && kind === 'STERBEFALL' ? '<p class="bp-muted">Dazu die fehlenden typischen Fremdkosten (Customizing → Fremdkosten).</p>' : ''}</div>`
	}

	function documentSection() {
		const ocr = state.assistantConfiguration?.ocr || { available: false, reason: 'Keine Texterkennung eingerichtet.' }
		if (!ocr.available) {
			return `<section class="bp-span-2 bp-create-document is-unavailable" aria-labelledby="case-create-document-title"><h3 id="case-create-document-title">Fall aus Dokument anlegen</h3><p class="bp-muted">${esc(ocr.reason || 'Keine Texterkennung eingerichtet.')} Dokumente laden Sie nach dem Anlegen unter „Dokumente“ hoch.</p></section>`
		}
		return `<section class="bp-span-2 bp-create-document" aria-labelledby="case-create-document-title"><h3 id="case-create-document-title">Fall aus Dokument anlegen</h3>
			<p class="bp-muted">Erfassungsbogen oder anderes Dokument (${ocr.acceptsImages ? 'PDF oder Foto' : 'PDF'}) hochladen – die erkannten Angaben werden zur Übernahme angeboten. Das Dokument wird in der Akte abgelegt.</p>
			<div class="bp-row-actions"><button type="button" class="bp-primary" data-create-document-select>Dokument auswählen</button><input type="file" accept="${esc(ocr.accept || 'application/pdf,.pdf')}" data-create-document-file hidden></div>
			<div data-create-document-state role="status" aria-live="polite"></div>
			<div data-create-suggestions></div>
		</section>`
	}

	function nameFields(kind) {
		if (kind === 'STERBEFALL') {
			return `<fieldset class="bp-span-2 bp-new-kind-deceased"><legend>Verstorbene Person</legend><div class="bp-form-grid bp-new-kind-grid"><label><span>Vorname *</span><input name="firstName" required maxlength="100" autocomplete="off" aria-required="true"></label><label><span>Nachname *</span><input name="lastName" required maxlength="100" autocomplete="off" aria-required="true"></label><label><span>Sterbedatum</span><input name="dateOfDeath" type="date"></label></div></fieldset>`
		}
		if (kind === 'VORSORGE') {
			return `<fieldset class="bp-span-2 bp-new-kind-deceased"><legend>Vorsorgende Person</legend><div class="bp-form-grid bp-new-kind-grid"><label><span>Vorname *</span><input name="firstName" required maxlength="100" autocomplete="off" aria-required="true"></label><label><span>Nachname *</span><input name="lastName" required maxlength="100" autocomplete="off" aria-required="true"></label><label><span>Geburtsdatum *</span><input name="dateOfBirth" type="date" required aria-required="true"></label></div></fieldset>`
		}
		const types = orderTypes()
		const typeSelect = `<label class="bp-span-2"><span>Auftragsart *</span><select name="orderType" required>${types.map((type) => `<option value="${esc(type.key)}" data-requires-deceased="${type.requiresDeceased ? '1' : ''}">${esc(type.label)}</option>`).join('')}</select></label>`
		const deceased = `<fieldset class="bp-span-2 bp-new-kind-deceased" data-create-deceased hidden><legend>Verstorbene Person</legend><div class="bp-form-grid bp-new-kind-grid"><label><span>Vorname</span><input name="deceasedFirstName" maxlength="100" autocomplete="off"></label><label><span>Nachname</span><input name="deceasedLastName" maxlength="100" autocomplete="off"></label><label><span>Sterbedatum</span><input name="dateOfDeath" type="date"></label></div></fieldset>`
		const customer = `<p class="bp-span-2 bp-muted" data-create-client-hint hidden>Auftraggeber/in (z. B. Angehörige oder ein anderes Bestattungsunternehmen):</p><label><span>Nachname oder Firma *</span><input name="lastName" required maxlength="100" autocomplete="off" aria-required="true"></label><label><span>Vorname <small>(bei Firmen leer lassen)</small></span><input name="firstName" maxlength="100" autocomplete="off"></label>`
		return `${typeSelect}${deceased}${customer}`
	}

	function markup(kind) {
		const death = kind === 'STERBEFALL'
		const meta = KIND[kind] || KIND.STERBEFALL
		const templates = templatesFor(kind)
		const branches = (state.branches || []).filter((entry) => entry.active)
		const branch = defaultBranch()
		const branchSelect = branches.length ? `<label><span>Niederlassung</span><select name="branch">${branches.map((entry) => `<option value="${esc(entry.key)}" ${entry.key === branch ? 'selected' : ''}>${esc(entry.name)}</option>`).join('')}</select></label>` : ''
		const templateSelect = `<label class="bp-span-2"><span>Vorlage</span><select name="creationTemplate" data-create-template><option value="">Ohne Vorlage</option>${templates.map((template) => `<option value="${esc(template.key)}">${esc(template.label)}</option>`).join('')}</select></label><div class="bp-span-2" data-create-template-summary>${templateSummary(null, kind)}</div>`
		const noTemplates = templates.length ? '' : `<p class="bp-span-2 bp-muted">Noch keine Anlagevorlagen für ${meta.plural} – einrichten unter Customizing → Anlagevorlagen.</p>`
		const hint = ({ STERBEFALL: '', AUFTRAG: 'Die Auftragsnummer beginnt mit „A-“. ', VORSORGE: 'Die Vorsorgenummer beginnt mit „V-“; das Geburtsdatum hilft, die Vorsorge im Sterbefall sicher zu finden. ' })[kind] + 'Danach öffnet sich die Akte in den Stammdaten, um die weiteren Angaben zu ergänzen.'
		const blank = death && ctx.showNewCase ? '<button type="button" class="bp-secondary" data-create-blank title="Wie bisher: leere Erfassungsmaske ohne Dokument und Vorlage">Leere Erfassungsmaske</button>' : ''
		return `<div class="bp-modal" role="dialog" aria-modal="true" aria-labelledby="case-create-title"><form id="case-create-form" class="bp-modal-card bp-case-create" novalidate>
			<div class="bp-panel-head"><div><p class="bp-eyebrow">${meta.label}</p><h2 id="case-create-title">${meta.title}</h2><p class="bp-muted">${esc(hint)}${handbookMoreLink(meta.anchor, esc)}</p></div></div>
			<div class="bp-form-grid bp-new-kind-grid">${documentSection()}${templateSelect}${noTemplates}${nameFields(kind)}${branchSelect}</div>
			<p class="bp-card-state" data-create-error role="alert"></p>
			<div class="bp-actions"><button type="button" class="bp-secondary" data-create-cancel>Abbrechen</button>${blank}<button type="submit" class="bp-primary" data-create-submit>Anlegen und weiter erfassen</button></div>
		</form></div>`
	}

	/** Öffnet den Dialog. kind: STERBEFALL, AUFTRAG oder VORSORGE. */
	async function open(kind = 'STERBEFALL') {
		if (!KIND[kind]) kind = 'STERBEFALL'
		if (dialog?.modal?.isConnected) return
		if (dialog) { dialog.closed = true; clearTimeout(dialog.polling); dialog = null } // Dialog wurde durch Neuzeichnen entfernt
		if (kind === 'AUFTRAG') await loadOrderTypes()
		await Promise.all([loadTemplates(), refreshOcr()])
		if (kind === 'AUFTRAG' && !orderTypes().length) { notifyError('Es ist keine Auftragsart eingerichtet. Bitte unter Customizing → Auftragsarten anlegen.'); return }
		const host = document.getElementById('bestatter-app') || ctx.root || document.body
		host.insertAdjacentHTML('beforeend', markup(kind))
		const modal = [...host.querySelectorAll('.bp-modal')].pop()
		dialog = { kind, modal, form: modal.querySelector('form'), token: token(), scan: null, suggestions: [], accepted: {}, polling: 0, closed: false }
		bind(dialog)
		dialog.form.querySelector('[data-create-document-select]')?.focus() || dialog.form.querySelector('input,select')?.focus()
	}

	function close(discard = true) {
		if (!dialog) return
		const current = dialog
		current.closed = true
		clearTimeout(current.polling)
		current.modal.remove()
		dialog = null
		if (discard && current.scan?.id && current.scan.status !== 'COMPLETED') api(`${apiBase()}/assistant/capture-imports/${Number(current.scan.id)}/discard`, { method: 'POST', feedback: false, loadingLabel: false }).catch(() => {})
	}

	function selectedTemplate(current) {
		const key = current.form.elements.creationTemplate?.value || ''
		return templatesFor(current.kind).find((template) => template.key === key) || null
	}

	function syncOrderType(current) {
		if (current.kind !== 'AUFTRAG') return
		const select = current.form.elements.orderType
		const needs = Boolean([...(select?.options || [])].find((option) => option.value === select.value)?.dataset.requiresDeceased)
		current.form.querySelector('[data-create-deceased]').hidden = !needs
		current.form.querySelector('[data-create-client-hint]').hidden = !needs
		current.form.elements.deceasedFirstName.required = needs; current.form.elements.deceasedLastName.required = needs
	}

	function bind(current) {
		const { form, modal } = current
		modal.querySelector('[data-create-cancel]').onclick = () => close(true)
		modal.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(true) })
		modal.querySelector('[data-create-blank]')?.addEventListener('click', () => { close(true); ctx.showNewCase() })
		form.elements.orderType?.addEventListener('change', () => {
			const template = selectedTemplate(current)
			if (template?.orderType && template.orderType !== form.elements.orderType.value) { form.elements.creationTemplate.value = ''; form.querySelector('[data-create-template-summary]').innerHTML = templateSummary(null, current.kind) }
			syncOrderType(current)
		})
		syncOrderType(current)
		form.elements.creationTemplate?.addEventListener('change', () => {
			const template = selectedTemplate(current)
			form.querySelector('[data-create-template-summary]').innerHTML = templateSummary(template, current.kind)
			if (template?.orderType && form.elements.orderType && [...form.elements.orderType.options].some((option) => option.value === template.orderType)) { form.elements.orderType.value = template.orderType; syncOrderType(current) }
		})
		const file = form.querySelector('[data-create-document-file]')
		form.querySelector('[data-create-document-select]')?.addEventListener('click', () => file?.click())
		file?.addEventListener('change', () => { if (file.files?.[0]) upload(current, file.files[0]); file.value = '' })
		form.onsubmit = (event) => { event.preventDefault(); submit(current) }
	}

	// ------------------------------------------------------------------------------------------- Dokument

	function documentState(current, html) {
		const target = current.form.querySelector('[data-create-document-state]')
		if (target) target.innerHTML = html
	}
	/**
	 * 0.92.22: Während die Texterkennung läuft, die Stufe des Servers zeigen („Paperless-ngx erkennt den Text“). Scheitert die
	 * Übergabe (Stufe WAITING bzw. Fehlermeldung), Ursache und nächsten Versuch nennen – vorher stand dort nur
	 * „an die Texterkennung übergeben“ mit Ladekreis, bis nach 15 Minuten aufgegeben wurde.
	 */
	function scanLine(scan) {
		const busy = BUSY.includes(scan.status)
		const waiting = busy && (scan.stage === 'WAITING' || Boolean(scan.errorMessage))
		const label = (busy && scan.stageLabel) || STATUS_LABELS[scan.status] || scan.stageLabel || scan.status
		const progress = busy && !waiting ? '<span class="bp-spinner" aria-hidden="true"></span>' : ''
		const next = waiting && scan.nextAttemptAt ? new Date(scan.nextAttemptAt) : null
		const nextText = next && !Number.isNaN(next.getTime()) ? ` Nächster Versuch gegen ${next.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.` : ''
		const error = scan.errorMessage && (!busy || waiting) ? ` · ${esc(scan.errorMessage)}` : ''
		const hint = waiting ? `<p class="bp-muted" data-create-scan-waiting>${esc(nextText.trim())}${nextText ? ' ' : ''}Sie können trotzdem anlegen – das Dokument wird in der Akte abgelegt, erkannte Angaben werden dann aber nicht mehr angeboten.</p>` : ''
		return `<p class="bp-create-scan" data-state="${esc(scan.status)}"${waiting ? ' data-stage="WAITING"' : ''}>${progress}<b>${esc(scan.originalName || 'Dokument')}</b> · ${esc(label)}${error}</p>${hint}`
	}

	async function upload(current, file) {
		const ocr = state.assistantConfiguration?.ocr || {}
		const image = /^image\/(jpeg|png)$/.test(file.type) || /\.(jpe?g|png)$/i.test(file.name)
		const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
		if (!pdf && !(image && ocr.acceptsImages)) { notifyError(ocr.acceptsImages ? 'Bitte ein PDF oder Foto (JPG/PNG) auswählen.' : 'Bitte ein PDF auswählen.'); return }
		if (current.scan?.id && current.scan.status !== 'COMPLETED') {
			await api(`${apiBase()}/assistant/capture-imports/${Number(current.scan.id)}/discard`, { method: 'POST', feedback: false, loadingLabel: false }).catch(() => {})
		}
		current.scan = { status: 'UPLOADING', originalName: file.name }; current.suggestions = []; current.accepted = {}
		documentState(current, scanLine(current.scan)); renderSuggestions(current)
		const body = new FormData(); body.append('document', file); body.append('templateKey', 'AUFTRAGSERFASSUNG_STANDARD'); body.append('templateVersion', '1')
		try {
			const item = await api(`${apiBase()}/assistant/capture-imports`, { method: 'POST', body, feedback: false, loadingLabel: 'Dokument wird sicher gespeichert …' })
			if (current.closed) { api(`${apiBase()}/assistant/capture-imports/${Number(item.id)}/discard`, { method: 'POST', feedback: false, loadingLabel: false }).catch(() => {}); return }
			received(current, item)
		} catch (error) { current.scan = null; documentState(current, ''); notifyError(error.message) }
	}

	function received(current, item) {
		current.scan = item
		documentState(current, scanLine(item))
		if (item.status === 'EXTRACTION_READY') applyRecognized(current, item.suggestions || [])
		else if (BUSY.includes(item.status)) poll(current, Number(item.id), Date.now())
	}

	function poll(current, id, startedAt) {
		clearTimeout(current.polling)
		if (Date.now() - startedAt > 15 * 60 * 1000) { documentState(current, `${scanLine(current.scan)}<p class="bp-muted">Die Texterkennung dauert ungewöhnlich lange. Sie können trotzdem anlegen – das Dokument wird in der Akte abgelegt.</p>`); return }
		current.polling = setTimeout(async () => {
			if (current.closed) return
			try { received(current, await api(`${apiBase()}/assistant/capture-imports/${id}`, { feedback: false, loadingLabel: false })) } catch { poll(current, id, startedAt) }
		}, 2500)
	}

	/** Nur Felder, die zur Vorgangsart passen (Aufträge ohne Sterbefall übernehmen Auftraggeber- und ggf. Verstorbenenangaben). */
	function relevantSuggestions(current, suggestions) {
		if (current.kind === 'STERBEFALL') return suggestions.filter((item) => item.field && String(item.value ?? '').trim() !== '')
		if (current.kind === 'VORSORGE') return suggestions.filter((item) => PRECARE_FIELDS.includes(item.field) && String(item.value ?? '').trim() !== '')
		return suggestions.filter((item) => [...ORDER_CLIENT_FIELDS, ...ORDER_DECEASED_FIELDS].includes(item.field) && String(item.value ?? '').trim() !== '')
	}

	function applyRecognized(current, suggestions) {
		current.suggestions = orderSuggestions(relevantSuggestions(current, suggestions))
		// 0.92.24: abgeleitete Vorschläge (Anrede aus dem Vornamen, preselect: false) sind nicht vorausgewählt
		current.accepted = Object.fromEntries(current.suggestions.map((item) => [item.field, item.preselect !== false]))
		renderSuggestions(current)
		prefillFromSuggestions(current)
		suggestTemplate(current)
		if (!current.suggestions.length) documentState(current, `${scanLine(current.scan)}<p class="bp-muted">Im Dokument wurden keine passenden Angaben erkannt. Das Dokument wird trotzdem in der Akte abgelegt.</p>`)
	}

	const displayValue = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value).split('-').reverse().join('.') : String(value)
	/** 0.92.24: Kennwerte der neuen Vorschläge lesbar zeigen (Trauerfeier, Rente, Beisetzung, Notiz). */
	const BURIAL_HINTS = { URN_FAMILY: 'Urnenbeisetzung im Familien-/Urnengrab', URN_ANONYMOUS: 'anonyme Urnenbeisetzung', TREE: 'Baumbestattung', FOREST: 'Waldbestattung', SEA_BALTIC: 'Seebestattung Ostsee', SEA_NORTH: 'Seebestattung Nordsee', SEA: 'Seebestattung', URN_HANDOVER: 'Urne an Angehörige', EARTH_FAMILY: 'Erdbestattung im Familiengrab' }
	/** 0.93.1: Auswahlwerte über die Werteliste dieser Installation lesbar zeigen; der gespeicherte Wert bleibt unverändert. */
	const LIST_KEYS = { salutation: 'SALUTATION', order_client_salutation: 'SALUTATION', gender: 'GENDER', civil_status: 'CIVIL_STATUS', religion: 'RELIGION', order_client_relation: 'RELATIONSHIP_DECEASED' }
	function listLabel(field, value) {
		const listKey = ctx.listMap?.[field] || LIST_KEYS[field]
		if (!listKey) return ''
		const items = (state.customizing || []).find((list) => list.key === listKey)?.items || []
		const matched = matchListValue(items, value)
		if (!matched) return ''
		const entry = items.find((item) => String(Array.isArray(item) ? item[0] : item.value) === String(matched))
		if (!entry) return matched
		return String(Array.isArray(entry) ? (entry[1] ?? entry[0]) : (entry.label ?? matched))
	}
	/** 0.93.1: Nur das aus der Anrede abgeleitete Geschlecht – auch alte Capture-Importe ohne derivedFrom. */
	const genderFromSalutation = (item) => item?.field === 'gender' && (item.derivedFrom === 'salutation' || (item.origin === 'DERIVED' && /^Anrede\s*:/i.test(String(item.source ?? ''))))
	/** 0.93.1: Geschlecht direkt nach „Anrede“ einsortieren; alles andere behält seine Reihenfolge. */
	function orderSuggestions(suggestions) {
		const linked = suggestions.filter(genderFromSalutation)
		if (!linked.length) return suggestions
		const remaining = suggestions.filter((item) => !genderFromSalutation(item))
		const at = remaining.findIndex((item) => item.field === 'salutation')
		if (at < 0) return suggestions
		return [...remaining.slice(0, at + 1), ...linked, ...remaining.slice(at + 1)]
	}
	function suggestionText(item) {
		const value = String(item.value ?? '')
		if (item.field === 'burial_variant_hint') {
			const code = variantForHint(value)
			return `${BURIAL_HINTS[value] || value}${code ? ` → ${variantLabel(code)}` : ' (keine passende Variante in dieser Installation)'}`
		}
		let text
		if (item.field === 'with_funeral_ceremony' || item.field === 'receives_pension') text = value === '1' ? 'ja' : value === '0' ? 'nein' : value
		else if (item.field === 'ceremony_kind') text = value === 'URN' ? 'Urnentrauerfeier' : value === 'COFFIN' ? 'Trauerfeier am Sarg' : value
		else if (item.field === 'funeral_type') text = variantLabel(rootVariantFor(value)) || value
		else text = listLabel(item.field, value) || displayValue(value)
		return genderFromSalutation(item) ? `${text} – aus der Anrede` : text
	}
	function renderSuggestions(current) {
		current.suggestions = orderSuggestions(current.suggestions)
		const target = current.form.querySelector('[data-create-suggestions]')
		if (!target) return
		if (!current.suggestions.length) { target.innerHTML = ''; return }
		const text = (item) => item.field === 'case_note' ? esc(String(item.value)).replaceAll('\n', '<br>') : esc(suggestionText(item))
		const uncertain = (item) => Number(item.confidence) < 0.6 ? ` <small class="bp-warning-text">(unsicher${item.origin === 'FIRST_NAME' ? ' – aus dem Vornamen abgeleitet' : ''})</small>` : ''
		target.innerHTML = `<fieldset class="bp-create-suggestions"><legend>Erkannte Angaben – bitte mit dem Dokument vergleichen</legend>${current.suggestions.map((item, index) => `<label class="bp-inline-check"><input type="checkbox" data-create-suggestion="${index}" ${current.accepted[item.field] ? 'checked' : ''}> <span><b>${esc(item.label || item.field)}:</b> ${text(item)}${uncertain(item)}</span></label>`).join('')}<p class="bp-muted">Angehakte Angaben werden übernommen; leere Felder oben sind bereits vorbelegt.${current.suggestions.some((item) => item.preselect === false) ? ' Abgeleitete Angaben (z. B. Geschlecht aus dem Vornamen) sind nicht angehakt.' : ''}</p></fieldset>`
		target.querySelectorAll('[data-create-suggestion]').forEach((box) => box.addEventListener('change', () => { current.accepted[current.suggestions[Number(box.dataset.createSuggestion)].field] = box.checked }))
	}

	/** Leere Felder des Dialogs aus den Vorschlägen vorbelegen (nie überschreiben). */
	function prefillFromSuggestions(current) {
		const value = (field) => current.suggestions.find((item) => item.field === field)?.value || ''
		const fill = (name, text) => { const input = current.form.elements[name]; if (input && !String(input.value || '').trim() && text) input.value = text }
		if (current.kind === 'STERBEFALL') {
			fill('firstName', value('first_name')); fill('lastName', value('last_name')); fill('dateOfDeath', value('date_of_death'))
		} else if (current.kind === 'VORSORGE') {
			fill('firstName', value('first_name')); fill('lastName', value('last_name')); fill('dateOfBirth', value('date_of_birth'))
		} else {
			fill('lastName', value('order_client_name')); fill('firstName', value('order_client_first_name'))
			fill('deceasedFirstName', value('first_name')); fill('deceasedLastName', value('last_name')); fill('dateOfDeath', value('date_of_death'))
		}
		const branch = value('branch'); if (branch && current.form.elements.branch && [...current.form.elements.branch.options].some((option) => option.value === branch)) current.form.elements.branch.value = branch
	}

	// ------------------------------------------------------------------------------------------- Anlegen

	/** Stammdaten des neuen Falls: Pflichtangaben, angehakte Vorschläge, Vorlage (Variante, Trauerfeier). */
	function buildMasterData(current, values, template) {
		const trim = (value) => String(value || '').trim()
		const accepted = Object.fromEntries(current.suggestions.filter((item) => current.accepted[item.field]).map((item) => [item.field, String(item.value)]))
		const funeralType = accepted.funeral_type; delete accepted.funeral_type // Die Bestattungsart bestimmt ausschließlich der Variantenbaum.
		// 0.92.24: Hilfsangaben, die keine Stammdaten sind (Variante/Vorlage, Fallnotiz)
		const burialHint = accepted.burial_variant_hint; const caseNote = accepted.case_note
		delete accepted.burial_variant_hint; delete accepted.ceremony_kind; delete accepted.case_note
		const data = { responsible_employee: currentUser(), status: 'NEU', branch: String(values.branch || '') }
		if (current.kind === 'STERBEFALL') {
			Object.assign(data, { guardianship_status: 'NEIN', death_time_mode: 'EXAKT', last_residence_country: 'Deutschland', guardian_country: 'Deutschland', order_client_country: 'Deutschland', invoice_country: 'Deutschland' }, accepted)
			data.first_name = trim(values.firstName); data.last_name = trim(values.lastName); data.branch = String(values.branch || '')
			if (values.dateOfDeath) data.date_of_death = String(values.dateOfDeath)
		} else if (current.kind === 'VORSORGE') {
			// 0.89.7: Die vorsorgende Person ist zugleich Vertragspartner/in.
			for (const field of PRECARE_FIELDS) if (accepted[field] && field !== 'branch') data[field] = accepted[field]
			data.first_name = trim(values.firstName); data.last_name = trim(values.lastName); data.date_of_birth = String(values.dateOfBirth || '')
			Object.assign(data, { order_client_name: data.last_name, order_client_first_name: data.first_name, order_client_relation: 'Selbst' })
		} else {
			const type = orderTypes().find((entry) => entry.key === values.orderType)
			const needs = Boolean(type?.requiresDeceased)
			for (const field of ORDER_CLIENT_FIELDS) if (accepted[field] && field !== 'branch') data[field] = accepted[field]
			if (needs) for (const field of ['place_of_death', 'date_of_birth']) if (accepted[field]) data[field] = accepted[field]
			data.order_client_name = trim(values.lastName); data.order_client_first_name = trim(values.firstName); data.order_client_relation = data.order_client_relation || (trim(values.firstName) ? 'Kunde' : 'Firma')
			if (!trim(values.firstName) && trim(values.lastName)) { data.order_client_company = trim(values.lastName); data.order_client_name = '' }
			data.first_name = needs ? trim(values.deceasedFirstName) : trim(values.firstName)
			data.last_name = needs ? trim(values.deceasedLastName) : trim(values.lastName)
			if (needs && values.dateOfDeath) data.date_of_death = String(values.dateOfDeath)
		}
		const warnings = []
		if (template?.burialVariantCode) {
			if (variantExists(template.burialVariantCode)) data.burial_variant_code = refinedVariant(template.burialVariantCode, burialHint, funeralType)
			else warnings.push(`Die Bestattungsvariante der Vorlage (${template.burialVariantCode}) gibt es in dieser Installation nicht; bitte in den Stammdaten wählen.`)
		} else if ((funeralType || burialHint) && ['STERBEFALL', 'VORSORGE'].includes(current.kind)) {
			const code = refinedVariant('', burialHint, funeralType); if (code) data.burial_variant_code = code
		}
		if (template && ['0', '1'].includes(String(template.withCeremony))) data.with_funeral_ceremony = String(template.withCeremony)
		const confirmed = Object.keys(accepted).concat(funeralType ? ['funeral_type'] : [], burialHint ? ['burial_variant_hint'] : [], caseNote ? ['case_note'] : [])
		return { data, warnings, confirmedFields: confirmed, caseNote: String(caseNote || '') }
	}

	function validate(current, values) {
		const missing = []
		const trim = (value) => String(value || '').trim()
		if (current.kind !== 'AUFTRAG') {
			if (!trim(values.firstName)) missing.push('Vorname')
			if (!trim(values.lastName)) missing.push('Nachname')
			if (current.kind === 'VORSORGE' && !values.dateOfBirth) missing.push('Geburtsdatum')
		} else {
			if (!values.orderType) missing.push('Auftragsart')
			if (!trim(values.lastName)) missing.push('Nachname oder Firma')
			if (current.form.elements.deceasedLastName?.required && !trim(values.deceasedLastName)) missing.push('Nachname der verstorbenen Person')
			if (current.form.elements.deceasedFirstName?.required && !trim(values.deceasedFirstName)) missing.push('Vorname der verstorbenen Person')
		}
		return missing
	}

	async function submit(current) {
		const button = current.form.querySelector('[data-create-submit]')
		if (button.disabled) return
		const values = Object.fromEntries(new FormData(current.form).entries())
		const errorBox = current.form.querySelector('[data-create-error]')
		const missing = validate(current, values)
		if (missing.length) { errorBox.textContent = `Bitte ergänzen: ${missing.join(', ')}.`; errorBox.dataset.state = 'error'; return }
		errorBox.textContent = ''
		const template = selectedTemplate(current)
		const { data, warnings, confirmedFields, caseNote } = buildMasterData(current, values, template)
		const body = new URLSearchParams({ masterData: JSON.stringify(data), firstName: data.first_name, lastName: data.last_name, branch: data.branch, responsibleEmployee: data.responsible_employee, creationToken: current.token })
		if (current.kind === 'AUFTRAG') { body.set('caseKind', 'AUFTRAG'); body.set('orderType', String(values.orderType || '')) }
		if (current.kind === 'VORSORGE') body.set('caseKind', 'VORSORGE')
		button.disabled = true; button.textContent = 'Wird angelegt …'
		let created
		try {
			created = await api(ctx.urls.cases, { method: 'POST', body, feedback: false, loadingLabel: `${KIND[current.kind].label} wird angelegt …` })
		} catch (error) { button.disabled = false; button.textContent = 'Anlegen und weiter erfassen'; errorBox.textContent = error.message; errorBox.dataset.state = 'error'; return }
		const summary = { caseId: Number(created.id), lines: [], warnings: [...warnings] }
		const accepted = confirmedFields.length
		if (current.scan?.id) {
			try {
				await api(`${apiBase()}/assistant/capture-imports/${Number(current.scan.id)}/complete`, { method: 'POST', feedback: false, loadingLabel: 'Dokument wird in der Akte abgelegt …', body: new URLSearchParams({ caseId: String(created.id), confirmedFields: JSON.stringify(confirmedFields) }) })
				current.scan.status = 'COMPLETED'
				summary.lines.push(`Dokument „${current.scan.originalName || 'Dokument'}“ unter „Dokumente“ abgelegt${accepted ? `, ${accepted} erkannte ${accepted === 1 ? 'Angabe' : 'Angaben'} übernommen` : ''}.`)
			} catch (error) { summary.warnings.push(`Das Dokument konnte nicht in der Akte abgelegt werden (${error.message}). Bitte unter „Dokumente“ hochladen.`) }
		}
		// 0.92.24: Notizen des Bogens als Fallnotiz (Kategorie „Gesprächsnotiz“)
		if (caseNote) {
			try {
				await api(`${apiBase()}/cases/${Number(created.id)}/notes`, { method: 'POST', feedback: false, loadingLabel: 'Notizen werden übernommen …', body: new URLSearchParams({ text: `Aus dem Erfassungsbogen:\n${caseNote}`, category: 'Gesprächsnotiz' }) })
				summary.lines.push('Notizen aus dem Dokument als Fallnotiz (Gesprächsnotiz) abgelegt.')
			} catch (error) { summary.warnings.push(`Die Notizen konnten nicht als Fallnotiz abgelegt werden (${error.message}).`) }
		}
		if (data.burial_variant_code && !template) summary.lines.push(`Bestattungsart „${variantLabel(data.burial_variant_code)}“ aus dem Dokument gesetzt.`)
		if (template) {
			const set = [data.burial_variant_code ? `${current.kind === 'VORSORGE' ? 'Bestattungswunsch' : 'Bestattungsart'} „${data.burial_variant_code === template.burialVariantCode ? (template.burialVariantLabel || data.burial_variant_code) : variantLabel(data.burial_variant_code)}“` : '', data.with_funeral_ceremony === '1' ? 'mit Trauerfeier' : (data.with_funeral_ceremony === '0' ? 'ohne Trauerfeier' : '')].filter(Boolean).join(', ')
			let services = ''
			if ((template.articles || []).length || template.typicalCosts) {
				try {
					const result = await api(`${apiBase()}/cases/${Number(created.id)}/creation-template`, { method: 'POST', feedback: false, loadingLabel: 'Leistungen der Vorlage werden übernommen …', body: new URLSearchParams({ template: template.key }) })
					services = result.applied ? `${result.applied} ${result.applied === 1 ? 'Leistung' : 'Leistungen'} als Entwurf übernommen${result.typicalCosts ? ` (davon ${result.typicalCosts} typische Fremdkosten)` : ''}` : ''
					if ((result.skipped || []).length) summary.warnings.push(`Nicht übernommen (nicht im Katalog oder inaktiv): Artikel ${result.skipped.join(', ')}.`)
				} catch (error) { summary.warnings.push(`Die Leistungen der Vorlage konnten nicht übernommen werden (${error.message}). Bitte unter „Leistungen“ erfassen.`) }
			}
			summary.lines.push(`Vorlage „${template.label}“: ${[set, services].filter(Boolean).join('; ') || 'keine Änderungen'}.`)
		}
		close(false)
		state.creationSummary = summary
		state.cases = [created, ...(state.cases || []).filter((item) => Number(item.id) !== Number(created.id))]
		let taskCount = 0
		try {
			if (ctx.openCaseById) await ctx.openCaseById(created.id)
			if (ctx.caseGuidance?.afterCaseCreated) taskCount = Number(await ctx.caseGuidance.afterCaseCreated()) || 0
			state.caseTab = 'master'
			ctx.render()
		} catch (error) { notifyError(error.message) }
		if (!taskCount) notifySuccess(`${KIND[current.kind].label} ${created.caseNumber || ''} wurde angelegt – bitte die Stammdaten ergänzen.`)
		if (summary.warnings.length) notifyWarning(summary.warnings.join(' '))
	}

	/** Hinweiskasten oben in den Stammdaten der gerade angelegten Akte. */
	function summaryBanner() {
		const summary = state.creationSummary
		if (!summary || Number(summary.caseId) !== Number(state.currentCase?.id || 0)) return ''
		const items = [...summary.lines.map((line) => `<li>${esc(line)}</li>`), ...summary.warnings.map((line) => `<li class="bp-warning-text">${esc(line)}</li>`)].join('')
		return `<aside class="bp-create-summary" role="status"><div><b>Neu angelegt – jetzt die weiteren Angaben ergänzen</b>${items ? `<ul>${items}</ul>` : ''}<p class="bp-muted">Die Vollständigkeit zeigt die Übersicht. Leistungen prüfen Sie im Reiter „Leistungen“.</p></div><button type="button" class="bp-secondary" data-create-summary-close>Hinweis ausblenden</button></aside>`
	}

	// Ausblenden über einen Klick irgendwo in der App (die Stammdaten werden laufend neu gezeichnet).
	globalThis.document?.addEventListener?.('click', (event) => {
		if (!event.target?.closest?.('[data-create-summary-close]')) return
		state.creationSummary = null
		event.target.closest('.bp-create-summary')?.remove()
	})

	return { open, close, summaryBanner, templateSummary, buildMasterData: (kind, suggestions, accepted, values, template) => buildMasterData({ kind, suggestions, accepted }, values, template), variantForHint, refinedVariant }
}
