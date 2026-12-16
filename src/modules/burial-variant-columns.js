// 0.92.19: Pflege der Bestattungsvarianten als Spaltenansicht – so, wie Mitarbeitende im Fall wählen:
// „Bestattungsart“ › „Unterauswahl 1“ › „Unterauswahl 2“ … Darunter der Bereich für die gewählte Variante mit
// Bezeichnung, Zuordnung (nur bei der Bestattungsart; Untervarianten übernehmen sie), Verwendung, Verschieben und
// technischen Angaben. Datenmodell und API bleiben unverändert (Elternverweis, Metadaten, Schlüssel).

export const VARIANT_LIST = 'BURIAL_VARIANT'
export const SCOPE_LABELS = { CREMATION: 'Feuer-/Urnenbestattung', BURIAL: 'Erdbestattung', '': 'Fachlich offen' }
const SCOPE_CLASS = { CREMATION: 'is-fire', BURIAL: 'is-earth', '': 'is-open' }

const byOrder = (a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || Number(a.id) - Number(b.id)

/** Kinder einer Variante (parentId 0/null = Bestattungsarten) in gepflegter Reihenfolge. */
export function childrenOf(items = [], parentId = 0) {
	return items.filter((item) => Number(item.parentItemId || 0) === Number(parentId || 0)).sort(byOrder)
}

export function scopeOf(item = {}) {
	return String(item.metadata?.funeralScope || '')
}

/** Pfad von der Bestattungsart bis zur Variante (Liste der Einträge). */
export function pathTo(items = [], id = 0) {
	const byId = new Map(items.map((item) => [Number(item.id), item]))
	const path = []
	for (let current = byId.get(Number(id)); current && path.length < 20; current = byId.get(Number(current.parentItemId || 0))) path.unshift(current)
	return path
}

/** Eine Variante und alle Untervarianten (IDs). */
export function descendantIds(items = [], id = 0) {
	const result = new Set([Number(id)])
	let added = true
	while (added) {
		added = false
		for (const item of items) if (result.has(Number(item.parentItemId || 0)) && !result.has(Number(item.id))) { result.add(Number(item.id)); added = true }
	}
	return result
}

/**
 * Spalten für die gewählte Auswahl: erste Spalte die Bestattungsarten, danach je gewählter Ebene deren Unterauswahl.
 * Eine Variante ohne Untervarianten bekommt keine leere Spalte (neue Unterauswahl über „+ Unterauswahl“); nur beim
 * Anlegen (draftParentId) erscheint die Spalte, in die der neue Eintrag kommt.
 */
export function variantColumns(items = [], selectedId = 0, draftParentId = null) {
	const path = pathTo(items, selectedId)
	const columns = [{ level: 0, parentId: 0, parent: null, entries: childrenOf(items, 0), selectedId: Number(path[0]?.id || 0) }]
	path.forEach((item, index) => {
		const entries = childrenOf(items, item.id)
		if (entries.length || (draftParentId !== null && Number(draftParentId) === Number(item.id))) columns.push({ level: index + 1, parentId: Number(item.id), parent: item, entries, selectedId: Number(path[index + 1]?.id || 0) })
	})
	return columns
}

export function columnTitle(level) {
	return level === 0 ? 'Bestattungsart' : `Unterauswahl ${level}`
}

/** Technischer Schlüssel aus der Bezeichnung (wie die mitgelieferten: Großbuchstaben, Ziffern, Unterstrich), eindeutig. */
export function variantKeyFromLabel(label, existingValues = [], parentValue = '') {
	const slug = (text) => String(text || '').trim().toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
	const own = slug(label) || 'VARIANTE'
	const parent = slug(parentValue)
	const base = (parent && !own.startsWith(parent) ? `${parent}_${own}` : own).slice(0, 60).replace(/_+$/g, '')
	const taken = new Set(existingValues.map((value) => String(value).toUpperCase()))
	if (!taken.has(base)) return base
	for (let number = 2; number < 1000; number++) {
		const candidate = `${base.slice(0, 56)}_${number}`
		if (!taken.has(candidate)) return candidate
	}
	return `${base.slice(0, 50)}_${Date.now()}`
}

/** Vollständige Reihenfolge aller Einträge (Baum, Tiefe zuerst), wenn die Geschwister von parentId neu sortiert werden. */
export function orderWithSiblings(items = [], parentId = 0, siblingIds = []) {
	const result = []
	const visit = (parent) => {
		let entries = childrenOf(items, parent)
		if (Number(parent || 0) === Number(parentId || 0) && siblingIds.length) {
			const position = new Map(siblingIds.map((id, index) => [Number(id), index]))
			entries = [...entries].sort((a, b) => (position.get(Number(a.id)) ?? 1e9) - (position.get(Number(b.id)) ?? 1e9))
		}
		for (const entry of entries) { result.push(Number(entry.id)); visit(entry.id) }
	}
	visit(0)
	// Einträge mit unbekanntem Elternpunkt (sollte es nicht geben) gehen nicht verloren.
	for (const item of [...items].sort(byOrder)) if (!result.includes(Number(item.id))) result.push(Number(item.id))
	return result
}

/** Mögliche neue Elternpunkte beim Verschieben: alle außer der Variante selbst und ihren Untervarianten. */
export function moveTargets(items = [], id = 0) {
	const excluded = descendantIds(items, id)
	const result = []
	const visit = (parent, depth) => {
		for (const entry of childrenOf(items, parent)) {
			if (excluded.has(Number(entry.id))) continue
			result.push({ id: Number(entry.id), value: entry.value, label: entry.label, depth })
			visit(entry.id, depth + 1)
		}
	}
	visit(0, 0)
	return result
}

export function usageText(usage = {}) {
	const part = (count, one, many) => `${Number(count || 0)} ${Number(count || 0) === 1 ? one : many}`
	return [part(usage.cases, 'Fall', 'Fällen'), part(usage.rules, 'Variantenregel', 'Variantenregeln'), part(usage.templates, 'Anlagevorlage', 'Anlagevorlagen')].join(' · ')
}

/** Warum eine Variante nicht gelöscht werden kann (leer = löschbar). Anlagevorlagen verlieren die Variante nur. */
export function deleteBlocker(items = [], item = {}) {
	const children = childrenOf(items, item.id).length
	if (children) return `Löschen nicht möglich: ${children} Untervariante${children === 1 ? '' : 'n'} zuerst entfernen oder verschieben.`
	if (Number(item.usage?.rules || 0)) return 'Löschen nicht möglich: Die Variante wird in Variantenregeln verwendet (Customizing → Variantenregeln).'
	if (Number(item.usage?.cases || 0)) return `Löschen nicht möglich: Die Variante ist in ${item.usage.cases === 1 ? 'einem Fall' : `${item.usage.cases} Fällen`} gewählt.`
	return ''
}

export function createBurialVariantColumns(ctx) {
	const { root, urls, state } = ctx
	const esc = (...args) => ctx.esc(...args)
	const api = (...args) => ctx.api(...args)
	const render = (...args) => ctx.render(...args)
	const notifySuccess = (...args) => ctx.notifySuccess(...args)
	const notifyError = (...args) => ctx.notifyError(...args)
	const confirmAction = (...args) => ctx.confirmAction(...args)

	const list = () => state.customizing?.find((entry) => entry.key === VARIANT_LIST)
	const items = () => list()?.items || []
	const ui = () => { state.variantUi ||= { selectedId: 0, draftParentId: null }; return state.variantUi }

	// In der Spalte genügt ein Farbpunkt (Legende unter den Spalten); ausgeschrieben steht die Zuordnung im Bereich darunter.
	function dot(scope) {
		const cls = SCOPE_CLASS[scope] || SCOPE_CLASS['']
		const label = SCOPE_LABELS[scope] || SCOPE_LABELS['']
		return `<span class="bp-variant-dot ${cls}" title="${esc(label)}"><span class="bp-variant-sr">${esc(label)}</span></span>`
	}

	function entryHtml(entry, column, all) {
		const count = childrenOf(all, entry.id).length
		const selected = Number(column.selectedId) === Number(entry.id)
		return `<li class="bp-variant-entry ${selected ? 'is-selected' : ''}" data-variant-entry="${Number(entry.id)}" data-parent-id="${Number(column.parentId)}">`
			+ `<button type="button" class="bp-drag-handle bp-variant-handle" draggable="true" data-variant-drag="${Number(entry.id)}" aria-label="${esc(entry.label)} verschieben (Alt+Pfeiltaste)" title="Ziehen oder Alt+Pfeiltaste verwenden">⋮⋮</button>`
			+ `<button type="button" class="bp-variant-select" data-variant-select="${Number(entry.id)}" aria-current="${selected ? 'true' : 'false'}"><span class="bp-variant-label">${esc(entry.label)}</span>${column.level === 0 ? dot(scopeOf(entry)) : ''}${count ? `<span class="bp-variant-count" title="${count} Untervariante${count === 1 ? '' : 'n'}">${count}</span><span class="bp-variant-arrow" aria-hidden="true">›</span>` : ''}</button></li>`
	}

	function columnHtml(column, all) {
		const title = columnTitle(column.level)
		const draft = ui().draftParentId !== null && Number(ui().draftParentId) === Number(column.parentId)
		const empty = column.entries.length ? '' : `<li class="bp-variant-empty">${column.level === 0 ? 'Noch keine Bestattungsart.' : `„${esc(column.parent?.label || '')}“ hat keine Unterauswahl.`}</li>`
		return `<section class="bp-variant-column" data-variant-column="${column.level}" data-parent-id="${Number(column.parentId)}" aria-label="${esc(title)}"><h4>${esc(title)}</h4><ul class="bp-variant-entries" data-variant-entries="${Number(column.parentId)}">${column.entries.map((entry) => entryHtml(entry, column, all)).join('')}${empty}${draft ? '<li class="bp-variant-entry is-selected is-draft"><span class="bp-variant-select"><span class="bp-variant-label">Neue Variante …</span></span></li>' : ''}</ul><button type="button" class="bp-secondary bp-variant-add" data-variant-add="${Number(column.parentId)}">+ ${column.level === 0 ? 'Bestattungsart' : 'Hinzufügen'}</button></section>`
	}

	function detailHtml(all) {
		const draftParent = ui().draftParentId
		const isDraft = draftParent !== null
		const item = isDraft ? { id: 0, value: '', label: '', parentItemId: Number(draftParent) || null, metadata: {}, usage: {} } : all.find((entry) => Number(entry.id) === Number(ui().selectedId))
		if (!item) return '<section class="bp-variant-detail is-empty"><p class="bp-muted">Wählen Sie links eine Variante zum Bearbeiten oder legen Sie mit „+ Bestattungsart“ bzw. „+ Hinzufügen“ eine neue an.</p></section>'
		const parentPath = isDraft ? pathTo(all, draftParent) : pathTo(all, item.id).slice(0, -1)
		const top = parentPath[0] || null
		const isTop = !parentPath.length
		const scope = isTop ? scopeOf(item) : scopeOf(top)
		const scopeField = isTop
			? `<label><span>Zuordnung</span><select data-variant-scope>${Object.entries(SCOPE_LABELS).map(([key, label]) => `<option value="${esc(key)}" ${key === scope ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select><small class="bp-muted">Steuert, welche Leistungen der Katalog vorschlägt; die Untervarianten übernehmen sie.</small></label>`
			: `<div class="bp-variant-inherited"><span>Zuordnung</span><p>${dot(scope)} ${esc(SCOPE_LABELS[scope] || SCOPE_LABELS[''])} – von „${esc(top?.label || '')}“ übernommen</p></div>`
		const targets = isDraft ? [] : moveTargets(all, item.id)
		const currentParent = Number(item.parentItemId || 0)
		const moveField = isDraft ? '' : `<label><span>Verschieben nach …</span><select data-variant-parent><option value="" ${currentParent ? '' : 'selected'}>Oberste Ebene (eigene Bestattungsart)</option>${targets.map((target) => `<option value="${esc(target.value)}" ${Number(target.id) === currentParent ? 'selected' : ''}>${' '.repeat(target.depth)}${esc(target.label)}</option>`).join('')}</select><small class="bp-muted">Mit allen Untervarianten; unter einer anderen Bestattungsart gilt deren Zuordnung.</small></label>`
		const siblings = childrenOf(all, currentParent)
		const position = siblings.findIndex((entry) => Number(entry.id) === Number(item.id))
		const blocker = isDraft ? '' : deleteBlocker(all, item)
		const crumbs = parentPath.map((entry) => esc(entry.label)).join(' › ')
		const heading = isDraft ? (isTop ? 'Neue Bestattungsart' : `Neue Unterauswahl unter „${esc(parentPath[parentPath.length - 1]?.label || '')}“`) : esc(item.label)
		const keyField = isDraft
			? `<label><span>Technischer Schlüssel</span><input data-variant-key value="" placeholder="wird aus der Bezeichnung gebildet" maxlength="120" pattern="[A-Za-z0-9_\\-]+"><small class="bp-muted">Bleibt nach dem Anlegen fest; Fälle und Regeln verweisen darauf.</small></label>`
			: `<p><span class="bp-muted">Technischer Schlüssel:</span> <code>${esc(item.value)}</code> <small class="bp-muted">(fest, damit bestehende Fälle ihre Zuordnung behalten)</small></p>`
		return `<section class="bp-variant-detail" data-variant-detail="${Number(item.id)}" data-draft-parent="${isDraft ? Number(draftParent || 0) : ''}">`
			+ `<div class="bp-panel-head"><div>${crumbs ? `<p class="bp-variant-path bp-muted">${crumbs} ›</p>` : ''}<h4>${heading}</h4></div><span class="bp-row-save-state" aria-live="polite"></span></div>`
			+ `<div class="bp-form-grid"><label><span>Bezeichnung</span><input data-variant-label value="${esc(item.label)}" maxlength="180" required></label>${scopeField}${moveField}</div>`
			+ (isDraft ? '' : `<p class="bp-variant-usage"><span class="bp-muted">Verwendet in:</span> ${esc(usageText(item.usage))}${childrenOf(all, item.id).length ? ` · ${childrenOf(all, item.id).length} Untervariante(n)` : ''}</p>`)
			+ `<details class="bp-variant-technical"><summary>Technische Angaben</summary>${keyField}</details>`
			+ `<div class="bp-row-actions"><button type="button" class="bp-primary" data-variant-save>${isDraft ? 'Anlegen' : 'Speichern'}</button>${isDraft ? '<button type="button" class="bp-secondary" data-variant-cancel>Abbrechen</button>' : `<button type="button" class="bp-secondary" data-variant-child="${Number(item.id)}">+ Unterauswahl</button><button type="button" class="bp-secondary" data-variant-step="-1" ${position <= 0 ? 'aria-disabled="true"' : ''}>Nach oben</button><button type="button" class="bp-secondary" data-variant-step="1" ${position < 0 || position >= siblings.length - 1 ? 'aria-disabled="true"' : ''}>Nach unten</button>${blocker ? '' : '<button type="button" class="bp-danger" data-variant-delete>Löschen</button>'}`}</div>`
			+ (blocker ? `<p class="bp-muted bp-variant-blocker">${esc(blocker)}</p>` : '')
			+ '</section>'
	}

	function view() {
		const all = items()
		const selected = ui().draftParentId !== null ? Number(ui().draftParentId || 0) : Number(ui().selectedId || 0)
		if (selected && !all.some((entry) => Number(entry.id) === selected)) ui().selectedId = 0
		const columns = variantColumns(all, ui().draftParentId !== null ? selected : ui().selectedId, ui().draftParentId)
		return `<div class="bp-variant-editor" data-variant-editor><p class="bp-muted">Links die Bestattungsarten, rechts daneben ihre Unterauswahl – so, wie im Fall gewählt wird. Ein Klick öffnet die nächste Ebene und darunter die Angaben zur Variante. Sortieren: am Griff ⋮⋮ ziehen, Alt+Pfeiltaste oder „Nach oben“/„Nach unten“.</p><div class="bp-variant-columns" data-keep-scroll="variant-columns">${columns.map((column) => columnHtml(column, all)).join('')}</div><p class="bp-variant-legend bp-muted">Zuordnung der Bestattungsart: ${Object.keys(SCOPE_LABELS).map((key) => `${dot(key)} ${esc(SCOPE_LABELS[key])}`).join(' · ')}</p>${detailHtml(all)}</div>`
	}

	async function reload(selectedId = ui().selectedId) {
		state.customizing = (await api(urls.customizing)).lists
		ui().selectedId = Number(selectedId || 0)
		ui().draftParentId = null
		render()
	}

	async function saveOrder(parentId, siblingIds) {
		const ids = orderWithSiblings(items(), parentId, siblingIds)
		try {
			const saved = await api(`${urls.customizing}/${VARIANT_LIST}/reorder`, { method: 'PUT', feedback: false, body: new URLSearchParams({ itemIds: JSON.stringify(ids) }) })
			const current = list()
			if (current) { const usage = new Map(current.items.map((entry) => [Number(entry.id), entry.usage])); current.items = saved.map((entry) => ({ ...entry, usage: usage.get(Number(entry.id)) || entry.usage })) }
			notifySuccess('Die Reihenfolge wurde gespeichert.')
		} catch (error) { notifyError(error.message) }
		render()
	}

	async function step(direction) {
		const item = items().find((entry) => Number(entry.id) === Number(ui().selectedId))
		if (!item) return
		const siblings = childrenOf(items(), item.parentItemId).map((entry) => Number(entry.id))
		const index = siblings.indexOf(Number(item.id))
		const target = index + direction
		if (index < 0 || target < 0 || target >= siblings.length) return
		siblings.splice(index, 1)
		siblings.splice(target, 0, Number(item.id))
		await saveOrder(Number(item.parentItemId || 0), siblings)
		root.querySelector(`[data-variant-step="${direction}"]`)?.focus()
	}

	function dirty() {
		return root.querySelector('[data-variant-detail]')?.dataset.dirty === '1'
	}

	async function leaveAllowed() {
		if (!dirty()) return true
		return confirmAction('Die Änderungen an dieser Variante sind noch nicht gespeichert. Verwerfen?', { title: 'Änderungen verwerfen', confirmLabel: 'Verwerfen', danger: true })
	}

	async function save(detail) {
		const stateLabel = detail.querySelector('.bp-row-save-state')
		const all = items()
		const label = detail.querySelector('[data-variant-label]').value.trim()
		if (!label) { stateLabel.textContent = 'Bitte eine Bezeichnung eintragen.'; stateLabel.dataset.state = 'error'; detail.querySelector('[data-variant-label]').focus(); return }
		const isDraft = detail.dataset.draftParent !== ''
		const id = Number(detail.dataset.variantDetail || 0)
		const item = all.find((entry) => Number(entry.id) === id)
		const parentId = isDraft ? Number(detail.dataset.draftParent || 0) : Number(item?.parentItemId || 0)
		const parentValueSelect = detail.querySelector('[data-variant-parent]')
		const parentValue = parentValueSelect ? parentValueSelect.value : (all.find((entry) => Number(entry.id) === parentId)?.value || '')
		const newParent = all.find((entry) => entry.value === parentValue)
		const newTop = newParent ? pathTo(all, newParent.id)[0] : null
		const scope = newTop ? scopeOf(newTop) : (detail.querySelector('[data-variant-scope]')?.value ?? scopeOf(item))
		const value = isDraft ? (detail.querySelector('[data-variant-key]').value.trim() || variantKeyFromLabel(label, all.map((entry) => entry.value), newParent?.value || '')) : item.value
		const button = detail.querySelector('[data-variant-save]')
		button.disabled = true
		stateLabel.textContent = 'Speichert …'; stateLabel.dataset.state = 'saving'
		try {
			const params = new URLSearchParams({ value, label, parentValue, funeralScope: scope })
			const saved = await api(isDraft ? `${urls.customizing}/${VARIANT_LIST}` : `${urls.customizing}/item/${id}`, { method: isDraft ? 'POST' : 'PUT', feedback: false, body: params })
			notifySuccess(`„${saved.label}“ wurde gespeichert.`)
			await reload(saved.id)
		} catch (error) {
			stateLabel.textContent = error.message; stateLabel.dataset.state = 'error'; button.disabled = false
		}
	}

	async function remove(detail) {
		const id = Number(detail.dataset.variantDetail || 0)
		const item = items().find((entry) => Number(entry.id) === id)
		if (!item) return
		const templates = Number(item.usage?.templates || 0)
		const extra = templates ? ` ${templates === 1 ? 'Eine Anlagevorlage verliert' : `${templates} Anlagevorlagen verlieren`} damit ihre Bestattungsvariante.` : ''
		if (!await confirmAction(`„${item.label}“ wirklich löschen?${extra}`, { title: 'Bestattungsvariante löschen', confirmLabel: 'Löschen', danger: true })) return
		try {
			await api(`${urls.customizing}/item/${id}`, { method: 'DELETE', feedback: false })
			notifySuccess(`„${item.label}“ wurde gelöscht.`)
			await reload(Number(item.parentItemId || 0))
		} catch (error) { const stateLabel = detail.querySelector('.bp-row-save-state'); stateLabel.textContent = error.message; stateLabel.dataset.state = 'error' }
	}

	function bind() {
		const editor = root.querySelector('[data-variant-editor]')
		if (!editor) return
		editor.addEventListener('input', (event) => {
			const detail = event.target.closest('[data-variant-detail]')
			if (!detail) return
			detail.dataset.dirty = '1'
			const stateLabel = detail.querySelector('.bp-row-save-state')
			if (stateLabel) { stateLabel.textContent = 'Ungespeichert'; stateLabel.dataset.state = 'dirty' }
			const key = detail.querySelector('[data-variant-key]')
			if (event.target.matches('[data-variant-key]')) key.dataset.manualKey = key.value.trim() ? '1' : ''
			if (event.target.matches('[data-variant-label]') && key && key.dataset.manualKey !== '1') {
				const parent = items().find((entry) => Number(entry.id) === Number(detail.dataset.draftParent || 0))
				key.value = variantKeyFromLabel(event.target.value, items().map((entry) => entry.value), parent?.value || '')
			}
		})
		editor.addEventListener('change', (event) => {
			const detail = event.target.closest('[data-variant-detail]')
			if (detail) { detail.dataset.dirty = '1'; const stateLabel = detail.querySelector('.bp-row-save-state'); if (stateLabel) { stateLabel.textContent = 'Ungespeichert'; stateLabel.dataset.state = 'dirty' } }
		})
		editor.addEventListener('click', async (event) => {
			const target = event.target instanceof Element ? event.target : null
			if (!target) return
			const select = target.closest('[data-variant-select]')
			if (select) {
				if (!await leaveAllowed()) return
				ui().selectedId = Number(select.dataset.variantSelect); ui().draftParentId = null; render()
				root.querySelector(`[data-variant-select="${ui().selectedId}"]`)?.focus({ preventScroll: true })
				return
			}
			const add = target.closest('[data-variant-add], [data-variant-child]')
			if (add) {
				if (!await leaveAllowed()) return
				ui().draftParentId = Number(add.dataset.variantAdd ?? add.dataset.variantChild ?? 0); render()
				root.querySelector('[data-variant-label]')?.focus()
				return
			}
			if (target.closest('[data-variant-cancel]')) { ui().draftParentId = null; render(); return }
			const stepButton = target.closest('[data-variant-step]')
			if (stepButton) { if (stepButton.getAttribute('aria-disabled') === 'true') return; if (!await leaveAllowed()) return; await step(Number(stepButton.dataset.variantStep)); return }
			const detail = target.closest('[data-variant-detail]')
			if (target.closest('[data-variant-save]') && detail) { await save(detail); return }
			if (target.closest('[data-variant-delete]') && detail) await remove(detail)
		})
		editor.addEventListener('keydown', async (event) => {
			const handle = event.target instanceof Element ? event.target.closest('[data-variant-drag]') : null
			if (!handle || !event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
			event.preventDefault()
			ui().selectedId = Number(handle.dataset.variantDrag); ui().draftParentId = null
			await step(event.key === 'ArrowUp' ? -1 : 1)
			root.querySelector(`[data-variant-drag="${Number(handle.dataset.variantDrag)}"]`)?.focus()
		})
		let dragged = null
		editor.addEventListener('dragstart', (event) => {
			const handle = event.target instanceof Element ? event.target.closest('[data-variant-drag]') : null
			if (!handle) return
			dragged = handle.closest('[data-variant-entry]')
			dragged?.classList.add('is-dragging')
			event.dataTransfer.effectAllowed = 'move'
			event.dataTransfer.setData('text/plain', handle.dataset.variantDrag)
		})
		editor.addEventListener('dragend', () => { dragged?.classList.remove('is-dragging'); editor.querySelectorAll('.is-drag-target').forEach((entry) => entry.classList.remove('is-drag-target')); dragged = null })
		editor.addEventListener('dragover', (event) => {
			const target = event.target instanceof Element ? event.target.closest('[data-variant-entry]') : null
			if (!dragged || !target || target === dragged || target.dataset.parentId !== dragged.dataset.parentId) return
			event.preventDefault(); target.classList.add('is-drag-target'); event.dataTransfer.dropEffect = 'move'
		})
		editor.addEventListener('dragleave', (event) => { if (event.target instanceof Element) event.target.closest('[data-variant-entry]')?.classList.remove('is-drag-target') })
		editor.addEventListener('drop', async (event) => {
			const target = event.target instanceof Element ? event.target.closest('[data-variant-entry]') : null
			if (!dragged || !target || target === dragged || target.dataset.parentId !== dragged.dataset.parentId) return
			event.preventDefault()
			const box = target.getBoundingClientRect()
			target.parentElement.insertBefore(dragged, event.clientY > box.top + box.height / 2 ? target.nextSibling : target)
			const ids = [...target.parentElement.querySelectorAll('[data-variant-entry]')].map((entry) => Number(entry.dataset.variantEntry)).filter(Boolean)
			await saveOrder(Number(target.dataset.parentId || 0), ids)
		})
	}

	return { view, bind }
}
