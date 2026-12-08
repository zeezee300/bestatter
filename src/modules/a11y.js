// 0.92.10: Zugängliche Namen für Eingabefelder in Tabellen.
//
// Tabellen wie „Terminplanung“ und „Zuschlagsstaffeln“ im Customizing bestehen aus Eingabefeldern ohne eigene
// Beschriftung; ein Screenreader las nur „Eingabefeld“ (axe: 61 Eingabe- und 25 Auswahlfelder). Felder ohne
// Namen erhalten hier automatisch aria-label = „<Spaltenüberschrift> – <Zeile>“, z. B. „Dauer (Min.) – Trauerfeier“.
// Felder mit <label>, aria-label, aria-labelledby oder title bleiben unverändert.

const FIELD_SELECTOR = 'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]), select, textarea'

const clean = (text) => String(text || '').replace(/\s+/g, ' ').trim()

function hasAccessibleName(field) {
	if (clean(field.getAttribute('aria-label')) || field.getAttribute('aria-labelledby') || clean(field.getAttribute('title'))) return true
	return [...(field.labels || [])].some((label) => clean(label.textContent))
}

/** Text eines Feldes für die Zeilenbezeichnung (Wert, gewählte Option). */
function fieldText(field) {
	if (field.tagName === 'SELECT') return clean(field.selectedOptions?.[0]?.textContent)
	if (['checkbox', 'radio'].includes(field.type)) return ''
	return clean(field.value || field.placeholder)
}

/** Lesbarer Text einer Zelle ohne Inhalte von Knöpfen. */
function cellText(cell) {
	const copy = cell.cloneNode(true)
	copy.querySelectorAll('button, select, input, textarea, script, style').forEach((node) => node.remove())
	copy.querySelectorAll('*').forEach((node) => node.append(' ')) // 0.92.11: „Überführung“ + „11010“ nicht als „Überführung11010“
	return clean(copy.textContent)
}

/** Spaltenposition jeder Zelle unter Berücksichtigung von colspan. */
function columnIndex(cell) {
	let index = 0
	for (let sibling = cell.previousElementSibling; sibling; sibling = sibling.previousElementSibling) index += Number(sibling.colSpan) || 1
	return index
}

function headerTexts(table) {
	const row = table.tHead?.rows?.[table.tHead.rows.length - 1] || (table.rows?.[0]?.querySelector('th') ? table.rows[0] : null)
	if (!row) return []
	const texts = []
	for (const cell of row.cells) {
		const text = cellText(cell)
		for (let span = 0; span < (Number(cell.colSpan) || 1); span++) texts.push(text)
	}
	return texts
}

const NAME_COLUMN = /^(bezeichnung|name|titel|terminart|ressource|leistung|artikel|art)\b/i

function rowLabel(row, headers = []) {
	// Bevorzugt die Spalte „Bezeichnung“/„Name“ – die erste Spalte ist oft ein technischer Schlüssel.
	const named = [...row.cells].find((cell) => NAME_COLUMN.test(headers[columnIndex(cell)] || ''))
	for (const cell of named ? [named, ...row.cells] : row.cells) {
		const text = cellText(cell)
		if (text) return text
		const field = cell.querySelector(FIELD_SELECTOR)
		const value = field ? fieldText(field) : ''
		if (value) return value
	}
	return ''
}

/** Vergibt fehlende Feldnamen in allen Tabellen unterhalb von scope. Liefert die Zahl der ergänzten Felder. */
export function labelTableFields(scope) {
	let labelled = 0
	scope?.querySelectorAll?.('table').forEach((table) => {
		const headers = headerTexts(table)
		for (const row of table.querySelectorAll(':scope > tbody > tr, :scope > tr, :scope > tfoot > tr')) {
			const fields = [...row.querySelectorAll(FIELD_SELECTOR)].filter((field) => field.closest('tr') === row && !hasAccessibleName(field))
			if (!fields.length) continue
			const name = rowLabel(row, headers)
			for (const field of fields) {
				const cell = field.closest('td, th')
				const header = cell ? headers[columnIndex(cell)] || '' : ''
				const label = [header, name && name !== fieldText(field) ? name : ''].filter(Boolean).join(' – ') || name || 'Eingabe'
				field.setAttribute('aria-label', label)
				field.dataset.bpAutoLabel = '1'
				labelled++
			}
		}
	})
	return labelled
}

/** Beobachtet die App und beschriftet neu gerenderte Tabellen (auch in Dialogen). */
export function installTableFieldLabels(root) {
	if (!root || typeof MutationObserver === 'undefined') return null
	let queued = false
	const run = () => { queued = false; labelTableFields(root) }
	const observer = new MutationObserver((mutations) => {
		if (queued || !mutations.some((mutation) => mutation.addedNodes.length)) return
		queued = true
		queueMicrotask(run)
	})
	observer.observe(root, { childList: true, subtree: true })
	run()
	return observer
}
