/**
 * 0.92.18: Bildlaufpositionen beim Neuzeichnen halten.
 * Bereiche mit eigener Bildlaufleiste tragen data-keep-scroll="<schlüssel>" (z. B. die Liste der Wertelisten).
 * keepScroll(root) merkt sich ihre Positionen vor dem Neuzeichnen und liefert eine Funktion, die sie danach
 * wiederherstellt – auf Wunsch zusätzlich sofort die des Inhaltsbereichs (.bp-content), ohne kurzes Springen an den Anfang.
 */
export function keepScroll(root) {
	const kept = new Map()
	root.querySelectorAll('[data-keep-scroll]').forEach((element) => kept.set(element.dataset.keepScroll, { top: element.scrollTop, left: element.scrollLeft }))
	return (contentPosition = null) => {
		kept.forEach((position, key) => {
			const element = root.querySelector(`[data-keep-scroll="${globalThis.CSS?.escape ? CSS.escape(key) : key}"]`)
			if (element) { element.scrollTop = position.top; element.scrollLeft = position.left }
		})
		const content = contentPosition ? root.querySelector('.bp-content') : null
		if (content) { content.scrollTop = contentPosition.top; content.scrollLeft = contentPosition.left }
	}
}
