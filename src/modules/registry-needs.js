/**
 * 0.92.26: Angaben, die die Sterbefallanzeige braucht – Kennzeichnung in den Stammdaten und
 * Dringlichkeit ab dem letzten Werktag vor der gesetzlichen Frist, dazu der Standesamt-Vorschlag.
 * Die Pflichtfelder kommen aus der Vorlagendefinition STERBEFALLANZEIGE_STANDESAMT.
 */

export const REGISTRY_TEMPLATE_KEY = 'STERBEFALLANZEIGE_STANDESAMT'
export const REGISTRY_NEEDED_TITLE = 'Wird für die Sterbefallanzeige gebraucht'

/**
 * Fügt eine Markierung direkt nach dem <span> eines Feldes ein – unabhängig davon, ob das Label schon
 * Zusatzattribute (z. B. data-needed) trägt. So können Sterbefall- und Unterlagen-Marke dasselbe Feld markieren.
 */
export function insertFieldMark(content, key, markHtml, attribute = '') {
	const safeKey = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
	const pattern = new RegExp(`(<label\\b[^>]*?\\bdata-field="${safeKey}")([^>]*>\\s*<span>)`)
	return String(content).replace(pattern, (match, head, tail) => {
		let opening = head + tail
		if (attribute) {
			const name = attribute.split('=')[0]
			if (!new RegExp(`\\b${name}(?==|\\s|>)`).test(opening)) {
				opening = `${head} ${attribute}${tail}`
			}
		}
		return opening + markHtml
	})
}

const FIELD_LABELS = {
	registry_office: 'Standesamt',
	gender: 'Geschlecht',
	place_of_death: 'Sterbeort / Einrichtung',
	date_of_death: 'Sterbedatum',
	death_time_from: 'Sterbedatum / -zeit von',
	death_time_to: 'Sterbedatum / -zeit bis',
	first_name: 'Vorname',
	last_name: 'Nachname',
}

/** Pflichtfelder der Sterbefallanzeige aus den geladenen Dokumentvorlagen. */
export function registryRequiredFields(templates = []) {
	const template = (templates || []).find((entry) => String(entry?.key || '').toUpperCase() === REGISTRY_TEMPLATE_KEY)
	return Array.isArray(template?.requiredFields) ? template.requiredFields.map((field) => String(field || '').trim()).filter(Boolean) : []
}

/**
 * Leere Pflichtfelder der Sterbefallanzeige in Feldschlüsseln der Stammdatenmaske.
 * Das Sammelfeld date_of_death_or_interval wird passend zu „Exakter Zeitpunkt“ bzw. „Zeitraum“ aufgelöst.
 */
export function registryMissingFields(data = {}, requiredFields = []) {
	const has = (key) => String(data[key] ?? '').trim() !== ''
	const missing = []
	const add = (key) => {
		if (!missing.includes(key)) missing.push(key)
	}
	for (const field of requiredFields || []) {
		if (field === 'date_of_death_or_interval') {
			if (has('date_of_death') || (has('death_time_from') && has('death_time_to'))) continue
			if (String(data.death_time_mode || 'EXAKT').toUpperCase() === 'ZEITRAUM') {
				if (!has('death_time_from')) add('death_time_from')
				if (!has('death_time_to')) add('death_time_to')
			} else add('date_of_death')
			continue
		}
		if (!has(field)) add(field)
	}
	return missing
}

function localDateKey(value) {
	if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10)
	const date = value instanceof Date ? value : new Date(value)
	if (Number.isNaN(date.getTime())) return ''
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Letzter Werktag (Mo–Fr) vor dem Fristtag; der Fristtag selbst ist ein Werktag. */
export function workingDayBefore(day) {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''))
	if (!match) return ''
	const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
	do {
		date.setUTCDate(date.getUTCDate() - 1)
	} while ([0, 6].includes(date.getUTCDay()))
	return date.toISOString().slice(0, 10)
}

function germanDate(day) {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''))
	return match ? `${match[3]}.${match[2]}.${match[1]}` : ''
}

/** „dringend – Frist 22.12.2026“ ab dem letzten Werktag vor der Frist und danach. */
export function registryUrgency(data = {}, requiredFields = [], today = new Date()) {
	if (registryMissingFields(data, requiredFields).length === 0) return ''
	if (['ANGEZEIGT', 'BEURKUNDET'].includes(String(data.registry_status || '').trim().toUpperCase())) return ''
	const due = localDateKey(data.registry_due_date)
	const threshold = workingDayBefore(due)
	const now = localDateKey(today)
	if (!due || !threshold || !now || now < threshold) return ''
	return `dringend – Frist ${germanDate(due)}`
}

function normalizePlace(value) {
	return String(value ?? '')
		.toLocaleLowerCase('de-DE')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/ß/g, 'ss')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
}

/**
 * Schlägt einen Kontakt der Kategorie „Standesämter“ vor, dessen Ort oder PLZ im Sterbeort vorkommt.
 * Die Übernahme bleibt immer ein ausdrücklicher Klick; hier wird nichts automatisch gesetzt.
 */
export function registryOfficeSuggestion(contacts = [], data = {}) {
	if (String(data.registry_office ?? '').trim() !== '') return null
	const place = normalizePlace([data.place_of_death, data.place_of_death_postal_code, data.place_of_death_city].filter(Boolean).join(' '))
	if (!place) return null
	for (const contact of contacts || []) {
		const city = normalizePlace(contact?.data?.city ?? contact?.data?.postalCity ?? '')
		const postalCode = normalizePlace(contact?.data?.postalCode ?? '')
		const cityMatch = city.length >= 3 && place.includes(city)
		const postalMatch = postalCode.length >= 4 && new RegExp(`(?:^| )${postalCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(place)
		if (cityMatch || postalMatch) return contact
	}
	return null
}

export function createRegistryNeeds(ctx, contactsByCategory = () => []) {
	const { state, esc } = ctx
	const isDeathCase = () => !state.currentCase?.caseKind || String(state.currentCase.caseKind).toUpperCase() === 'STERBEFALL'
	const fields = () => registryRequiredFields(state.documentTemplates || [])
	const missing = (data) => isDeathCase() ? registryMissingFields(data, fields()) : []
	const label = (key) => FIELD_LABELS[key] || ctx.labels?.[key] || key

	function markFields(content, data = {}) {
		for (const key of missing(data)) {
			content = insertFieldMark(content, key, `<abbr class="bp-needed-mark bp-registry-needed-mark" title="${REGISTRY_NEEDED_TITLE}">!</abbr> `, 'data-registry-needed="1"')
		}
		return content
	}

	function countIn(data = {}, keys = []) {
		return missing(data).filter((key) => keys.includes(key)).length
	}

	function hint(data = {}) {
		const open = missing(data)
		if (open.length === 0) return ''
		const urgent = registryUrgency(data, fields())
		return `<p class="bp-section-help bp-registry-needs" role="status">${urgent ? `<b class="bp-registry-urgent">${esc(urgent)}</b> · ` : ''}F&uuml;r die Sterbefallanzeige fehlen noch: ${open.map((key) => esc(label(key))).join(', ')} (mit „!“ markiert).</p>`
	}

	function urgentText(data = {}) {
		return registryUrgency(data, fields())
	}

	function officeHint(data = {}) {
		if (!isDeathCase() || String(data.registry_office ?? '').trim() !== '') return ''
		const suggestion = registryOfficeSuggestion(contactsByCategory('Standesämter'), data)
		if (suggestion) {
			return `<div class="bp-registry-office-suggestion"><small>Vorschlag: <b>${esc(suggestion.title)}</b> – <button type="button" class="bp-link-button" data-registry-office-suggest="${esc(suggestion.title)}">übernehmen</button></small></div>`
		}
		return '<div class="bp-registry-office-suggestion"><small class="bp-muted">Kein passender Kontakt gefunden.</small> <button type="button" class="bp-link-button" data-assistant-template="Recherchiere Standesamt in " title="Bestehende Internetrecherche öffnen – Ort ergänzen und prüfen">Standesamt recherchieren</button></div>'
	}

	ctx.root?.addEventListener('click', (event) => {
		const button = event.target?.closest?.('[data-registry-office-suggest]')
		if (!button) return
		const form = button.closest('form')
		const select = form?.elements?.registry_office
		const value = button.dataset.registryOfficeSuggest || ''
		if (!select || ![...select.options].some((option) => option.value === value)) return
		select.value = value
		const EventType = select.ownerDocument?.defaultView?.Event || globalThis.Event
		select.dispatchEvent(new EventType('change', { bubbles: true }))
		button.closest('.bp-registry-office-suggestion')?.remove()
	})

	return { missing, markFields, countIn, hint, urgentText, officeHint }
}
