/**
 * 0.92.19: Vorschau der Rechnung während der Eingabe im Dialog „Teilrechnung/Schlussrechnung vorbereiten“.
 *
 * Zwei Stufen:
 * - Zahlen (Positionen, Steuersätze, Summen, Hinweise) kurz nach jeder Änderung – der Server rechnet wie beim
 *   Anlegen, legt aber nichts an (POST …/invoices/preview).
 * - Das Blatt als PDF aus der Rechnungsvorlage des Betriebs (POST …/invoices/preview.pdf). Die Umwandlung DOCX→PDF
 *   dauert auf dem Office-Server einige Sekunden (Pilot 14.12.2026: 2,35 s, unabhängig von der Zahl der Positionen).
 *   Das erste Blatt sofort, danach erst 1 s nach der letzten Eingabe, immer nur ein Lauf gleichzeitig; was während eines Laufs geändert
 *   wurde, wird danach gesetzt. Dauert ein Lauf länger als 6 s, wird nur noch auf Knopfdruck aktualisiert.
 *   Das alte Blatt bleibt sichtbar, bis das neue geladen ist.
 *
 * Der Schalter „Vorschau anzeigen“ blendet den Bereich aus; dann fragt der Dialog den Server nicht mehr an.
 * Die Wahl merkt sich der Browser (nur Bequemlichkeit, wie „Navigation einklappen“).
 */

export const PREVIEW_STORAGE_KEY = 'bestatter:invoice-preview'
export const SUMMARY_DELAY_MS = 250
export const PDF_DELAY_MS = 1000
export const MANUAL_ABOVE_MS = 6000
const SHEET_CACHE_LIMIT = 8

export function previewEnabled(storage = globalThis.localStorage) {
	try { return storage?.getItem(PREVIEW_STORAGE_KEY) !== '0' } catch { return true }
}

export function rememberPreviewEnabled(enabled, storage = globalThis.localStorage) {
	try { storage?.setItem(PREVIEW_STORAGE_KEY, enabled ? '1' : '0') } catch { /* privater Modus: Wahl gilt bis zum Neuladen */ }
}

/** Nach einem Lauf: automatisch weiter oder nur noch auf Knopfdruck (langsamer Office-Server). */
export function sheetMode(lastMs) {
	return Number(lastMs) > MANUAL_ABOVE_MS ? 'button' : 'auto'
}

/** Merkt sich die zuletzt gesetzten Blätter je Eingabestand; gibt die verdrängten Adressen zurück. */
export function rememberSheet(cache, key, url, limit = SHEET_CACHE_LIMIT) {
	const evicted = []
	const previous = cache.get(key)
	if (previous && previous !== url) evicted.push(previous)
	cache.delete(key)
	cache.set(key, url)
	for (const [oldKey, oldUrl] of cache) {
		if (cache.size <= limit) break
		cache.delete(oldKey)
		evicted.push(oldUrl)
	}
	return evicted
}

/** Meldung des Servers aus einer Fehlerantwort (JSON mit message oder Text). */
export async function responseMessage(response) {
	const text = await response.text().catch(() => '')
	try { return JSON.parse(text)?.message || '' } catch { return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) }
}

export function previewMarkup() {
	return `<aside class="bp-invoice-preview" data-invoice-preview aria-label="Vorschau der Rechnung">
		<div class="bp-invoice-preview-head"><b>Vorschau</b><span class="bp-muted" data-preview-state aria-live="polite"></span><button type="button" class="bp-secondary" data-preview-refresh hidden>Aktualisieren</button></div>
		<div data-preview-notices></div>
		<div class="bp-invoice-preview-figures" data-preview-summary><p class="bp-muted">Zahlen werden berechnet …</p></div>
		<div class="bp-invoice-preview-sheet" data-preview-sheet aria-busy="true"><p class="bp-empty" data-preview-placeholder>Das Blatt wird gesetzt …</p></div>
	</aside>`
}

/**
 * @param {object} options
 * @param {HTMLElement} options.container  Element aus previewMarkup()
 * @param {string} options.url  …/cases/{id}/commercial/invoices/preview (ohne .pdf)
 * @param {() => {ok: boolean, data?: object, message?: string}} options.collect  aktueller Stand des Dialogs
 */
export function createInvoicePreview({ container, url, collect, esc, formatMoney, requestToken = () => globalThis.OC?.requestToken || '', fetchImpl = (...args) => globalThis.fetch(...args), now = () => globalThis.performance?.now?.() ?? Date.now(), setTimer = (...args) => globalThis.setTimeout(...args), clearTimer = (...args) => globalThis.clearTimeout(...args), createUrl = (blob) => URL.createObjectURL(blob), revokeUrl = (value) => URL.revokeObjectURL(value) }) {
	const stateEl = container.querySelector('[data-preview-state]')
	const refreshButton = container.querySelector('[data-preview-refresh]')
	const noticesEl = container.querySelector('[data-preview-notices]')
	const summaryEl = container.querySelector('[data-preview-summary]')
	const sheetEl = container.querySelector('[data-preview-sheet]')
	const cache = new Map()
	let destroyed = false
	let currentKey = ''
	let currentBody = ''
	let summaryTimer = 0
	let summarySeq = 0
	let summaryAbort = null
	let pdfTimer = 0
	let pdfRunning = false
	let shownKey = ''
	let shownUrl = ''
	let lastMs = 0
	let latestFrame = null
	let summaryShown = false
	const setState = (text) => { if (stateEl) stateEl.textContent = text }
	const headers = () => ({ requesttoken: requestToken(), 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' })

	function renderSummary(data) {
		const rows = (data.items || []).map((item) => `<tr><td>${esc(item.positionLabel || '')}</td><td>${esc(item.description || '')}${item.positionType === 'DP' ? ' <small>(durchlaufender Posten)</small>' : ''}</td><td class="number">${esc(String(item.quantity).replace('.', ','))} ${esc(item.unit || '')}</td><td class="number">${formatMoney(item.grossCents)}</td></tr>`).join('')
		const vat = (data.vat || []).map((entry) => `<div><span>Umsatzsteuer ${esc(String(entry.rate))} % auf ${formatMoney(entry.netCents)}</span><span>${formatMoney(entry.vatCents)}</span></div>`).join('')
		const prior = data.invoiceType === 'FINAL' && Number(data.priorGrossCents) > 0 ? `<div class="bp-muted"><span>Bereits berechnet (frühere Rechnungen, nur Information)</span><span>${formatMoney(data.priorGrossCents)}</span></div>` : ''
		const passThrough = Number(data.passThroughCents) > 0 ? `<div><span>Durchlaufende Posten</span><span>${formatMoney(data.passThroughCents)}</span></div>` : ''
		const period = data.servicePeriodFrom && data.servicePeriodTo ? ` · Leistungszeitraum ${esc(new Date(`${data.servicePeriodFrom}T00:00:00`).toLocaleDateString('de-DE'))}–${esc(new Date(`${data.servicePeriodTo}T00:00:00`).toLocaleDateString('de-DE'))}` : ''
		summaryEl.innerHTML = `<p class="bp-muted">${esc(data.invoiceTypeLabel || '')} · Nummer ${esc(data.invoiceNumber || '')}${period}</p>
			<div class="bp-invoice-preview-totals"><div><span>Netto (ohne durchlaufende Posten)</span><span>${formatMoney((data.vat || []).reduce((sum, entry) => sum + Number(entry.netCents || 0), 0))}</span></div>${vat}${passThrough}<div class="bp-invoice-preview-total"><span>Rechnungsbetrag</span><span>${formatMoney(data.totals?.grossCents)}</span></div>${prior}</div>
			<details><summary>${(data.items || []).length} Position(en)</summary><div class="bp-table-scroll"><table><thead><tr><th>Pos.</th><th>Leistung</th><th>Menge</th><th>Brutto</th></tr></thead><tbody>${rows}</tbody></table></div></details>`
		noticesEl.innerHTML = (data.notices || []).length ? `<div class="bp-warning"><b>Vor dem Anlegen klären:</b><ul>${data.notices.map((notice) => `<li>${esc(notice)}</li>`).join('')}</ul></div>` : ''
	}

	async function loadSummary() {
		const seq = ++summarySeq
		summaryAbort?.abort()
		const abort = typeof AbortController === 'function' ? new AbortController() : null
		summaryAbort = abort
		try {
			const response = await fetchImpl(url, { method: 'POST', credentials: 'same-origin', headers: headers(), body: currentBody, signal: abort?.signal })
			if (destroyed || seq !== summarySeq) return
			if (!response.ok) throw new Error(await responseMessage(response) || `Vorschau fehlgeschlagen (HTTP ${response.status}).`)
			renderSummary(await response.json())
		} catch (error) {
			if (destroyed || seq !== summarySeq || error?.name === 'AbortError') return
			summaryEl.innerHTML = `<div class="bp-error">${esc(error.message || 'Die Zahlen konnten nicht berechnet werden.')}</div>`
			noticesEl.innerHTML = ''
		}
	}

	function showSheet(key, sheetUrl) {
		if (destroyed) return
		shownKey = key
		if (shownUrl === sheetUrl) return
		shownUrl = sheetUrl
		const frame = document.createElement('iframe')
		frame.title = 'Vorschau der Rechnung als PDF'
		frame.className = 'bp-invoice-preview-frame'
		frame.hidden = true
		latestFrame = frame
		const swap = () => {
			// Nur das jüngste Blatt ersetzt das angezeigte; ein älteres, das später fertig lädt, bleibt verborgen
			if (destroyed || frame !== latestFrame || frame.isConnected === false || !frame.hidden) return
			for (const old of sheetEl.querySelectorAll('iframe, [data-preview-placeholder], .bp-error')) if (old !== frame) old.remove()
			frame.hidden = false
			sheetEl.setAttribute('aria-busy', 'false')
		}
		frame.addEventListener('load', swap, { once: true })
		setTimer(swap, 1500) // Manche PDF-Anzeigen melden „load“ nicht zuverlässig
		frame.src = `${sheetUrl}#toolbar=0&navpanes=0&view=FitH`
		sheetEl.append(frame)
	}

	function sheetOutdated() {
		const outdated = shownKey !== '' && shownKey !== currentKey
		if (refreshButton) refreshButton.hidden = !(sheetMode(lastMs) === 'button' && shownKey !== currentKey)
		if (pdfRunning) setState('Blatt wird gesetzt …')
		else if (outdated) setState('Das Blatt zeigt noch den vorigen Stand.')
		else setState('')
	}

	async function runPdf() {
		if (destroyed) return
		if (container.isConnected === false) { destroy(); return }
		if (pdfRunning) return
		const key = currentKey
		const body = currentBody
		if (!key) return
		if (cache.has(key)) { showSheet(key, cache.get(key)); sheetOutdated(); return }
		pdfRunning = true
		sheetEl.setAttribute('aria-busy', 'true')
		sheetOutdated()
		const started = now()
		try {
			const response = await fetchImpl(`${url}.pdf`, { method: 'POST', credentials: 'same-origin', headers: headers(), body })
			if (!response.ok) throw new Error(await responseMessage(response) || `PDF-Vorschau fehlgeschlagen (HTTP ${response.status}).`)
			const blob = await response.blob()
			if (!String(blob.type || '').includes('pdf')) throw new Error('Der Server hat keine PDF-Vorschau geliefert.')
			lastMs = now() - started
			if (destroyed) return
			const sheetUrl = createUrl(blob)
			for (const evicted of rememberSheet(cache, key, sheetUrl)) if (evicted !== shownUrl) revokeUrl(evicted)
			if (key === currentKey || !shownKey) showSheet(key, sheetUrl)
		} catch (error) {
			lastMs = now() - started
			if (destroyed) return
			sheetEl.querySelector('[data-preview-placeholder]')?.remove()
			sheetEl.querySelector('.bp-error')?.remove()
			sheetEl.insertAdjacentHTML('afterbegin', `<div class="bp-error"><b>Das Blatt konnte nicht gesetzt werden.</b><br>${esc(error.message || '')}</div>`)
			sheetEl.setAttribute('aria-busy', 'false')
			shownKey = key
		} finally {
			pdfRunning = false
		}
		if (destroyed) return
		sheetOutdated()
		// Während des Laufs geändert: bei schnellen Läufen gleich weiter, bei langsamen nur auf Knopfdruck
		if (key !== currentKey && sheetMode(lastMs) === 'auto') schedulePdf()
	}

	function schedulePdf() {
		clearTimer(pdfTimer)
		if (cache.has(currentKey)) { showSheet(currentKey, cache.get(currentKey)); sheetOutdated(); return }
		if (sheetMode(lastMs) === 'button' && shownKey !== '') { sheetOutdated(); return }
		// Das erste Blatt sofort, danach erst nach einer Pause im Tippen
		pdfTimer = setTimer(() => { void runPdf() }, shownKey === '' ? 0 : PDF_DELAY_MS)
		sheetOutdated()
	}

	function update() {
		if (destroyed) return
		// Dialog auf anderem Weg geschlossen (z. B. Neuaufbau der Seite): aufräumen statt weiter anfragen
		if (container.isConnected === false) { destroy(); return }
		const input = collect()
		if (!input.ok) {
			currentKey = ''
			clearTimer(summaryTimer)
			clearTimer(pdfTimer)
			summarySeq++
			summaryEl.innerHTML = `<p class="bp-muted">${esc(input.message || 'Keine Vorschau möglich.')}</p>`
			noticesEl.innerHTML = ''
			setState('')
			return
		}
		const body = new URLSearchParams({ data: JSON.stringify(input.data) }).toString()
		if (body === currentBody && currentKey) return
		currentBody = body
		currentKey = body
		clearTimer(summaryTimer)
		summaryTimer = setTimer(() => { void loadSummary() }, summaryShown ? SUMMARY_DELAY_MS : 0)
		summaryShown = true
		schedulePdf()
	}

	refreshButton?.addEventListener('click', () => { clearTimer(pdfTimer); void runPdf() })

	function destroy() {
		destroyed = true
		clearTimer(summaryTimer)
		clearTimer(pdfTimer)
		summaryAbort?.abort()
		for (const cached of cache.values()) revokeUrl(cached)
		cache.clear()
	}

	return { update, refresh: () => runPdf(), destroy, state: () => ({ currentKey, shownKey, lastMs, pdfRunning, cached: cache.size }) }
}
