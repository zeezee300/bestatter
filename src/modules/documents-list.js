/**
 * 0.92.18: Dokumente zum Fall als gegliederte Liste – Offen (erwartet / zu erstellen), Erstellt, Eingegangen, Rechnungen –
 * mit Suche und Filter. 0.92.19: kompakte Zeilen mit Symbolknöpfen (compactDocumentRow) statt der großen Karten.
 */
import { dotsIcon, downloadIcon, eyeIcon, fileIcon, imageIcon, mailIcon, printIcon, receiptIcon } from './icons.js'

export const DOCUMENT_GROUPS = [
	['open', 'Offen'],
	['created', 'Erstellt'],
	['received', 'Eingegangen'],
	['invoices', 'Rechnungen'],
]
const DONE_STATES = ['done', 'skipped', 'autoskipped', 'deleted']
/** 0.92.23: Dokumentarten, aus denen „Angaben aus Dokument lesen“ Stammdaten vorschlägt (wie DocumentDataExtractor::SUPPORTED_KINDS). */
export const READABLE_KINDS = ['PERSONALAUSWEIS', 'GEBURTSURKUNDE', 'HEIRATSURKUNDE', 'LEBENSPARTNERSCHAFTSURKUNDE', 'STERBEURKUNDE_PARTNER', 'SCHEIDUNGSURTEIL', 'KRANKENVERSICHERTENKARTE']
export const readableDocument = (item = {}) => Number(item.id) > 0 && READABLE_KINDS.includes(String(item.data?.documentKind || '').toUpperCase())

/**
 * Erwartete und zu erstellende Dokumente aus den Ablaufschritten des Falls; eine Dokumentart bzw. Vorlage erscheint nur einmal
 * (der früheste offene Schritt zählt). Ergänzt um „Todesbescheinigung“, solange sie laut Stammdaten nicht vorliegt.
 */
export function expectedDocuments(process = null, caseItem = {}, options = {}) {
	const result = new Map()
	if (process && Number(process.caseId) === Number(caseItem?.id)) {
		const steps = (process.phases || []).flatMap((phase) => phase.steps || [])
		for (const step of steps) {
			const doc = step.expectedDocument
			if (!doc || DONE_STATES.includes(step.state)) continue
			const id = `${doc.kind}:${doc.key}`
			// 0.92.23: Unterlagen der Liste „Unterlagen der Angehörigen“ erscheinen dort, nicht doppelt als erwartetes Dokument
			if (doc.kind === 'RECEIVE' && options.checklistKinds?.has?.(String(doc.key).toUpperCase())) continue
			const later = !['open', 'overdue'].includes(step.state)
			const current = result.get(id)
			if (current && (!current.later || later)) continue
			result.set(id, { id, kind: doc.kind, key: doc.key, name: doc.name || doc.key, stepTitle: step.title || '', due: step.due || '', overdue: step.state === 'overdue', later })
		}
	}
	const data = caseItem?.masterData || {}
	const certificate = String(data.death_certificate_status || '').toUpperCase()
	const received = new Set((options.receivedKinds || []).map((kind) => String(kind).toUpperCase()))
	if (options.deathCase && !['VORHANDEN', 'GEPRUEFT'].includes(certificate) && !received.has('TODESBESCHEINIGUNG') && !result.has('RECEIVE:TODESBESCHEINIGUNG')) {
		result.set('RECEIVE:TODESBESCHEINIGUNG', { id: 'RECEIVE:TODESBESCHEINIGUNG', kind: 'RECEIVE', key: 'TODESBESCHEINIGUNG', name: 'Todesbescheinigung', stepTitle: 'Stammdaten: Todesbescheinigung noch nicht vorhanden', due: '', overdue: false, later: false })
	}
	return [...result.values()].sort((a, b) => Number(a.later) - Number(b.later) || String(a.due || '9999').localeCompare(String(b.due || '9999')) || a.name.localeCompare(b.name, 'de'))
}

/** Gruppe einer Datei der Fallakte: Rechnungen (Rechnung, Korrektur, Gutschrift, Ordner „Rechnungen“) oder Eingegangen. */
export function fileGroup(file = {}) {
	const text = `${file.documentType || ''} ${file.relativePath || file.path || ''} ${file.title || ''}`
	return /rechnung|gutschrift|korrektur/i.test(text) ? 'invoices' : 'received'
}

/** Suchtext einer Zeile (klein geschrieben). */
export function searchText(...parts) {
	return parts.filter(Boolean).join(' ').toLocaleLowerCase('de-DE')
}

/** Wendet Suche und Filter an: blendet Zeilen und leere Gruppen aus, liefert die Zahl sichtbarer Zeilen. */
export function applyDocumentFilter(container, query = '', group = 'all') {
	if (!container) return 0
	const needle = String(query).trim().toLocaleLowerCase('de-DE')
	let visible = 0
	container.querySelectorAll('[data-doc-group]').forEach((section) => {
		const groupMatches = group === 'all' || section.dataset.docGroup === group
		let count = 0
		section.querySelectorAll('[data-doc-item]').forEach((item) => {
			const show = groupMatches && (!needle || String(item.dataset.docText || '').includes(needle))
			item.hidden = !show
			if (show) count++
		})
		const empty = section.querySelector('[data-doc-empty]')
		section.hidden = !groupMatches || (needle !== '' && count === 0)
		if (empty) empty.hidden = count > 0 || needle !== ''
		visible += count
	})
	return visible
}

const STATUS_LABELS = { ENTWURF: ['Entwurf', ''], ERSTELLT: ['erstellt', ''], FINAL: ['final', 'bp-status-info'], UNTERSCHRIEBEN: ['unterschrieben', 'bp-status-ok'], VERSENDET: ['versendet', 'bp-status-ok'], SIGNATURE_REVIEW: ['Sichtprüfung offen', 'bp-status-warning'], PRUEFUNG: ['Prüfung', 'bp-status-warning'], FREIGEGEBEN: ['freigegeben', 'bp-status-ok'], BEZAHLT: ['bezahlt', 'bp-status-ok'], TEILBEZAHLT: ['teilbezahlt', 'bp-status-warning'], STORNIERT: ['storniert', 'bp-status-danger'], ERSTATTET: ['erstattet', 'bp-status-ok'] } // 0.92.21: storniert/teilbezahlt sichtbar
const IMMUTABLE = ['FINAL', 'UNTERSCHRIEBEN', 'VERSENDET']
const EDITABLE_FORMATS = ['DOCX', 'ODT', 'XLSX', 'ODS', 'PPTX', 'TXT']
const IMAGE_FORMATS = ['PNG', 'JPG', 'JPEG', 'GIF', 'WEBP', 'HEIC', 'TIF', 'TIFF']

/** Kurzes Datum „09.12.“ (laufendes Jahr) bzw. „09.12.2025“. */
export function shortDate(value, now = new Date()) {
	const date = value ? new Date(value) : null
	if (!date || Number.isNaN(date.getTime())) return ''
	const day = `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.`
	return date.getFullYear() === now.getFullYear() ? day : `${day}${date.getFullYear()}`
}

/** Woher das Dokument stammt: Tablet-Unterschrift, Papier, Vorlage, Nextcloud, Paperless, Upload oder Finanzen. */
export function documentSource(item = {}, group = 'created') {
	const data = item.data || {}
	if (data.digitalSignature) return 'Tablet'
	if (data.paperSignature) return 'Papier'
	if (group === 'invoices') return 'Finanzen'
	if (group === 'created' && Number(item.id) > 0) return 'Vorlage'
	if (data.source === 'NEXTCLOUD') return 'Nextcloud'
	if (data.source === 'PAPERLESS') return 'Paperless'
	return 'Upload'
}

/** Anzeigename einer Rechnung aus dem Dateinamen der PDF („Rechnung RE-2026-000001“), sonst der Titel. */
export function invoiceDisplayName(item = {}) {
	const source = String(item.data?.pdf?.fileName || item.data?.path || '')
	return source.match(/(Rechnung|Stornorechnung|Gutschrift) [A-Z]{1,6}-\d{2,4}-\d+/)?.[0] || String(item.title || '')
}

/** Gruppe eines Dokumenteintrags: eigene Rechnungen, Eingänge (Uploads) oder aus Vorlagen erstellt. */
export function recordGroup(item = {}) {
	if (item.data?.invoiceId) return 'invoices'
	return String(item.status || '').toUpperCase() === 'EINGEGANGEN' ? 'received' : 'created'
}

/** Datei-IDs, die schon zu einem Dokumenteintrag gehören (DOCX und PDF) – sie erscheinen nur einmal in der Liste. */
export function knownFileIds(records = []) {
	return new Set(records.flatMap((item) => [Number(item.data?.fileId || 0), Number(item.data?.pdf?.fileId || 0)]).filter(Boolean))
}

/**
 * Eine Zeile der Dokumentliste im Fall: Symbol, Name, Status bzw. Dokumentart, Herkunft und Datum, Symbolknöpfe
 * „Vorschau“, „Herunterladen“, „E-Mail“, „Drucken“ und „Weitere Aktionen“ (⋮). Die Knöpfe tragen dieselben Klassen
 * wie die bisherigen Karten (preview-nextcloud-file, print-nextcloud-pdf, mail-nextcloud-file, business-mail-send,
 * open-nextcloud-file, review-paper-contract) und funktionieren deshalb unverändert.
 */
export function compactDocumentRow(item, { group = 'created', apiBase = '', caseId = 0, caseNumber = '', mailReady = false, esc = (value) => String(value ?? ''), kindLabel = () => '', invoiceStatus = () => '', now = new Date() } = {}) {
	const data = item.data || {}
	const status = String(item.status || '').toUpperCase()
	const immutable = IMMUTABLE.includes(status)
	const pdfId = Number(data.pdf?.fileId || 0)
	const docxId = Number(data.fileId || 0)
	const fileId = pdfId || docxId
	const path = String(data.path || item.title || '')
	const extension = String(data.extension || path.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || '').toUpperCase()
	const format = pdfId ? 'PDF' : (extension || 'DATEI')
	const isPdf = format === 'PDF' || String(data.mimeType || '').toLowerCase() === 'application/pdf'
	const printableId = pdfId || (isPdf ? docxId : 0)
	const mailSource = String(pdfId ? (data.pdf?.fileName || data.pdf?.path || `${item.title}.pdf`) : (data.fileName || path || item.title))
	const fileName = mailSource.split(/[\\/]/).pop() || String(item.title || 'Dokument')
	const mimeType = pdfId ? 'application/pdf' : String(data.mimeType || '')
	// Bearbeitbar ist der Arbeitsstand (DOCX & Co.), auch wenn daneben schon eine PDF liegt
	const editable = !immutable && !data.readOnly && EDITABLE_FORMATS.includes(extension)
	const contentUrl = `${apiBase}/cases/${Number(caseId || item.caseId)}/files/${fileId}/content`
	const actionData = `data-file-id="${fileId}" data-document-title="${esc(item.title)}" data-case-number="${esc(caseNumber)}" data-file-name="${esc(fileName)}" data-mime-type="${esc(mimeType)}" data-share-url="${esc(contentUrl)}"`
	const printData = printableId ? `${actionData.replace(`data-file-id="${fileId}"`, `data-file-id="${printableId}"`)} data-print-url="${esc(`${apiBase}/cases/${Number(caseId || item.caseId)}/files/${printableId}/content.pdf`)}"` : ''
	const businessMail = mailReady && Number(item.id) > 0 && immutable && pdfId > 0
	const icon = group === 'invoices' ? receiptIcon : IMAGE_FORMATS.includes(format) ? imageIcon : fileIcon
	const [statusLabel, statusClass] = STATUS_LABELS[group === 'invoices' ? (String(invoiceStatus(data.invoiceId) || '').toUpperCase() || status) : status] || ['', '']
	const kind = group === 'received' ? String(kindLabel(data.documentKind) || data.documentType || '') : ''
	const title = group === 'invoices' ? invoiceDisplayName(item) : String(item.title || '')
	const chip = statusLabel && group !== 'received' ? `<span class="bp-status ${statusClass}">${esc(statusLabel)}</span>` : `<span class="bp-doc-row-kind">${esc(kind)}</span>`
	const source = documentSource(item, group)
	const when = shortDate(item.date || item.updatedAt || item.createdAt, now)
	const notes = [data.pdfWarning ? `<small class="bp-error">${esc(data.pdfWarning)}</small>` : '', data.notice ? `<small class="bp-warning-text">${esc(data.notice)}</small>` : '', data.technicalLabel ? `<small class="bp-muted">${esc(data.technicalLabel)}</small>` : '', data.eInvoice?.embedded === false && data.eInvoice?.embedError !== undefined && pdfId ? '<small class="bp-warning-text">E-Rechnungsdaten nicht in die PDF eingebettet – die XML liegt separat im Abrechnungsordner und gehört zur Rechnung.</small>' : ''].join('')
	const tooltip = [`Ablage: ${data.path || 'Fallakte'}`, source === 'Nextcloud' ? 'Herkunft: direkt in Nextcloud abgelegt' : '', item.updatedBy || item.createdBy ? `Bearbeitet von: ${item.updatedBy || item.createdBy}` : '', immutable ? 'Finale Ausgabe – schreibgeschützt' : editable ? 'Arbeitsstand – in Nextcloud bearbeitbar' : ''].filter(Boolean).join(' · ')
	const iconButton = (svg, className, label, attributes = '') => `<button type="button" class="bp-icon-action ${className}" aria-label="${esc(label)}" title="${esc(label)}" ${attributes}>${svg}</button>`
	const placeholder = (label) => `<span class="bp-icon-action is-empty" aria-hidden="true" title="${esc(label)}"></span>`
	const menu = [
		item.status === 'SIGNATURE_REVIEW' && data.paperSignature && Number(item.id) > 0 ? `<button type="button" class="review-paper-contract" data-record-id="${Number(item.id)}">Unterschriften prüfen</button>` : '',
		group === 'received' && readableDocument(item) ? `<button type="button" class="read-document-data" data-record-id="${Number(item.id)}">Angaben aus Dokument lesen</button>` : '',
		editable && docxId ? `<button type="button" class="open-nextcloud-file" data-file-id="${docxId}">In Nextcloud bearbeiten</button>` : '',
		pdfId ? `<button type="button" class="open-nextcloud-file" data-file-id="${pdfId}">PDF öffnen</button>` : '',
		!pdfId && docxId && !editable ? `<button type="button" class="open-nextcloud-file" data-file-id="${docxId}">${data.readOnly ? 'Öffnen' : 'In Nextcloud öffnen'}</button>` : '',
		businessMail ? `<button type="button" class="business-mail-send" data-record-id="${Number(item.id)}">Mit Geschäfts-Postfach senden</button>` : '',
		businessMail && fileId ? `<button type="button" class="mail-nextcloud-file" ${actionData}>Mit Mailprogramm teilen</button>` : '',
	].filter(Boolean).join('')
	const actions = fileId ? [
		iconButton(eyeIcon, 'preview-nextcloud-file', `Vorschau: ${title}`, `data-file-id="${pdfId || docxId}"`),
		iconButton(downloadIcon, 'download-case-file', `Herunterladen: ${title}`, `data-download-url="${esc(contentUrl)}" data-file-name="${esc(fileName)}"`),
		businessMail ? iconButton(mailIcon, 'business-mail-send', 'Mit Geschäfts-Postfach senden', `data-record-id="${Number(item.id)}"`) : iconButton(mailIcon, 'mail-nextcloud-file', 'Mit Mailprogramm teilen', actionData),
		printableId ? iconButton(printIcon, 'print-nextcloud-pdf', 'Drucken', printData) : placeholder('Drucken nur für PDF'),
		menu ? `<details class="bp-doc-more"><summary class="bp-icon-action" aria-label="Weitere Aktionen" title="Weitere Aktionen">${dotsIcon}</summary><div class="bp-doc-menu" role="menu">${menu}</div></details>` : placeholder(''),
	].join('') : ''
	return `<article class="bp-doc-row" data-record-row="${Number(item.id)}" title="${esc(tooltip)}"><span class="bp-doc-row-icon">${icon}</span><span class="bp-doc-row-name"><b>${esc(title)}</b>${notes}</span>${chip}<span class="bp-doc-row-meta" data-source="${esc(source)}">${esc([source, when].filter(Boolean).join(' · '))}</span><span class="bp-doc-row-actions">${actions}</span></article>`
}

/** Lädt eine Datei der Fallakte herunter (mit Anmelde-Token, ohne neues Fenster). */
export async function downloadCaseFile(button, { fetchImpl = (...args) => globalThis.fetch(...args), requestToken = () => globalThis.OC?.requestToken || '', notifyWarning = () => {} } = {}) {
	try {
		const response = await fetchImpl(button.dataset.downloadUrl, { credentials: 'same-origin', headers: { requesttoken: String(requestToken()) } })
		if (!response.ok) throw new Error(`HTTP ${response.status}`)
		const url = URL.createObjectURL(await response.blob())
		const link = document.createElement('a')
		link.href = url
		link.download = button.dataset.fileName || 'Dokument'
		document.body.append(link)
		link.click()
		link.remove()
		globalThis.setTimeout(() => URL.revokeObjectURL(url), 30000)
	} catch (error) {
		notifyWarning(`Die Datei konnte nicht heruntergeladen werden (${error.message}).`)
	}
}
