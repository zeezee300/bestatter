/**
 * 0.92.27: Gemeinsamer Rahmen für alle Fenster der Bestatter-App.
 * Die vorhandenen Module bauen ihre Dialoge weiter selbst; der Rahmen ergänzt Titelleiste, ✕,
 * Escape/Abbrechen mit Änderungsrückfrage, Fokusführung, Fokusfalle und Verschieben.
 */

export const DIALOG_DISCARD_QUESTION = 'Änderungen verwerfen?'
export const DIALOG_DRAG_MIN_WIDTH = 900
/** 0.93.4: So viel vom Dialog (mindestens die Titelleiste) bleibt beim Verschieben nach unten im Fenster sichtbar. */
export const DIALOG_KEEP_VISIBLE = 48

const FOCUSABLE = [
	'button:not([disabled])',
	'a[href]',
	'input:not([type="hidden"]):not([disabled])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[tabindex]:not([tabindex="-1"])',
	'[contenteditable="true"]',
].join(',')

const FIELD_SELECTOR = [
	'input:not([type="hidden"])',
	'select',
	'textarea',
	'[contenteditable="true"]',
].join(',')

const CLOSE_SELECTOR = [
	'[data-dialog-cancel]',
	'#cancel-record',
	'#cancel-contact',
	'#cancel-incoming-invoice',
	'#cancel-credit-note',
	'#cancel-article',
	'#abort-article',
	'[data-close-modal]',
	'[data-close-dialog]',
	'[data-close-preview]',
	'[data-close-template-preview]',
	'[data-close-paperless]',
	'[data-close-workflow-result]',
	'[data-close-order-preview]',
	'[data-close-invoice-preview]',
].join(',')

function normalizedText(element) {
	return String(element?.textContent || '').replace(/\s+/g, ' ').trim()
}

function isCancelButton(button, overlay) {
	if (!(button instanceof Element) || button.matches('[data-dialog-close]')) return false
	if (overlay.classList.contains('bp-ui-dialog-overlay')) return button.matches('.bp-dialog-cancel,[data-dialog-cancel]')
	if (button.closest('.bp-dialog-titlebar')) return false
	if (button.matches(CLOSE_SELECTOR)) return true
	const text = normalizedText(button).toLocaleLowerCase('de-DE')
	return text === 'abbrechen' || text === 'schließen' || text === 'schliessen'
}

function isVisible(element) {
	if (element.hidden || element.closest('[hidden]')) return false
	const style = element.ownerDocument?.defaultView?.getComputedStyle?.(element)
	return style?.display !== 'none' && style?.visibility !== 'hidden'
}

function focusablesIn(overlay) {
	return [...overlay.querySelectorAll(FOCUSABLE)].filter(isVisible)
}

function fieldSnapshot(overlay) {
	return JSON.stringify([...overlay.querySelectorAll('input,select,textarea')]
		.filter((field) => field.type !== 'hidden')
		.map((field) => [field.type || '', field.name || '', field.checked ? 1 : 0, field.value]))
}

export function createDialogManager({ esc = (value) => String(value ?? ''), confirmDiscard = null, view = globalThis.window } = {}) {
	const tracked = new Map()
	let titleCounter = 0
	let lastTrigger = null
	const bypassClicks = new WeakSet()
	const Observer = view?.MutationObserver || globalThis.MutationObserver
	const requestFrame = typeof view?.requestAnimationFrame === 'function'
		? view.requestAnimationFrame.bind(view)
		: (typeof globalThis.requestAnimationFrame === 'function' ? globalThis.requestAnimationFrame : (callback) => setTimeout(() => callback(Date.now()), 0))

	const overlays = () => [...document.querySelectorAll('.bp-modal,.bp-ui-dialog-overlay')].filter((element) => element.isConnected)
	const top = () => overlays().at(-1) || null
	const openDatalists = new WeakSet()
	const datalistFor = (input) => {
		const id = input?.getAttribute?.('list')
		return id ? input.ownerDocument?.getElementById?.(id) : null
	}
	const hasDatalistOptions = (input) => Boolean(datalistFor(input)?.querySelector('option'))

	function hasOpenSuggestionList(overlay) {
		const active = document.activeElement
		const activeInside = active instanceof Element && overlay.contains(active) ? active : null
		for (const list of document.querySelectorAll('.bp-article-suggestions,.bp-note-suggestions,[role="listbox"]')) {
			if (!isVisible(list)) continue
			if (overlay.contains(list)) return true
			if (list._articleInput && overlay.contains(list._articleInput)) return true
			if (list._articleInput && list._articleInput === activeInside) return true
			if (activeInside) {
				if (activeInside._articleSuggestions === list) return true
				const controlled = `${activeInside.getAttribute('aria-controls') || ''} ${activeInside.getAttribute('aria-owns') || ''}`.split(/\s+/).filter(Boolean)
				if (list.id && controlled.includes(list.id)) return true
				const activeOption = activeInside.getAttribute('aria-activedescendant')
				const option = activeOption ? document.getElementById(activeOption) : null
				if (option && list.contains(option)) return true
				// Portierte Vorschlagslisten liegen außerhalb des Dialogs; der Verweis läuft dann über aria-expanded am Eingabefeld.
				if (activeInside.getAttribute('aria-expanded') === 'true' && activeInside.matches('input,textarea,[role="combobox"]') && list.matches('[role="listbox"],.bp-article-suggestions,.bp-note-suggestions')) return true
			}
		}
		for (const control of overlay.querySelectorAll('[aria-expanded="true"]')) {
			if (control.matches('button,a,summary,[role="button"],[role="tab"]')) continue
			for (const id of String(control.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean)) {
				const target = document.getElementById(id)
				if (target && isVisible(target)) return true
			}
		}
		if (activeInside && hasDatalistOptions(activeInside) && openDatalists.has(activeInside)) return true
		return false
	}

	async function askDiscard(overlay) {
		if (overlay.classList.contains('bp-ui-dialog-overlay')) {
			return typeof view?.confirm === 'function' ? Boolean(view.confirm(DIALOG_DISCARD_QUESTION)) : true
		}
		if (typeof confirmDiscard === 'function') return Boolean(await confirmDiscard(DIALOG_DISCARD_QUESTION))
		return typeof view?.confirm === 'function' ? Boolean(view.confirm(DIALOG_DISCARD_QUESTION)) : true
	}

	function isDirty(overlay) {
		const record = tracked.get(overlay)
		return Boolean(record) && (overlay.dataset.bpDialogDirty === '1' || fieldSnapshot(overlay) !== record.initialFields)
	}

	function isBusy(overlay) {
		if (overlay.dataset.bpDialogBusy === '1') return true
		if (overlay.querySelector('[aria-busy="true"],[data-state="saving"]')) return true
		return [...overlay.querySelectorAll('button')].some((button) => button.dataset.bpDialogInitiallyEnabled === '1' && button.disabled)
	}

	function findCancel(overlay) {
		if (overlay.classList.contains('bp-ui-dialog-overlay')) return overlay.querySelector('.bp-dialog-cancel')
		return [...overlay.querySelectorAll('button')].find((button) => isCancelButton(button, overlay)) || null
	}

	function closeThroughExistingControl(overlay) {
		const button = findCancel(overlay)
		if (button) {
			bypassClicks.add(button)
			button.click()
			if (!overlay.isConnected) return
		}
		overlay.remove()
	}

	async function requestClose(overlay) {
		const record = tracked.get(overlay)
		if (!record || record.closing) return false
		if (isBusy(overlay)) return false
		record.closing = true
		try {
			if (isDirty(overlay)) {
				const discard = await askDiscard(overlay)
				if (!discard) {
					restoreFieldFocus(overlay, record)
					return false
				}
			}
			closeThroughExistingControl(overlay)
			return true
		} finally {
			record.closing = false
		}
	}

	function restoreFieldFocus(overlay, record) {
		const field = record.lastField
		if (!(field instanceof Element) || !overlay.isConnected || !field.isConnected || !overlay.contains(field) || !isVisible(field)) return
		field.focus?.()
		if (document.activeElement !== field) requestFrame(() => {
			if (overlay.isConnected && field.isConnected && overlay.contains(field) && isVisible(field)) field.focus?.()
		})
	}

	function focusFirst(overlay) {
		const record = tracked.get(overlay)
		const card = record?.card
		if (!card) return
		const firstField = [...card.querySelectorAll('input:not([type="hidden"]),select,textarea')].find((field) => !field.disabled && isVisible(field))
		const target = firstField || focusablesIn(overlay).find((element) => !element.matches('[data-dialog-close]')) || overlay.querySelector('[data-dialog-close]') || card
		target.focus?.()
		if (target instanceof Element && target.matches(FIELD_SELECTOR)) record.lastField = target
	}

	// 0.93.4: Senkrecht begrenzt nur die Titelleiste. Hohe Dialoge (z. B. das Terminformular in fast voller Fensterhöhe)
	// ließen sich bisher kaum nach unten schieben, weil der ganze Dialog im Fenster bleiben musste. Jetzt darf der untere Teil
	// aus dem Fenster ragen; die Titelleiste bleibt immer sichtbar, damit man den Dialog zurückholen kann.
	function maxDialogTop(height, handle) {
		const barHeight = Math.max(Number(handle?.getBoundingClientRect?.().height || 0), Number(handle?.offsetHeight || 0), DIALOG_KEEP_VISIBLE)
		return Math.max(8, height - barHeight - 8)
	}

	function makeDraggable(overlay, record) {
		const handle = record.titlebar
		const card = record.card
		handle.addEventListener('pointerdown', (event) => {
			if (event.button !== undefined && event.button !== 0) return
			if (Number(view?.innerWidth || 0) < DIALOG_DRAG_MIN_WIDTH) return
			if (event.target?.closest?.('button,a,input,select,textarea')) return
			event.preventDefault()
			const rect = card.getBoundingClientRect()
			const start = { x: Number(event.clientX || 0), y: Number(event.clientY || 0), left: rect.left, top: rect.top }
			record.dragging = true
			overlay.classList.add('bp-dialog-dragging')
			const onMove = (moveEvent) => {
				if (!record.dragging) return
				const width = Math.max(Number(view?.innerWidth || 0), 1)
				const height = Math.max(Number(view?.innerHeight || 0), 1)
				const maxLeft = Math.max(8, width - rect.width - 8)
				const maxTop = maxDialogTop(height, handle)
				const left = Math.min(maxLeft, Math.max(8, start.left + Number(moveEvent.clientX || 0) - start.x))
				const top = Math.min(maxTop, Math.max(8, start.top + Number(moveEvent.clientY || 0) - start.y))
				card.style.position = 'fixed'
				card.style.left = `${Math.round(left)}px`
				card.style.top = `${Math.round(top)}px`
				card.style.margin = '0'
				card.style.transform = 'none'
				record.dragged = true
			}
			const onEnd = () => {
				record.dragging = false
				overlay.classList.remove('bp-dialog-dragging')
				document.removeEventListener('pointermove', onMove, true)
				document.removeEventListener('pointerup', onEnd, true)
				document.removeEventListener('pointercancel', onEnd, true)
			}
			document.addEventListener('pointermove', onMove, true)
			document.addEventListener('pointerup', onEnd, true)
			document.addEventListener('pointercancel', onEnd, true)
		})
	}

	function enhance(overlay) {
		if (!(overlay instanceof Element) || tracked.has(overlay) || !overlay.isConnected) return false
		const isUi = overlay.classList.contains('bp-ui-dialog-overlay')
		const card = isUi ? overlay.querySelector('.bp-ui-dialog') : [...overlay.children].find((child) => child.matches('form,section,.bp-note-dialog,div'))
		if (!card) return false
		const host = isUi ? card : overlay
		const padding = view?.getComputedStyle?.(card)?.paddingTop
		if (/^\d+(?:\.\d+)?px$/.test(String(padding || ''))) card.style.setProperty('--bp-dialog-pad', padding)
		const activeBefore = document.activeElement instanceof Element && document.activeElement !== document.body && !overlay.contains(document.activeElement) ? document.activeElement : null
		const triggerBefore = lastTrigger instanceof Element && lastTrigger.isConnected && !overlay.contains(lastTrigger) ? lastTrigger : null
		const record = {
			card,
			previousFocus: activeBefore || triggerBefore,
			initialFields: fieldSnapshot(overlay),
			closing: false,
			dragging: false,
			dragged: false,
			lastField: null,
		}
		tracked.set(overlay, record)
		overlay.dataset.bpDialogEnhanced = '1'
		overlay.addEventListener('focusin', (event) => {
			const target = event.target
			if (!(target instanceof Element) || !target.matches(FIELD_SELECTOR) || target.closest('.bp-dialog-titlebar')) return
			record.lastField = target
		})

		const titlebar = document.createElement('div')
		titlebar.className = 'bp-dialog-titlebar'
		titlebar.dataset.dialogTitlebar = '1'
		const heading = card.querySelector('h2,h3,[role="heading"]')
		let title
		if (heading) {
			title = heading
			if (!title.id) title.id = `bp-dialog-title-${++titleCounter}`
		} else {
			title = document.createElement('h2')
			title.id = `bp-dialog-title-${++titleCounter}`
			title.textContent = overlay.dataset.dialogTitle || host.getAttribute('aria-label') || 'Dialog'
		}
		if (title.parentElement !== titlebar) titlebar.append(title)
		const closeButton = document.createElement('button')
		closeButton.type = 'button'
		closeButton.className = 'bp-dialog-close'
		closeButton.dataset.dialogClose = '1'
		closeButton.setAttribute('aria-label', 'Schließen')
		closeButton.title = 'Schließen (Abbrechen)'
		closeButton.textContent = '✕'
		closeButton.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); void requestClose(overlay) })
		titlebar.append(closeButton)
		card.insertAdjacentElement('afterbegin', titlebar)
		record.titlebar = titlebar
		record.title = title
		host.setAttribute('role', 'dialog')
		host.setAttribute('aria-modal', 'true')
		host.setAttribute('aria-labelledby', title.id)
		if (esc && host === overlay) overlay.setAttribute('aria-label', normalizedText(title))
		for (const button of overlay.querySelectorAll('button')) {
			if (!button.disabled) button.dataset.bpDialogInitiallyEnabled = '1'
			if (isCancelButton(button, overlay) && !button.matches('[data-dialog-close]')) button.dataset.dialogCancel = '1'
		}
		overlay.addEventListener('input', (event) => {
			if (!event.target?.closest?.('.bp-dialog-titlebar') && event.target?.matches?.('input,select,textarea')) overlay.dataset.bpDialogDirty = '1'
		})
		overlay.addEventListener('change', (event) => {
			if (!event.target?.closest?.('.bp-dialog-titlebar') && event.target?.matches?.('input,select,textarea')) overlay.dataset.bpDialogDirty = '1'
		})
		for (const form of overlay.querySelectorAll('form')) {
			const original = form.onsubmit
			if (typeof original === 'function' && !form.dataset.bpDialogSubmitWrapped) {
				form.dataset.bpDialogSubmitWrapped = '1'
				form.onsubmit = function (event) {
					const result = original.call(this, event)
					if (result && typeof result.then === 'function') {
						overlay.dataset.bpDialogBusy = '1'
						Promise.resolve(result).finally(() => { if (overlay.isConnected) delete overlay.dataset.bpDialogBusy }).catch(() => {})
					}
					return result
				}
			}
		}
		makeDraggable(overlay, record)
		requestFrame(() => { if (overlay.isConnected) focusFirst(overlay) })
		return true
	}

	function enhanceAll(scope = document) {
		let count = 0
		for (const overlay of scope.querySelectorAll?.('.bp-modal,.bp-ui-dialog-overlay') || []) if (enhance(overlay)) count++
		return count
	}

	const observer = Observer ? new Observer((mutations) => {
		let removed = false
		for (const mutation of mutations) if (mutation.removedNodes.length) removed = true
		for (const overlay of overlays()) if (!tracked.has(overlay)) enhance(overlay)
		if (removed) {
			for (const [overlay, record] of [...tracked.entries()]) {
				if (overlay.isConnected) continue
				tracked.delete(overlay)
				const currentTop = top()
				const trigger = record.previousFocus
				if (trigger instanceof Element && trigger.isConnected && (!currentTop || currentTop.contains(trigger))) trigger.focus?.()
			}
		}
	}) : null
	observer?.observe(document.body, { childList: true, subtree: true })

	document.addEventListener('click', (event) => {
		const button = event.target?.closest?.('button,a[role="button"],[role="button"]')
		const current = top()
		if (button && (!current || !current.contains(button)) && !button.closest('.bp-modal,.bp-ui-dialog-overlay')) lastTrigger = button
		if (!current || !button || !current.contains(button) || button.matches('[data-dialog-close]')) return
		if (!isCancelButton(button, current)) return
		if (bypassClicks.has(button)) { bypassClicks.delete(button); return }
		if (isBusy(current)) { event.preventDefault(); event.stopImmediatePropagation(); return }
		if (isDirty(current)) { event.preventDefault(); event.stopImmediatePropagation(); void requestClose(current) }
	}, true)

	document.addEventListener('input', (event) => {
		const input = event.target
		if (!(input instanceof Element) || !input.matches?.('input[list]')) return
		if (hasDatalistOptions(input)) openDatalists.add(input)
		else openDatalists.delete(input)
	}, true)
	const forgetDatalist = (event) => {
		const input = event.target
		if (input instanceof Element && input.matches?.('input[list]')) openDatalists.delete(input)
	}
	document.addEventListener('focusout', forgetDatalist, true)
	document.addEventListener('change', forgetDatalist, true)

	document.addEventListener('keydown', (event) => {
		const current = top()
		if (!current) return
		if (event.key === 'Escape') {
			if (hasOpenSuggestionList(current)) {
				const target = event.target instanceof Element ? event.target : document.activeElement
				if (target && openDatalists.has(target)) openDatalists.delete(target)
				return
			}
			event.preventDefault()
			event.stopImmediatePropagation()
			event.stopPropagation()
			void requestClose(current)
			return
		}
		if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && event.target instanceof Element && event.target.matches?.('input[list]') && hasDatalistOptions(event.target)) openDatalists.add(event.target)
		if (event.key !== 'Tab') return
		const focusable = focusablesIn(current)
		if (!focusable.length) { event.preventDefault(); return }
		const first = focusable[0]
		const last = focusable.at(-1)
		const active = document.activeElement
		if (!current.contains(active)) { event.preventDefault(); first.focus(); return }
		if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); return }
		if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
	}, true)

	view?.addEventListener?.('resize', () => {
		for (const [overlay, record] of tracked) {
			if (!record.dragged || !record.card.isConnected) continue
			const card = record.card
			const rect = card.getBoundingClientRect()
			card.style.left = `${Math.round(Math.min(Math.max(8, view.innerWidth - rect.width - 8), Math.max(8, rect.left)))}px`
			card.style.top = `${Math.round(Math.min(maxDialogTop(view.innerHeight, record.titlebar), Math.max(8, rect.top)))}px`
		}
	})

	enhanceAll(document)
	return { enhanceAll, enhance, requestClose, isDirty, isBusy, topDialog: top, focusFirst }
}
