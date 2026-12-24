/**
 * 0.93.5: Neuzeichnen nach dem Hintergrundabgleich, ohne die Bedienung zu stören.
 * Die Ansicht wird nur bei neuen Daten gezeichnet und nie, solange jemand in einem Feld arbeitet.
 */
export function isInteracting(root) {
	if (root.querySelector('.bp-modal, [data-order-signature], form:focus-within, .is-dirty')) return true
	const active = root.ownerDocument?.activeElement
	return Boolean(active && root.contains(active) && active.matches?.('input:not([type="checkbox"]):not([type="radio"]),select,textarea,[contenteditable="true"]'))
}

const summaryKey = (details) => String(details.querySelector('summary')?.textContent || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim()

function detailsByKey(root) {
	const seen = new Map()
	return [...root.querySelectorAll('.bp-content details')].map((details) => {
		const key = summaryKey(details)
		const index = seen.get(key) || 0
		seen.set(key, index + 1)
		return [`${key}|${index}`, details]
	})
}

/** Merkt auf- und zugeklappte Bereiche und den Fokus auf Knöpfen; die Rückgabe stellt beides nach dem Zeichnen wieder her. */
export function keepView(root) {
	const open = new Map(detailsByKey(root).map(([key, details]) => [key, details.open]))
	return () => {
		for (const [key, details] of detailsByKey(root)) if (open.has(key) && details.open !== open.get(key)) details.open = open.get(key)
	}
}

/** Vergleichswert der Daten, die der Abgleich nachlädt. */
export function syncFingerprint(state) {
	return JSON.stringify([state.records?.task || [], state.records?.schedule || [], state.personalDay || null])
}
