// 0.93.0: Transportauftrag am Termin mit Transportart je Terminart (Verstorbene, Urne, Waren und Ausstattung).
//
// Der Termin hat genau einen Ort – den Abholort (dort muss man hin, so auch im Kalender). Zielort, Ansprechpartner, was
// transportiert wird, Unterlagen, Hinweise und Kilometer stehen im Abschnitt „Transportauftrag“ (data.transport). Daraus
// erzeugt der Server das PDF „Transportauftrag“ mit Übernahmeprotokoll, Urnenbegleitschein oder Lieferschein.
//
// Vorbelegung nur aus eindeutigen Quellen (Rückmeldung aus der Einweisung 20.12.2026), sonst bleibt das Feld leer:
//  - Verstorbene: Abholort aus Stammdaten „Überführung von“ bzw. „Aufenthaltsort des Leichnams“, Zielort aus
//    „Überführung nach“ oder aus dem Ablauf (Kühlraum, Aufbahrung in der Kapelle, Termin „Einäscherung“).
//  - Urne: Abholort aus dem Krematorium der Stammdaten (Anschrift aus dem Adressbuch), Zielort Friedhof bzw.
//    „Übergabe an Angehörige“ laut Urnenübergabe.
//  - Waren und Ausstattung: Zielort aus dem Ort der Trauerfeier, „Was wird transportiert“ aus den Leistungen des Falls
//    (Blumen/Ausstattung, Menge, Hinweis/Schleifentext).

export const TRANSFER_TYPE_KEY = 'UEBERFUEHRUNG'
export const TRANSPORT_KIND_DECEASED = 'VERSTORBENE'
export const TRANSPORT_KIND_URN = 'URNE'
export const TRANSPORT_KIND_GOODS = 'WAREN'
export const TRANSPORT_KINDS = [TRANSPORT_KIND_DECEASED, TRANSPORT_KIND_URN, TRANSPORT_KIND_GOODS]
export const TRANSPORT_KIND_LABELS = { VERSTORBENE: 'Verstorbene', URNE: 'Urne', WAREN: 'Waren und Ausstattung' }
export const TRANSPORT_TEXT_FIELDS = ['destination', 'pickupContact', 'destinationContact', 'goods', 'urnNumber', 'documents', 'notes']

const clean = (value) => String(value ?? '').trim()
const FLOWER_GROUPS = new Set(['510', '520'])
const EQUIPMENT_GROUPS = new Set(['220'])

export function normalizeTransportKind(value) {
	const kind = clean(value).toLocaleUpperCase('de')
	return TRANSPORT_KINDS.includes(kind) ? kind : ''
}

/** Liefert die Transportart einer Terminart; alte Terminarten ohne transportKind werden abwärtskompatibel eingeordnet. */
export function transportKindOf(type) {
	if (!type) return ''
	const explicit = normalizeTransportKind(type.transportKind)
	if (explicit) return explicit
	if (clean(type.transportKind)) return ''
	if (type.transport === false) return ''
	const key = clean(type.key).toLocaleUpperCase('de')
	if (key === TRANSFER_TYPE_KEY) return TRANSPORT_KIND_DECEASED
	if (type.transport === true) return TRANSPORT_KIND_GOODS
	return ''
}

/** Hat die Terminart eine Transportart? (Mitgelieferte Terminvorlagen ohne Terminplanung: nur die Überführung.) */
export function isTransportType(type) {
	return transportKindOf(type) !== ''
}

/** Überführung des Leichnams (nur dann ist die Transportart Verstorbene). */
export function isTransferType(type) {
	return transportKindOf(type) === TRANSPORT_KIND_DECEASED
}

function branchAddress(branch) {
	if (!branch) return ''
	const place = [clean(branch.postalCode), clean(branch.city)].filter(Boolean).join(' ')
	return [clean(branch.name), clean(branch.street), place].filter(Boolean).join(', ')
}

function contactAddress(contacts, title) {
	const contact = (contacts || []).find((entry) => clean(entry.title).toLocaleLowerCase('de') === clean(title).toLocaleLowerCase('de'))
	const data = contact?.data || {}
	const place = [clean(data.postalCode || data.postal_code), clean(data.city)].filter(Boolean).join(' ')
	const parts = [clean(title), clean(data.street), place].filter(Boolean)
	return parts.length > 1 ? parts.join(', ') : clean(title)
}

function goodsFocus(type) {
	const text = clean(`${type?.key || ''} ${type?.name || type?.label || ''}`).toLocaleLowerCase('de')
	if (/blum|floristik/.test(text)) return 'flowers'
	if (/ausstattung/.test(text)) return 'equipment'
	return ''
}

function isGoodsPosition(item, focus) {
	const key = clean(item.articleGroupKey || item.articleGroup)
	const name = clean(item.articleGroupName || item.articleGroup)
	const flowers = FLOWER_GROUPS.has(key) || /blum|floristik|schmuck|kranz|gesteck/i.test(name)
	const equipment = EQUIPMENT_GROUPS.has(key) || /ausstattung/i.test(name)
	if (focus === 'flowers') return flowers
	if (focus === 'equipment') return equipment
	return flowers || equipment
}

function quantityOf(item) {
	if (item.orderedQuantityMilli !== undefined && item.orderedQuantityMilli !== null) return Number(item.orderedQuantityMilli) / 1000
	if (item.quantityMilli !== undefined && item.quantityMilli !== null) return Number(item.quantityMilli) / 1000
	return Number(item.quantity || 0)
}

/** Vorschlag für „Was wird transportiert“ aus den Fallleistungen: Menge, Bezeichnung und Hinweis/Schleifentext. */
export function goodsProposal(services = [], type = null) {
	const focus = goodsFocus(type)
	const lines = []
	for (const item of services || []) {
		if (!item || item.serviceStatus === 'STORNIERT' || item.isPackageHeader || !isGoodsPosition(item, focus)) continue
		const title = clean(item.title)
		const quantity = quantityOf(item)
		if (!title || !(quantity > 0)) continue
		const quantityText = quantity.toLocaleString('de-DE', { maximumFractionDigits: 3 })
		const rawNote = clean(item.note).replace(/^Laut Auftragsformular:\s*/i, '')
		const note = rawNote.replace(/^Schleifentext:\s*/i, '')
		let detail = ''
		if (note && !title.includes(note)) detail = /(schleif|schleife|schleifentext)/i.test(`${rawNote} ${title}`) ? ` – Schleifentext: ${note}` : ` – Hinweis: ${note}`
		lines.push(`${quantityText} × ${title}${detail}`)
	}
	return lines.join('\n')
}

/**
 * Vorbelegung des Transportauftrags. Ergebnis: { pickup, destination, sources, goods? } – leer, wenn keine eindeutige
 * Quelle vorliegt.
 *
 * @param {object} options
 * @param {object} options.type Terminart
 * @param {object} options.caseData Stammdaten des Falls
 * @param {Array} options.schedules Termine des Falls (Records)
 * @param {Array} options.services Leistungspositionen des Falls (für Waren und Ausstattung)
 * @param {number} options.recordId der Termin selbst (zählt nicht als Quelle)
 * @param {Array} options.resources Ressourcen der Terminplanung
 * @param {Array} options.branches Niederlassungen
 * @param {Array} options.contacts Nextcloud-Kontakte
 * @param {string} options.caseBranch Niederlassung des Falls
 */
export function transportDefaults({ type, caseData = {}, schedules = [], services = [], recordId = 0, resources = [], branches = [], contacts = [], caseBranch = '' } = {}) {
	const result = { pickup: '', destination: '', sources: {} }
	const kind = transportKindOf(type)
	if (!kind) return result
	const others = (schedules || []).filter((item) => Number(item.id) !== Number(recordId) && item.status !== 'ABGESAGT')
	if (kind === TRANSPORT_KIND_DECEASED) {
		if (clean(caseData.transfer_from)) {
			result.pickup = clean(caseData.transfer_from)
			result.sources.pickup = 'Stammdaten „Überführung von“'
		} else if (clean(caseData.current_body_location)) {
			result.pickup = clean(caseData.current_body_location)
			result.sources.pickup = 'Stammdaten „Aufenthaltsort des Leichnams“'
		}
		if (clean(caseData.transfer_to)) { result.destination = clean(caseData.transfer_to); result.sources.destination = 'Stammdaten „Überführung nach“'; return result }
		const byKey = Object.fromEntries((resources || []).map((resource) => [String(resource.key), resource]))
		const candidates = []
		for (const item of others) {
			const data = item.data || {}
			const key = String(data.scheduleTypeKey || data.schedulePresetKey || '').toUpperCase()
			for (const resourceKey of data.resourceKeys || []) {
				const resource = byKey[String(resourceKey)]
				if (!resource) continue
				const cooling = String(resource.resourceType || '').toUpperCase() === 'ROOM' && /kühl|kuehl/i.test(`${resource.key} ${resource.name}`)
				const chapel = String(resource.resourceType || '').toUpperCase() === 'CHAPEL' && key === 'AUFBAHRUNG'
				if (!cooling && !chapel) continue
				const branchKey = (resource.branchKeys || []).length === 1 ? resource.branchKeys[0] : caseBranch
				const address = branchAddress((branches || []).find((branch) => branch.key === branchKey))
				if (address) candidates.push({ value: address, source: `${cooling ? 'Kühlraum' : 'Aufbahrung'} im Termin „${item.title || key}“` })
			}
			if (key === 'EINAESCHERUNG' && clean(caseData.crematorium_contact)) candidates.push({ value: contactAddress(contacts, caseData.crematorium_contact), source: `Termin „${item.title || 'Einäscherung'}“ (Krematorium)` })
		}
		const distinct = [...new Map(candidates.map((entry) => [entry.value, entry])).values()]
		if (distinct.length === 1) { result.destination = distinct[0].value; result.sources.destination = distinct[0].source }
		return result
	}
	if (kind === TRANSPORT_KIND_URN) {
		if (clean(caseData.crematorium_contact)) {
			result.pickup = contactAddress(contacts, caseData.crematorium_contact)
			result.sources.pickup = 'Stammdaten „Krematorium aus Nextcloud-Kontakten“'
		}
		const handover = clean(caseData.urn_handover_type)
		const toRelatives = /angehörig|persönlich|persoenlich|privat|urn_handover/i.test(`${handover} ${clean(caseData.burial_variant_code)}`)
		if (toRelatives) {
			result.destination = 'Übergabe an Angehörige'
			result.sources.destination = 'Stammdaten „Übergabe der Urne“'
		} else if (clean(caseData.cemetery_contact)) {
			result.destination = contactAddress(contacts, caseData.cemetery_contact)
			result.sources.destination = 'Stammdaten „Friedhof aus Nextcloud-Kontakten“'
		}
		return result
	}
	if (kind === TRANSPORT_KIND_GOODS) {
		const goods = goodsProposal(services, type)
		if (goods) {
			result.goods = goods
			result.sources.goods = 'Leistungen des Falls (Blumen/Ausstattung)'
		}
		const candidates = []
		for (const item of others) {
			const data = item.data || {}
			const key = clean(data.scheduleTypeKey || data.schedulePresetKey).toLocaleUpperCase('de')
			const ceremony = ['TRAUERFEIER_1', 'TRAUERFEIER_2'].includes(key) || /trauerfeier/i.test(clean(data.appointmentCategory))
			const location = clean(data.location)
			if (ceremony && location) candidates.push({ value: location, source: `Termin „${clean(item.title || data.appointmentCategory || 'Trauerfeier')}“` })
		}
		const distinct = [...new Map(candidates.map((entry) => [entry.value, entry])).values()]
		if (distinct.length === 1) { result.destination = distinct[0].value; result.sources.destination = distinct[0].source }
	}
	return result
}

/** Abschnitt „Transportauftrag“ im Terminformular. */
export function transportSectionHtml(transport = {}, defaults = {}, esc = (value) => String(value ?? ''), options = {}) {
	const kind = options.kind !== undefined ? options.kind : (options.transfer ? TRANSPORT_KIND_DECEASED : TRANSPORT_KIND_GOODS)
	const value = (field) => clean(transport[field] ?? ((field === 'destination' || field === 'goods') ? defaults[field] : ''))
	const source = clean(transport.sources?.destination || (clean(transport.destination) ? '' : defaults.sources?.destination))
	const goodsSource = clean(transport.sources?.goods || (clean(transport.goods) ? '' : defaults.sources?.goods))
	const document = transport.document || null
	const mailed = transport.mailed || null
	const mailedAt = mailed?.at ? new Date(mailed.at) : null
	const mailedTime = mailedAt && !Number.isNaN(mailedAt.getTime()) ? mailedAt.toLocaleString('de-DE') : String(mailed?.at || '')
	const mailedNames = (mailed?.recipients || []).map((entry) => entry.name || entry.email || entry.uid).filter(Boolean).join(', ')
	// 0.93.1: „Wunsch laut Erfassung“ betrifft nur die Abholung einer verstorbenen Person.
	const wish = kind === TRANSPORT_KIND_DECEASED ? clean(options.wish) : ''
	const field = (name, label, placeholder = '', rows = 0) => rows
		? `<label><span>${label}</span><textarea name="transport_${name}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value(name))}</textarea></label>`
		: `<label><span>${label}</span><input name="transport_${name}" value="${esc(value(name))}" placeholder="${esc(placeholder)}"></label>`
	const documentLine = transportDocumentLine(document, esc)
	const mailedLine = mailed?.at ? `<p class="bp-record-case-context" data-transport-mailed>zuletzt gesendet am ${esc(mailedTime)}${mailedNames ? ` an ${esc(mailedNames)}` : ''}</p>` : ''
	const pdfReady = Number(document?.pdfFileId || 0) > 0 || Boolean(document?.fileId && (!document.path || /\.pdf$/i.test(String(document.path))))
	const mailAvailability = options.businessMail || null
	const mailUnavailable = mailAvailability?.enabled !== true
	const mailReason = !pdfReady ? 'Zuerst den Transportauftrag (PDF) erzeugen.' : (mailUnavailable ? (mailAvailability?.reason || 'Geschäfts-Postfach ist nicht verfügbar.') : '')
	const mailDisabled = !pdfReady || mailUnavailable
	const goodsPlaceholder = kind === TRANSPORT_KIND_DECEASED ? 'leer: die verstorbene Person' : (kind === TRANSPORT_KIND_URN ? 'leer: die Urne' : 'z. B. 2 Kränze, Gesteck, Kondolenzbuch')
	const documentNote = kind === TRANSPORT_KIND_DECEASED
		? 'Nach dem Speichern; enthält das Übernahmeprotokoll zum Unterschreiben auf Papier.'
		: (kind === TRANSPORT_KIND_URN ? 'Nach dem Speichern; enthält den Urnenbegleitschein mit Übergabe-Unterschrift.' : 'Nach dem Speichern; enthält den Lieferschein mit Positionen und „Empfang bestätigt“.')
	const urnField = `<label data-transport-kind-field="URNE" ${kind === TRANSPORT_KIND_URN ? '' : 'hidden'}><span>Einäscherungs-/Urnennummer</span><input name="transport_urnNumber" value="${esc(value('urnNumber'))}" placeholder="z. B. 12345/2026"></label>`
	return `<fieldset class="bp-transport-order" id="schedule-transport" data-transport-kind="${esc(kind)}" hidden><legend>Transportauftrag</legend>
		${wish ? `<p class="bp-record-case-context" data-transport-wish>Wunsch laut Erfassung: ${esc(wish)}</p>` : ''}
		<div class="bp-form-grid">
			<label class="bp-span-2"><span>Zielort</span><input name="transport_destination" value="${esc(value('destination'))}" placeholder="z. B. Kühlraum der Niederlassung, Krematorium, Friedhof"><small data-transport-source="destination" ${source ? '' : 'hidden'}>${source ? `Vorbelegt aus: ${esc(source)} – bitte prüfen.` : ''}</small></label>
			${field('pickupContact', 'Ansprechpartner am Abholort', 'Name, Telefon')}
			${field('destinationContact', 'Ansprechpartner am Zielort', 'Name, Telefon')}
			${urnField}
			<label class="bp-span-2"><span>Was wird transportiert</span><textarea name="transport_goods" rows="2" placeholder="${esc(goodsPlaceholder)}">${esc(value('goods'))}</textarea><small data-transport-source="goods" ${goodsSource ? '' : 'hidden'}>${goodsSource ? `Vorbelegt aus: ${esc(goodsSource)} – bitte prüfen.` : ''}</small></label>
			${field('documents', 'Mitzunehmende Unterlagen', 'z. B. Todesbescheinigung, Personalausweis', 2)}
			${field('notes', 'Hinweise', 'Zugang, Etage, Schlüssel, Trage, Kühlung …', 2)}
			<label><span>Entfernung (km)</span><input name="transport_distanceKm" inputmode="decimal" value="${esc(clean(transport.distanceKm).replace('.', ','))}" placeholder="z. B. 12,5"><small>Grundlage für weitere Kilometer in der Abrechnung.</small></label>
		</div>
		${documentLine}
		${mailedLine}
		<label class="bp-inline-check bp-transport-mail-after"><input type="checkbox" name="transportMailAfterCreate" ${options.mailAfterCreate ? 'checked' : ''}> Transportauftrag nach dem Erzeugen per E-Mail an die eingeteilten Mitarbeitenden senden</label>
		<div class="bp-row-actions" data-transport-actions ${options.editing ? '' : 'hidden'}><button type="button" class="bp-secondary generate-transport-order">Transportauftrag erzeugen (PDF)</button><small data-transport-document-note>${documentNote}</small></div>
		<div class="bp-row-actions" data-transport-mail-actions ${options.editing ? '' : 'hidden'}><button type="button" class="bp-secondary send-transport-mail" ${mailDisabled ? 'disabled' : ''}>Per E-Mail an Fahrer senden …</button>${mailReason ? `<small data-transport-mail-hint>${esc(mailReason)}</small>` : ''}</div>
		${options.editing ? '' : '<p class="bp-muted" data-transport-save-first>Den Transportauftrag (PDF) erzeugen Sie nach dem Speichern im Termin.</p>'}
	</fieldset>`
}

/** 0.93.1: Zeile „Erzeugt: …“ mit Knopf „PDF öffnen“; ohne erzeugtes Dokument bleibt sie versteckt und leer. */
export function transportDocumentLine(document, esc = (value) => String(value ?? '')) {
	if (!document?.fileId) return '<p class="bp-record-case-context" data-transport-document hidden></p>'
	return `<p class="bp-record-case-context" data-transport-document>Erzeugt: ${esc(document.title || 'Transportauftrag')}${document.createdAt ? ` · ${esc(new Date(document.createdAt).toLocaleString('de-DE'))}` : ''} <button type="button" class="bp-secondary open-transport-document" data-file-id="${Number(document.fileId)}">PDF öffnen</button></p>`
}

/** Angaben des Abschnitts aus dem Formular lesen. */
export function readTransport(form, defaults = {}) {
	const transport = {}
	for (const field of TRANSPORT_TEXT_FIELDS) transport[field] = clean(form.elements[`transport_${field}`]?.value)
	transport.distanceKm = clean(form.elements.transport_distanceKm?.value)
	const sources = {}
	if (transport.destination && defaults.destination && transport.destination === defaults.destination && defaults.sources?.destination) sources.destination = defaults.sources.destination
	if (transport.goods && defaults.goods && transport.goods === defaults.goods && defaults.sources?.goods) sources.goods = defaults.sources.goods
	const pickup = clean(form.elements.location?.value)
	if (pickup && defaults.pickup && pickup === defaults.pickup && defaults.sources?.pickup) sources.pickup = defaults.sources.pickup
	transport.sources = sources
	return transport
}
