// 0.92.10: Preisfelder im deutschen Format („12,50“ statt „12.50“).
//
// Zahlenfelder (type="number") zeigen das Dezimaltrennzeichen je nach Browser und Spracheinstellung als Punkt.
// Preisfelder sind deshalb Textfelder mit Ziffernblock auf Tablets (inputmode="decimal"); gelesen werden „12,50“,
// „1.234,56“, „12.50“ und „12“ – dieselben Regeln wie serverseitig CsvTools::cents().

/** Attribute eines Preisfelds (statt type="number" min="0" step="0.01"). */
export const PRICE_INPUT_ATTRS = 'type="text" inputmode="decimal" autocomplete="off"'

/** Cent-Betrag als Eingabewert „1234,50“ (ohne Tausenderpunkt, damit er sich leicht ändern lässt). */
export function formatPriceInput(cents) {
	const value = Number(cents)
	return Number.isFinite(value) ? (value / 100).toFixed(2).replace('.', ',') : ''
}

/** Eingabe in Cent; leer → 0, unlesbar → NaN. */
export function parsePriceToCents(input) {
	let raw = String(input ?? '').replace(/[€\s ]/g, '')
	if (raw === '') return 0
	if (raw.includes(',')) raw = raw.replace(/\./g, '').replace(',', '.')
	else if ((raw.match(/\./g) || []).length > 1) raw = raw.replace(/\./g, '')
	if (!/^-?\d*(\.\d*)?$/.test(raw) || raw === '.' || raw === '-') return Number.NaN
	return Math.round(Number(raw) * 100)
}

/** Nicht negativer Cent-Betrag; Unlesbares zählt als 0. */
export const priceCents = (input) => { const cents = parsePriceToCents(input); return Number.isFinite(cents) ? Math.max(0, cents) : 0 }
