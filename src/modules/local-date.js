/**
 * 0.92.21: Datum und Uhrzeit immer in der Ortszeit des Browsers.
 *
 * Der Server liefert Zeitstempel teils mit Zeitzone (z. B. Fall-Verlauf: „2026-12-15T08:39:33+00:00“),
 * teils als Ortszeit ohne Zone (Fälligkeiten und Termine: „2026-12-15T09:00“). Bisher wurde der Text nur
 * abgeschnitten – Angaben mit Zone erschienen deshalb in UTC (im Winter eine, im Sommer zwei Stunden zu früh).
 * Auch „heute“ wurde über toISOString() in UTC bestimmt und war zwischen Mitternacht und 1 bzw. 2 Uhr noch „gestern“.
 */
const ZONED = /(?:Z|[+-]\d{2}:?\d{2})$/i
const pad = (value) => String(value).padStart(2, '0')

/** Tag als JJJJ-MM-TT in Ortszeit. */
export function localDay(date = new Date()) {
	const value = date instanceof Date ? date : new Date(date)
	if (Number.isNaN(value.getTime())) return ''
	return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

/** true, wenn der Zeitstempel eine Zeitzone trägt (Z oder ±hh:mm). */
export function isZoned(value) {
	return ZONED.test(String(value || '').trim())
}

/** Ortstag eines Eintragsdatums: Angaben mit Zone werden umgerechnet, Angaben ohne Zone gelten als Ortszeit. */
export function recordDay(value) {
	const text = String(value || '').trim()
	if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return ''
	if (isZoned(text) && /[T ]\d{2}:\d{2}/.test(text)) return localDay(new Date(text.replace(' ', 'T'))) || text.slice(0, 10)
	return text.slice(0, 10)
}

/** „15.12.2026, 09:39 Uhr“ bzw. „15.12.2026“ – in Ortszeit; leere Angabe: „ohne Datum“. */
export function formatRecordDate(value) {
	const text = String(value || '').trim()
	if (!text) return 'ohne Datum'
	if (isZoned(text) && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text)) {
		const date = new Date(text.replace(' ', 'T'))
		if (!Number.isNaN(date.getTime())) return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())} Uhr`
	}
	const match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/)
	if (!match) return text.replace('T', ' ')
	const date = `${match[3]}.${match[2]}.${match[1]}`
	return match[4] ? `${date}, ${match[4]}:${match[5]} Uhr` : date
}
