// 0.92.24: Gespeicherten Wert einem Eintrag der Werteliste zuordnen – zuerst genau, dann ohne Rücksicht auf Groß-/Kleinschreibung
// (Wert oder Bezeichnung). „Verwitwet“ aus einem Erfassungsbogen zeigt so „verwitwet“ statt „(nicht mehr in der Werteliste)“;
// beim nächsten Speichern wird der Listenwert geschrieben (der Server gleicht ebenfalls an, siehe ValueListMatcher.php).

const normalize = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE').replace(/\.+$/, '')

/** Wert des passenden Listeneintrags oder '' ohne Treffer. items: [{ value, label }] oder [[value, label]]. */
export function matchListValue(items, value) {
	const raw = String(value ?? '')
	if (!raw.trim() || !Array.isArray(items) || !items.length) return ''
	const pairs = items.map((item) => (Array.isArray(item) ? [String(item[0]), String(item[1] ?? item[0])] : [String(item.value), String(item.label ?? item.value)]))
	const exact = pairs.find(([key]) => key === raw)
	if (exact) return exact[0]
	const needle = normalize(raw)
	const loose = pairs.find(([key, label]) => normalize(key) === needle || normalize(label) === needle)
	return loose ? loose[0] : ''
}
