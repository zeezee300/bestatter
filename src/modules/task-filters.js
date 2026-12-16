import { recordDay } from './local-date.js'
// 0.92.20: Filter der Aufgabenliste nach Fälligkeit, Phase und Herkunft – reine Logik ohne DOM, damit sie
// direkt getestet werden kann. Gefiltert wird nur in der Anzeige; Abläufe, Server und Nextcloud-Abgleich bleiben unberührt.

export const DUE_FILTERS = [
	['OVERDUE', 'Überfällig'],
	['UNTIL_TODAY', 'Bis heute'],
	['WEEK', 'Diese Woche'],
	['LATER', 'Später'],
	['NONE', 'Ohne Datum'],
]

export const ORIGIN_FILTERS = [
	['PROCESS', 'Aus dem Ablauf'],
	['MANUAL', 'Frei angelegt'],
	['AUTOMATIC', 'Abmeldungen und Assistent'],
]

/** Phasennamen je Vorgangsart – gleiche Nummern, passende Namen (wie CaseKinds::phaseLabels auf dem Server). */
export const PHASE_LABELS = {
	STERBEFALL: { 1: 'Erstkontakt & Überführung', 2: 'Beratung & Beauftragung', 3: 'Behörden & Formalitäten', 4: 'Trauerfeier & Beisetzung', 5: 'Abmeldungen', 6: 'Abrechnung', 7: 'Nachsorge & Abschluss' },
	AUFTRAG: { 1: 'Anfrage', 2: 'Beauftragung', 3: 'Formalitäten', 4: 'Durchführung', 5: 'Nacharbeiten', 6: 'Abrechnung', 7: 'Abschluss' },
	VORSORGE: { 1: 'Erstgespräch', 2: 'Angebot & Vertrag', 3: 'Finanzierung', 4: 'Betreuung & Wiedervorlage', 5: 'Änderungen', 6: 'Abrechnung', 7: 'Abschluss' },
}
export const KIND_GROUP_LABELS = { STERBEFALL: 'Sterbefälle', AUFTRAG: 'Aufträge', VORSORGE: 'Vorsorgen' }
const KIND_SHORT = { STERBEFALL: 'Sterbefall', AUFTRAG: 'Auftrag', VORSORGE: 'Vorsorge' }

export const DEFAULT_TASK_FILTERS = { caseId: 'ALL', branch: 'ALL', assignee: 'ALL', status: 'ALL', role: 'ALL', due: 'ALL', phase: 'ALL', origin: 'ALL' }
export const STORAGE_KEY = 'bestatter:task-filters'

const pad = (value) => String(value).padStart(2, '0')
export const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** Letzter Tag (Sonntag) der laufenden Woche, Woche Montag bis Sonntag. */
export function weekEnd(now = new Date()) {
	const end = new Date(now.getFullYear(), now.getMonth(), now.getDate())
	end.setDate(end.getDate() + ((7 - end.getDay()) % 7))
	return localDay(end)
}

const dueDay = (item) => recordDay(item?.date) // 0.92.21: Ortstag, auch für Angaben mit Zeitzone
const isDone = (item) => String(item?.status || '') === 'ERLEDIGT'

/** Gehört eine Aufgabe zum gewählten Fälligkeitsfilter? Erledigte Aufgaben sind nie überfällig. */
export function matchesDue(item, due = 'ALL', now = new Date()) {
	if (!due || due === 'ALL') return true
	const day = dueDay(item)
	if (due === 'NONE') return day === ''
	if (day === '') return false
	const today = localDay(now)
	if (due === 'OVERDUE') return !isDone(item) && day < today
	if (due === 'UNTIL_TODAY') return day === today || (!isDone(item) && day < today)
	if (due === 'WEEK') return (day >= today && day <= weekEnd(now)) || (!isDone(item) && day < today)
	if (due === 'LATER') return day > weekEnd(now)
	return true
}

/** Herkunft: Ablauf (Schritt oder Knopf im Ablauf), weitere Automatik (Abmeldung, Assistent) oder frei angelegt. */
export function taskOrigin(item) {
	const data = item?.data || {}
	if (data.processStepKey || ['PROCESS', 'PROCESS_ACTION'].includes(String(data.link?.source || ''))) return 'PROCESS'
	if (data.deregistrationId || data.assistant) return 'AUTOMATIC'
	return 'MANUAL'
}

/** Kurzes Kennzeichen in der Zeile; frei angelegte Aufgaben bleiben ohne. */
export function originTag(item) {
	const data = item?.data || {}
	if (taskOrigin(item) === 'PROCESS') return 'Ablauf'
	if (data.deregistrationId) return 'Abmeldung'
	if (data.assistant) return 'Assistent'
	return ''
}

const normalizeKind = (kind) => (PHASE_LABELS[String(kind || '').toUpperCase()] ? String(kind).toUpperCase() : 'STERBEFALL')

/** Phasenschlüssel einer Aufgabe, z. B. „STERBEFALL:4“; „NONE“ ohne Phase (freie Aufgaben). */
export function taskPhaseKey(item, kind) {
	const phase = Number(item?.data?.processPhase || 0)
	return phase >= 1 && phase <= 7 ? `${normalizeKind(kind)}:${phase}` : 'NONE'
}

export function phaseName(kind, phase) {
	return PHASE_LABELS[normalizeKind(kind)][Number(phase)] || ''
}

/** Auswahl „Phase“: Gruppen je Vorgangsart, nur Phasen mit Aufgaben; im Fall nur dessen Vorgangsart. */
export function phaseOptionGroups(records = [], kindOf = () => 'STERBEFALL', onlyKind = '') {
	const present = new Set(records.map((item) => taskPhaseKey(item, kindOf(item))))
	const kinds = onlyKind ? [normalizeKind(onlyKind)] : Object.keys(PHASE_LABELS)
	const groups = kinds.map((kind) => ({
		kind,
		label: KIND_GROUP_LABELS[kind],
		options: Object.entries(PHASE_LABELS[kind]).filter(([phase]) => present.has(`${kind}:${phase}`)).map(([phase, name]) => [`${kind}:${phase}`, `${phase} ${name}`, `${KIND_SHORT[kind]} › ${phase} ${name}`]),
	})).filter((group) => group.options.length)
	return { groups, hasNone: present.has('NONE') }
}

/** Anzahl gesetzter Filter (Sortierung zählt nicht); im Fall zählen Fall und Niederlassung nicht. */
export function activeFilterCount(filters = {}, inCase = false) {
	return Object.keys(DEFAULT_TASK_FILTERS).filter((key) => !(inCase && ['caseId', 'branch'].includes(key)) && String(filters[key] ?? 'ALL') !== 'ALL').length
}

/** Gemerkte Auswahl laden; unbekannte Schlüssel und Werte fallen weg. Ohne Browser-Speicher gilt die Grundeinstellung. */
export function loadTaskFilters(storage = globalThis.localStorage) {
	try {
		const raw = JSON.parse(storage?.getItem(STORAGE_KEY) || '{}')
		const filters = { ...DEFAULT_TASK_FILTERS }
		for (const key of Object.keys(DEFAULT_TASK_FILTERS)) if (typeof raw.filters?.[key] === 'string' && raw.filters[key] !== '') filters[key] = raw.filters[key]
		return { filters, sort: typeof raw.sort === 'string' ? raw.sort : '' }
	} catch {
		return { filters: { ...DEFAULT_TASK_FILTERS }, sort: '' }
	}
}

export function saveTaskFilters(filters, sort, storage = globalThis.localStorage) {
	try {
		storage?.setItem(STORAGE_KEY, JSON.stringify({ filters: Object.fromEntries(Object.keys(DEFAULT_TASK_FILTERS).map((key) => [key, String(filters?.[key] ?? 'ALL')])), sort: String(sort || '') }))
	} catch {
		// Privater Modus oder voller Speicher: Die Auswahl gilt dann nur bis zum Neuladen.
	}
}
