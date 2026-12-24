/**
 * 0.93.5: Alle bekannten Vorgänge. Grundlage ist die vollständige Kurzliste (state.caseOptions, jede Vorgangsart);
 * geladene Fälle und der geöffnete Fall ergänzen sie um ihre Stammdaten.
 */
export function knownCases(state) {
	const merged = new Map()
	const add = (entry) => {
		const id = Number(entry?.id || 0)
		if (id) merged.set(id, { ...(merged.get(id) || {}), ...entry })
	}
	for (const entry of [...(state.caseOptions || []), ...(state.cases || []), state.currentCase]) add(entry)
	return [...merged.values()]
}
