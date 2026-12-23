/**
 * 0.92.18: Feldlogik der Fall-Stammdaten ohne DOM – Nachweis der Geburt, Anzeigender, Beschriftung je Familienstand.
 * Reine Funktionen, damit Maske, Übersicht und Tests dieselben Regeln verwenden.
 */

export const BIRTH_REGISTRATION_OPTIONS = [
	['INLAND', 'Standesamt in Deutschland'],
	['AUSLAND', 'Standesamt / Behörde im Ausland'],
	['NICHT_NACHWEISBAR', 'Beurkundung nicht nachweisbar'],
	['EIDESSTATTLICH', 'Eidesstattliche Versicherung liegt vor'],
]

const BIRTH_FIELDS = {
	INLAND: ['birth_registry_office', 'birth_register_number', 'birth_register_year'],
	AUSLAND: ['birth_registry_foreign', 'birth_register_number', 'birth_register_year'],
	NICHT_NACHWEISBAR: ['birth_registration_note'],
	EIDESSTATTLICH: ['birth_affidavit_date', 'birth_affidavit_by', 'birth_registration_note'],
}
const BIRTH_OPTIONAL = ['birth_registry_office', 'birth_register_number', 'birth_register_year', 'birth_registry_foreign', 'birth_affidavit_date', 'birth_affidavit_by', 'birth_registration_note']

/** Wahl „Nachweis der Geburt“; ohne Angabe „Standesamt in Deutschland“. */
export function birthRegistration(data = {}) {
	const mode = String(data.birth_registration || '').toUpperCase()
	return BIRTH_FIELDS[mode] ? mode : 'INLAND'
}

/** Sichtbare Felder der Gruppe „Geburt“: passend zur Wahl; gefüllte Felder bleiben immer sichtbar. */
export function birthFieldVisible(key, data = {}) {
	if (!BIRTH_OPTIONAL.includes(key)) return true
	if (BIRTH_FIELDS[birthRegistration(data)].includes(key)) return true
	return String(data[key] ?? '').trim() !== ''
}

/**
 * Eingabehilfe Geburtsregisternummer: „G 1234/1958“, „Nr. 1234/1958“, „1234/1958“ oder „1234“.
 * Liefert { number, year } oder null, wenn die Eingabe nicht passt.
 */
export function parseRegisterNumber(text = '') {
	const match = /^\s*(?:G\s*)?(?:Nr\.?\s*)?(\d{1,6}[a-zA-Z]?)\s*(?:\/\s*(\d{4}))?\s*$/i.exec(String(text))
	return match ? { number: match[1], year: match[2] || '' } : null
}

/** Anzeige der Geburtsregisternummer, z. B. „G 1234/1958“ (leer ohne Nummer). */
export function registerNumberDisplay(data = {}) {
	const number = String(data.birth_register_number || '').trim()
	if (!number) return ''
	const year = String(data.birth_register_year || '').trim()
	return birthRegistration(data) === 'INLAND' ? `G ${number}${year ? `/${year}` : ''}` : `${number}${year ? `/${year}` : ''}`
}

/** Prüfhinweise zur Registernummer (keine Sperre). */
export function registerWarnings(data = {}) {
	const warnings = []
	const number = String(data.birth_register_number || '').trim()
	const year = String(data.birth_register_year || '').trim()
	const birthYear = String(data.date_of_birth || '').slice(0, 4)
	if (number && !/^\d{1,6}[a-zA-Z]?$/.test(number)) warnings.push('Die Registernummer besteht aus bis zu sechs Ziffern, gegebenenfalls mit einem Buchstaben.')
	if (year && !/^\d{4}$/.test(year)) warnings.push('Das Registerjahr bitte vierstellig angeben.')
	else if (year && /^\d{4}$/.test(birthYear) && Number(year) < Number(birthYear)) warnings.push('Das Registerjahr liegt vor dem Geburtsjahr.')
	return warnings
}

export const REPORTER_OPTIONS = [
	['BESTATTER', 'Bestattungsunternehmen'],
	['POLIZEI', 'Polizei'],
	['EINRICHTUNG', 'Einrichtung (Krankenhaus, Pflegeheim)'],
	['ANDERE', 'Andere Person / Stelle'],
]
/** 0.92.25: Alle Felder des gemeinsamen Abschnitts „Anzeigender“ – die Auswahl steht in der ersten Zeile. */
export const REPORTER_FIELDS = [
	'death_reporter_type', 'death_reporter_undertaker',
	'police_station', 'police_officer', 'police_badge_number', 'police_phone', 'police_email', 'police_reference', 'police_reported_at', 'prosecutor_reference',
	'death_reporter_contact', 'death_reporter_name', 'death_reporter_relation', 'death_reporter_street', 'death_reporter_postal_city', 'death_reporter_country', 'death_reporter_phone', 'death_reporter_email',
]
/** Gruppen der Sterbedaten, die nur zu einer Wahl „Anzeigender“ gehören. */
export const REPORTER_GROUPS = {
	'Anzeigender: Bestattungsunternehmen': ['BESTATTER'],
	'Anzeigender: Polizei': ['POLIZEI'],
	'Anzeigender: Kontaktdaten': ['EINRICHTUNG', 'ANDERE'],
}
/** 0.92.25: Sichtbarkeit je Feldschlüssel innerhalb des gemeinsamen Abschnitts. */
const REPORTER_FIELD_GROUPS = {
	death_reporter_undertaker: ['BESTATTER'],
	police_station: ['POLIZEI'], police_officer: ['POLIZEI'], police_badge_number: ['POLIZEI'], police_phone: ['POLIZEI'], police_email: ['POLIZEI'],
	police_reference: ['POLIZEI'], police_reported_at: ['POLIZEI'], prosecutor_reference: ['POLIZEI'],
	death_reporter_contact: ['EINRICHTUNG', 'ANDERE'], death_reporter_name: ['EINRICHTUNG', 'ANDERE'], death_reporter_relation: ['EINRICHTUNG', 'ANDERE'],
	death_reporter_street: ['EINRICHTUNG', 'ANDERE'], death_reporter_postal_city: ['EINRICHTUNG', 'ANDERE'], death_reporter_country: ['EINRICHTUNG', 'ANDERE'],
	death_reporter_phone: ['EINRICHTUNG', 'ANDERE'], death_reporter_email: ['EINRICHTUNG', 'ANDERE'],
}

/** Wahl „Anzeigender“; ohne Angabe „Bestattungsunternehmen“ (eigener Betrieb). */
export function reporterType(data = {}) {
	const type = String(data.death_reporter_type || '').toUpperCase()
	return REPORTER_OPTIONS.some(([key]) => key === type) ? type : 'BESTATTER'
}

export function reporterGroupVisible(title, data = {}) {
	const allowed = REPORTER_GROUPS[title] || REPORTER_FIELD_GROUPS[title]
	return !allowed || allowed.includes(reporterType(data))
}

/** Kontaktkategorie der Kontaktfelder für den Anzeigenden. */
export const REPORTER_CONTACT_CATEGORIES = { death_reporter_undertaker: 'Bestatter', police_station: 'Polizei', death_reporter_contact: '' }

const FAMILY = {
	verheiratet: { spouse: 'Ehepartner/in', union: 'Ehe', partner: 'Ehepartner/in', keys: ['marriage_date', 'marriage_place'] },
	verwitwet: { spouse: 'Verstorbene/r Ehepartner/in', union: 'Ehe', partner: 'Ehepartner/in', keys: ['marriage_date', 'marriage_place'], death: true },
	geschieden: { spouse: 'Frühere/r Ehepartner/in', union: 'Ehe und Scheidung', partner: 'früheren Ehepartner/in', keys: ['marriage_date', 'marriage_place', 'divorce_date'] },
	lebenspartnerschaft: { spouse: 'Lebenspartner/in', union: 'Lebenspartnerschaft', partner: 'Lebenspartner/in', keys: ['partnership_date', 'marriage_place', 'divorce_date'], partnership: true },
}
const UNION_KEYS = ['marriage_date', 'marriage_place', 'partnership_date', 'divorce_date']
const DEATH_KEYS = ['spouse_date_of_death', 'spouse_death_place']

/**
 * Überschriften, Feldbeschriftungen und sichtbare Felder der Blöcke zu Ehe bzw. eingetragener Lebenspartnerschaft.
 * Unbekannter Familienstand: neutrale Beschriftung, alle Felder.
 */
export function familyPresentation(data = {}) {
	const status = String(data.civil_status || '').trim().toLocaleLowerCase('de-DE')
	const entry = FAMILY[status]
	if (!entry) {
		return { spouseTitle: 'Ehepartner/in', unionTitle: 'Ehe / Lebenspartnerschaft', labels: {}, visible: () => true }
	}
	const p = entry.partner
	const labels = {
		spouse_first_name: `Vorname ${p}`, spouse_last_name: `Nachname ${p}`, spouse_date_of_birth: `Geburtsdatum ${p}`,
		spouse_birth_place: `Geburtsort ${p}`, spouse_residence: `Wohnort ${p}`,
		spouse_date_of_death: entry.death ? `Todesdatum ${p}` : `Todesdatum ${p} (falls verstorben)`, spouse_death_place: `Sterbeort ${p}`,
		marriage_date: 'Datum der Eheschließung', marriage_place: entry.partnership ? 'Ort der Begründung' : 'Ort der Eheschließung',
		partnership_date: 'Datum der Begründung der Lebenspartnerschaft',
		divorce_date: entry.partnership ? 'Datum der Aufhebung (falls aufgehoben)' : 'Datum der Scheidung',
	}
	const visible = (key) => {
		if (String(data[key] ?? '').trim() !== '') return true
		if (UNION_KEYS.includes(key)) return entry.keys.includes(key)
		if (DEATH_KEYS.includes(key)) return Boolean(entry.death || entry.partnership)
		return true
	}
	return { spouseTitle: entry.spouse, unionTitle: entry.union, labels, visible }
}

const normalizedChoice = (value) => String(value ?? '').trim().toLocaleLowerCase('de-DE')

/**
 * 0.92.25: Anrede und Geschlecht wechselseitig ergänzen. Nur die eindeutigen Werte der Wertelisten lösen etwas aus;
 * „divers“, „ohne Angabe“ und leere Angaben bleiben unverändert.
 */
export function salutationGenderCounterpart(field, value) {
	const choice = normalizedChoice(value)
	if (field === 'salutation') {
		if (choice === 'frau') return { field: 'gender', value: 'weiblich', message: 'Geschlecht aus der Anrede übernommen.' }
		if (choice === 'herr') return { field: 'gender', value: 'männlich', message: 'Geschlecht aus der Anrede übernommen.' }
	} else if (field === 'gender') {
		if (choice === 'weiblich') return { field: 'salutation', value: 'Frau', message: 'Anrede aus dem Geschlecht übernommen.' }
		if (choice === 'männlich') return { field: 'salutation', value: 'Herr', message: 'Anrede aus dem Geschlecht übernommen.' }
	}
	return null
}

function selectChoice(select, wanted) {
	const choice = normalizedChoice(wanted)
	const option = [...(select?.options || [])].find((item) => normalizedChoice(item.value) === choice || normalizedChoice(item.textContent) === choice)
	if (!option) return false
	select.value = option.value
	return true
}

/** Maske: eingefügtes „G 1234/1958“ beim Verlassen des Felds zerlegen; Anrede und Geschlecht nur in leere Gegenfelder nachtragen. */
export function bindCaseFieldHelpers(form, notify = null) {
	const salutation = form?.elements?.salutation
	const gender = form?.elements?.gender
	if (salutation && gender) {
		const mirror = (changed, target) => {
			if (String(target.value ?? '').trim() !== '') return
			const result = salutationGenderCounterpart(changed.name, changed.value)
			if (!result || result.field !== target.name || !selectChoice(target, result.value)) return
			const EventType = target.ownerDocument?.defaultView?.Event || globalThis.Event
			target.dispatchEvent(new EventType('change', { bubbles: true }))
			if (typeof notify === 'function') notify(result.message)
		}
		salutation.addEventListener('change', () => mirror(salutation, gender))
		gender.addEventListener('change', () => mirror(gender, salutation))
	}
	const number = form?.elements?.birth_register_number
	if (!number) return
	number.addEventListener('change', () => {
		const parsed = parseRegisterNumber(number.value)
		if (!parsed) return
		number.value = parsed.number
		const year = form.elements.birth_register_year
		if (year && parsed.year) year.value = parsed.year
		else if (year && !year.value && /^\d{4}/.test(String(form.elements.date_of_birth?.value || ''))) year.value = String(form.elements.date_of_birth.value).slice(0, 4)
		year?.dispatchEvent(new Event('input', { bubbles: true }))
	})
}
