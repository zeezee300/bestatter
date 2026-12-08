// 0.92.10: Vorschlag für den Leistungszeitraum einer Rechnung.
//
// Bisher: „von“ = Auftragsdatum, „bis“ = heute (Tag der Rechnungsvorbereitung). Auf die Rechnung gehört aber der
// Zeitraum, in dem die Leistungen erbracht wurden (§ 14 Abs. 4 Nr. 6 UStG). Jetzt:
// - von: Auftragsdatum, oder ein früherer Termin des Falls ab dem Sterbetag (z. B. Überführung vor der
//        Auftragserteilung); ohne Auftragsdatum der erste solche Termin, dann der Sterbetag, dann der Tag der
//        ersten als erbracht erfassten Leistung.
// - bis: der letzte stattgefundene Termin des Falls (z. B. Beisetzung oder Trauerfeier); ohne Termin der Tag, an
//        dem zuletzt eine Leistung als erbracht erfasst wurde; sonst heute.
// Abgesagte Termine zählen nicht, Termine in der Zukunft nicht für „bis“. Der Vorschlag bleibt im Dialog änderbar.

const dateOnly = (value) => {
	const text = String(value || '').trim().slice(0, 10)
	return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''
}

const formatDate = (iso) => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : ''

/** Lokales Datum JJJJ-MM-TT (nicht UTC – sonst kurz nach Mitternacht der Vortag). */
export function localToday(now = new Date()) {
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/**
 * @param {object} input masterData (order_date, date_of_death), appointments (Termine des Falls: date, status, title),
 *                       services (abzurechnende Leistungen: performedAt), today (JJJJ-MM-TT)
 * @returns {{from: string, to: string, note: string}}
 */
export function suggestServicePeriod({ masterData = {}, appointments = [], services = [], today = localToday() } = {}) {
	const death = dateOnly(masterData.date_of_death)
	const order = dateOnly(masterData.order_date)
	const held = appointments
		.filter((item) => item && item.status !== 'ABGESAGT')
		.map((item) => ({ date: dateOnly(item.date), title: String(item.title || '').trim() }))
		.filter((item) => item.date && (!death || item.date >= death) && item.date <= today)
		.sort((a, b) => a.date.localeCompare(b.date))
	const performed = services.map((item) => dateOnly(item.performedAt)).filter((date) => date && date <= today).sort()

	let from = order; let fromNote = order ? 'Auftragsdatum' : ''
	if (held.length && (!from || held[0].date < from)) { from = held[0].date; fromNote = `erster Termin: ${held[0].title || 'Termin'}` }
	if (!from && death) { from = death; fromNote = 'Sterbetag' }
	if (!from && performed.length) { from = performed[0]; fromNote = 'erste erbrachte Leistung' }
	if (!from) { from = today; fromNote = 'heute' }

	let to = ''; let toNote = ''
	if (held.length) { const last = held[held.length - 1]; to = last.date; toNote = `letzter Termin: ${last.title || 'Termin'}` }
	else if (performed.length) { to = performed[performed.length - 1]; toNote = 'zuletzt als erbracht erfasste Leistung' }
	else { to = today; toNote = 'heute' }
	if (from > today) { from = today; fromNote = 'heute' }
	if (to < from) { to = from; toNote = fromNote }

	return { from, to, note: `Vorschlag: ${formatDate(from)} (${fromNote}) bis ${formatDate(to)} (${toNote}). Bitte prüfen – maßgeblich ist, wann die Leistungen tatsächlich erbracht wurden.` }
}
