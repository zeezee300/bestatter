// 0.92.20: Stammdatenformular des Falls – automatisches Speichern, erster Speichervorgang eines neuen Falls, Formular beim Neuaufbau erhalten (aus main.js).
import { bindCaseFieldHelpers } from '../modules/case-fields.js'
import { caseKindOf, masterNameNotice, masterNamesMissing } from '../modules/case-kinds.js'
import { coalesce } from '../modules/save-lock.js'
import { caseDisplayName, caseEyebrow } from '../modules/case-kinds.js'

/** 0.93.5: Abgelehntes Geburts- oder Sterbedatum direkt am Feld kennzeichnen; ohne passende Meldung verschwindet die Kennzeichnung. */
export function markCoreDates(form, message = '') {
	const sentences = String(message).match(/Das (?:Geburts|Sterbe)datum liegt[^.]*\./g) || []
	for (const [name, word] of [['date_of_birth', 'Geburtsdatum'], ['date_of_death', 'Sterbedatum']]) {
		const field = form?.elements?.[name]
		if (!field?.insertAdjacentHTML) continue
		const text = sentences.filter((sentence) => sentence.includes(word)).join(' ')
		const id = `bp-date-error-${name}`
		form.querySelector(`#${id}`)?.remove()
		field.removeAttribute('aria-invalid')
		if (field.getAttribute('aria-describedby') === id) field.removeAttribute('aria-describedby')
		if (!text) continue
		field.setAttribute('aria-invalid', 'true')
		field.setAttribute('aria-describedby', id)
		field.insertAdjacentHTML('afterend', `<small class="bp-date-error" id="${id}"></small>`)
		form.querySelector(`#${id}`).textContent = text
	}
}

export function createCaseForm(context) {
	function bindMasterForm() {
		const { api, apiBase, caseGuidance, render, state, urls } = context
		const form = document.getElementById('case-form')
		if (!form) return
		const stateLabel = document.getElementById('case-save-state')
		let timer = null
		let renderTimer = null
		const boundCaseId = Number(state.currentCase?.id || 0)
		const namesMissing = (data) => masterNamesMissing(caseKindOf(state.currentCase), data)
		const nameNotice = (final) => {
			/* 0.89.7: Hinweis beim Tippen, Fehler erst beim Verlassen des Formulars */ const notice = masterNameNotice(
				caseKindOf(state.currentCase),
				state.newCase,
				final,
			)
			stateLabel.textContent = notice.text
			stateLabel.dataset.state = notice.state
		}
		const save = coalesce(async (final = false) => {
			// 0.92.8: Speichervorgänge nacheinander, nie zwei gleichzeitig (save-lock.js)
			clearTimeout(timer)
			caseGuidance.clearPendingSave('case')
			if (state.createInFlight || !state.currentCase || (boundCaseId && Number(state.currentCase.id) !== boundCaseId)) return // 0.89.7: nie gegen einen gelöschten oder anderen Fall
			const formData = Object.fromEntries(new FormData(form))
			const data = { ...(state.currentCase.masterData || {}), ...formData }
			if (namesMissing(data)) {
				nameNotice(final === true)
				return
			}
			stateLabel.textContent = 'Speichert …'
			stateLabel.dataset.state = 'saving'
			state.createInFlight = state.newCase
			try {
				const result = await caseGuidance.trackSave(
					api(state.newCase ? urls.cases : `${urls.cases}/${state.currentCase.id}/master-data`, {
						method: state.newCase ? 'POST' : 'PUT',
						feedback: false,
						body: new URLSearchParams({
							masterData: JSON.stringify(data),
							firstName: data.first_name,
							lastName: data.last_name,
							creationToken: state.caseCreationToken || '',
							...(state.newCase
								? {
										labels: JSON.stringify(
											(state.currentCase.labels || []).map((label) => ({
												key: label.key,
												value: label.value || '',
												...(label.note ? { note: label.note } : {}),
											})),
										),
									}
								: { expectedUpdatedAt: state.currentCase.updatedAt || '' }),
						}),
					}),
				)
				const created = state.newCase
				if (state.newCase) {
					state.newCase = false
					state.caseCreationToken = null
					state.currentCase = await api(`${urls.cases}/${result.id}`)
					state.cases = await api(urls.cases)
					unlockCaseTabs()
				} else {
					state.currentCase = result
					updateCaseHeading()
				}
				state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false })
				// 0.93.1: „!“, Hinweise und Zähler aus dem gespeicherten Stand; berechnete Frist/Merker im Formular nachziehen.
				context.refreshNeededMarks?.(state.currentCase?.masterData || null)
				context.syncRegistryDeadlineField?.()
				const warnings = Array.isArray(state.currentCase.validationWarnings) ? state.currentCase.validationWarnings : []
				stateLabel.textContent = warnings.length ? `Gespeichert – Hinweis: ${warnings.join(' ')}` : 'Gespeichert'
				stateLabel.dataset.state = warnings.length ? 'warning' : 'saved'
				markCoreDates(form, warnings.join(' '))
				// 0.92.21: Hinweise im Formular (z. B. „verwitwet – kein Todesdatum“) nach dem Speichern nachziehen
				const familyBox = context.root.querySelector('.bp-family-guidance')
				if (familyBox) {
					if (!warnings.length) familyBox.remove()
					else familyBox.innerHTML = warnings.map((message) => `<p>${context.esc(message)}</p>`).join('')
				}
				// 0.82.1: Nach dem ersten Speichern eines neuen Falls den Kopf (Name, „Falldaten exportieren“, „Legal Hold setzen“, „Fall löschen“) vollständig
				// zeigen – ohne Eingaben, Fokus oder Cursorposition im Formular zu verlieren.
				if (created) {
					await caseGuidance.afterCaseCreated()
					/* 0.88.1: Hinweis auf die entstandenen Aufgaben */ rerenderKeepingCaseForm(stateLabel.textContent, stateLabel.dataset.state)
				}
			} catch (error) {
				stateLabel.textContent = error.message
				stateLabel.dataset.state = 'error'
				markCoreDates(form, error.message)
			} finally {
				state.createInFlight = false
			}
		})
		const refreshNeedsNow = () => {
			if (typeof context.refreshMasterNeeds === 'function') context.refreshMasterNeeds()
			else context.refreshNeededMarks?.()
		}
		form.querySelectorAll('input,select,textarea').forEach((input) =>
			['input', 'change', 'blur'].forEach((name) =>
				input.addEventListener(name, () => {
					refreshNeedsNow() // 0.93.1: unmittelbar, noch vor Autosave und Neuzeichnen
					clearTimeout(timer)
					timer = setTimeout(save, name === 'blur' ? 150 : 550)
					caseGuidance.registerPendingSave('case', () => save(true))
				}),
			),
		)
		// 0.93.1: Manuelle Fristeintragung nimmt den Automatik-Merker zurück; „automatisch berechnen“ setzt ihn und speichert.
		if (form.elements.registry_due_date) {
			;['input', 'change'].forEach((name) =>
				form.elements.registry_due_date.addEventListener(name, () => {
					if (form.elements.registry_due_date_auto) form.elements.registry_due_date_auto.value = '0'
				}),
			)
		}
		form.querySelectorAll('[data-registry-due-auto]').forEach((button) =>
			button.addEventListener('click', () => {
				if (form.elements.registry_due_date_auto) form.elements.registry_due_date_auto.value = '1'
				refreshNeedsNow()
				clearTimeout(timer)
				void save()
			}),
		)
		form.addEventListener('focusout', () =>
			setTimeout(() => {
				if (
					form.isConnected &&
					!form.contains(document.activeElement) &&
					namesMissing({ ...(state.currentCase?.masterData || {}), ...Object.fromEntries(new FormData(form)) })
				)
					nameNotice(true)
			}, 250),
		)
		form.querySelectorAll('[data-burial-level]').forEach((select) =>
			select.addEventListener('change', async () => {
				const depth = Number(select.dataset.burialLevel || 0)
				const parentCode = depth ? form.querySelector(`[data-burial-level="${depth - 1}"]`)?.value || '' : ''
				form.elements.burial_variant_code.value = select.value || parentCode
				clearTimeout(timer)
				await save()
				render()
			}),
		)
		bindCaseFieldHelpers(form, (message) => context.notifySuccess(message))
		;['guardianship_status', 'death_time_mode', 'civil_status', 'birth_registration', 'death_reporter_type'].forEach((name) =>
			form.elements[name]?.addEventListener('change', () => {
				state.currentCase.masterData = { ...(state.currentCase.masterData || {}), ...Object.fromEntries(new FormData(form)) }
				clearTimeout(timer)
				// 0.92.21: eigener Zeitgeber – ein sofort folgendes Verlassen des Feldes (blur) bricht den Neuaufbau nicht mehr ab
				clearTimeout(renderTimer)
				renderTimer = setTimeout(async () => {
					await save()
					render()
				}, 50)
			}),
		)
	}
	/** 0.79.3: Nach dem ersten Speichern eines neuen Falls die Reiter freigeben, ohne neu zu zeichnen (Eingabefokus bleibt). */
	function unlockCaseTabs() {
		const { root, state } = context
		root.querySelectorAll('.bp-case-tabs [data-case-tab].is-locked').forEach((button) => {
			button.disabled = false
			button.removeAttribute('aria-disabled')
			button.classList.remove('is-locked')
			button.title = `Arbeitsbereich ${button.textContent} öffnen.`
		})
		root.querySelectorAll('#case-area-select option:disabled').forEach((option) => {
			option.disabled = false
		})
		root.querySelector('.bp-case-unsaved-hint')?.remove()
		const eyebrow = root.querySelector('.bp-page-head .bp-eyebrow')
		if (eyebrow && state.currentCase?.caseNumber) eyebrow.textContent = caseEyebrow(state.currentCase)
	}
	// 0.82.1: Name im Seitenkopf nach dem Speichern nachziehen (das Formular wird beim automatischen Speichern nicht neu aufgebaut).
	function updateCaseHeading() {
		const { root, state } = context
		const heading = root.querySelector('.bp-view-case-detail .bp-page-head h2')
		if (heading && state.currentCase) heading.textContent = caseDisplayName(state.currentCase)
	}
	function rerenderKeepingCaseForm(saveText = '', saveState = '') {
		const { render, root, state } = context
		const form = document.getElementById('case-form')
		if (!form || state.view !== 'case-detail') {
			render()
			return
		}
		const active = document.activeElement
		const activeName = active && form.contains(active) ? active.getAttribute('name') || '' : ''
		let selection = null
		try {
			if (activeName && typeof active.selectionStart === 'number') selection = [active.selectionStart, active.selectionEnd]
		} catch {
			/* Feldtyp ohne Auswahl */
		}
		const values = new Map()
		form.querySelectorAll('input[name], select[name], textarea[name]').forEach((field) => {
			if (!['checkbox', 'radio', 'file'].includes(field.type)) values.set(field.name, field.value)
		})
		const scrollTop = root.querySelector('.bp-content')?.scrollTop || 0
		render()
		const content = root.querySelector('.bp-content')
		if (content) content.scrollTop = scrollTop
		const next = document.getElementById('case-form')
		if (!next) return
		let changed = null
		next.querySelectorAll('input[name], select[name], textarea[name]').forEach((field) => {
			if (!values.has(field.name) || ['checkbox', 'radio', 'file'].includes(field.type) || field.value === values.get(field.name)) return
			field.value = values.get(field.name)
			changed = field // während des Speicherns weitergetippt
		})
		const label = document.getElementById('case-save-state')
		if (label && saveText) {
			label.textContent = saveText
			label.dataset.state = saveState
		}
		if (activeName) {
			const field = next.querySelector(`[name="${CSS.escape(activeName)}"]`)
			field?.focus()
			if (selection)
				try {
					field.setSelectionRange(selection[0], selection[1])
				} catch {
					/* Feldtyp ohne Auswahl */
				}
		}
		if (changed) changed.dispatchEvent(new Event('change', { bubbles: true }))
	}
	function showNewCase() {
		const { createToken, currentUser, render, state } = context
		state.newCase = true
		state.currentCaseId = 0
		state.caseCreationToken = createToken()
		state.view = 'case-detail'
		state.caseTab = 'master'
		state.masterTab = 'Personendaten'
		state.currentCase = {
			caseNumber: 'Neuer Fall',
			firstName: '',
			lastName: '',
			masterData: {
				first_name: '',
				last_name: '',
				guardianship_status: 'NEIN',
				death_time_mode: 'EXAKT',
				last_residence_country: 'Deutschland',
				guardian_country: 'Deutschland',
				order_client_country: 'Deutschland',
				invoice_country: 'Deutschland',
				responsible_employee: currentUser(),
				status: 'NEU',
			},
		}
		render()
	}
	return { bindMasterForm, showNewCase }
}
