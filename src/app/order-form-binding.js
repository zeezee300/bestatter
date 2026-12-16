// 0.92.20: Auftragsformular im Fall – automatisches Speichern, KVA/Auftrag, Status, Abschluss ohne Rechnung (aus main.js).
import { coalesce } from '../modules/save-lock.js'
import { localDay } from '../modules/local-date.js'

export function createOrderFormBinding(context) {
	function bindOrderForm() {
		const {
			api,
			apiBase,
			caseGuidance,
			confirmAction,
			finalizeCommercialDocument,
			loadCaseServices,
			loadRecordType,
			notifyError,
			notifySuccess,
			notifyWarning,
			orderSignature,
			promptAction,
			render,
			saveCaseServices,
			showOrderDocumentPreview,
			state,
			urls,
		} = context
		const form = document.getElementById('order-form')
		if (!form) return
		const status = document.getElementById('order-save-state')
		let timer = null
		const boundCaseId = Number(state.currentCase?.id || 0)
		const save = coalesce(async () => {
			// 0.92.8: gemeinsame Reihenfolge mit dem Stammdatenformular (save-lock.js)
			clearTimeout(timer)
			caseGuidance.clearPendingSave('order')
			if (!state.currentCase || (boundCaseId && Number(state.currentCase.id) !== boundCaseId)) return
			const data = Object.fromEntries(new FormData(form))
			delete data.order_mode_choice // reine UI-Auswahl; fachlich gilt order_mode
			data.order_mode = form.elements.order_mode.value
			data.invoice_same_as_client = form.elements.invoice_same_as_client?.checked ? 'JA' : 'NEIN'
			if (data.invoice_same_as_client === 'JA') {
				for (const field of ['salutation', 'name', 'first_name', 'relation', 'street', 'postal_city', 'country', 'phone', 'mobile', 'email'])
					data[`invoice_${field}`] = data[`order_client_${field}`] || ''
			}
			for (const name of ['order_client_email', 'invoice_email']) {
				const input = form.elements[name]
				if (input && input.value && !input.checkValidity()) {
					status.textContent = `Bitte im Feld ${input.closest('label')?.querySelector('span')?.textContent || 'E-Mail'} eine gültige Adresse eingeben.`
					status.dataset.state = 'error'
					return false
				}
			}
			status.textContent = 'Speichert ...'
			status.dataset.state = 'saving'
			try {
				const masterData = { ...(state.currentCase.masterData || {}), ...data }
				state.currentCase = await caseGuidance.trackSave(
					api(`${urls.cases}/${state.currentCase.id}/master-data`, {
						method: 'PUT',
						feedback: false,
						body: new URLSearchParams({
							masterData: JSON.stringify(masterData),
							firstName: state.currentCase.firstName,
							lastName: state.currentCase.lastName,
							expectedUpdatedAt: state.currentCase.updatedAt || '',
						}),
					}),
				)
				status.textContent = 'Gespeichert'
				status.dataset.state = 'saved'
				return true
			} catch (error) {
				status.textContent = error.message
				status.dataset.state = 'error'
				return false
			}
		})
		form._saveOrder = save
		form.querySelectorAll('[name="order_mode_choice"]').forEach((modeInput) =>
			modeInput.addEventListener('change', async (event) => {
				const previousMode = form.elements.order_mode.value
				const nextMode = event.target.value
				const frozenQuote = (state.commercial.documents || []).find((item) => item.documentType === 'QUOTE')
				if (nextMode === 'A' && previousMode === 'KVA' && frozenQuote) {
					form.querySelector(`[name="order_mode_choice"][value="${previousMode}"]`).checked = true
					notifyWarning('Der festgeschriebene KVA darf nur über „Einmalig in Auftrag übernehmen“ in einen Auftrag umgewandelt werden.')
					return
				}
				const formData = Object.fromEntries(new FormData(form))
				delete formData.order_mode_choice // nicht als Stammdatum persistieren
				const data = { ...(state.currentCase.masterData || {}), ...formData, order_mode: nextMode }
				if (nextMode === 'A' && previousMode === 'KVA') {
					data.kva_number = data.order_number
					data.kva_date = data.kva_date || localDay()
					data.order_number = `A-${state.currentCase.caseNumber}`
					data.order_date = localDay()
				} else if (!data.order_number || data.order_number.startsWith(`${previousMode}-`)) {
					data.order_number = `${nextMode}-${state.currentCase.caseNumber}`
				}
				state.currentCase.masterData = data
				form.elements.order_mode.value = data.order_mode
				await save()
				render()
			}),
		)
		form.elements.invoice_same_as_client?.addEventListener('change', (event) => {
			form.querySelector('.bp-invoice-fields').classList.toggle('bp-hidden', event.target.checked)
			clearTimeout(timer)
			timer = setTimeout(save, 150)
		})
		form.elements.payment_method?.addEventListener('change', (event) => {
			form.querySelector('#sepa-direct-debit-fields')?.classList.toggle('bp-hidden', event.target.value !== 'SEPA_DIRECT_DEBIT')
			clearTimeout(timer)
			timer = setTimeout(save, 150)
		})
		form.querySelectorAll('input:not([name="order_mode_choice"]),select:not([name="order_status"]),textarea').forEach((input) =>
			['input', 'change', 'blur'].forEach((eventName) =>
				input.addEventListener(eventName, () => {
					clearTimeout(timer)
					timer = setTimeout(save, eventName === 'blur' ? 150 : 550)
					caseGuidance.registerPendingSave('order', () => save())
				}),
			),
		)
		form.elements.order_status?.addEventListener('change', async (event) => {
			const selected = event.target.value,
				mode = form.elements.order_mode.value
			const finalizationType = mode === 'KVA' && selected === 'KVA versendet' ? 'QUOTE' : mode === 'A' && selected === 'beauftragt' ? 'ORDER' : ''
			if (finalizationType) {
				event.target.value = state.caseServices?.contractProtection?.effectiveOrderStatus || state.currentCase.masterData?.order_status || 'Entwurf'
				await finalizeCommercialDocument(finalizationType)
				return
			}
			if (selected === 'storniert') {
				const previous = state.currentCase.masterData?.order_status || 'Entwurf'
				if (
					!(await confirmAction(
						'Auftrag wirklich stornieren? Der Vorgang wird als storniert markiert; für diesen Fall entfällt danach die Vollständigkeitsprüfung in der Übersicht.',
						{ title: 'Auftrag stornieren', confirmLabel: 'Stornieren', danger: true },
					))
				) {
					event.target.value = previous
					return
				}
				clearTimeout(timer)
				if (await save()) {
					notifySuccess('Auftrag wurde storniert.')
					state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false })
				}
				render()
				return
			}
			clearTimeout(timer)
			timer = setTimeout(save, 50)
		})
		document.getElementById('close-order-without-invoice')?.addEventListener('click', async () => {
			const reason =
				(await promptAction('Warum wird dieser Auftrag ohne weitere Rechnungsstellung abgeschlossen? Diese Angabe wird protokolliert.', '', {
					title: 'Auftrag abschließen',
					label: 'Begründung',
					multiline: true,
				})) || ''
			if (!reason) return
			if (
				!(await confirmAction(
					'Auftrag wirklich als erledigt markieren? Der Auftrag bleibt danach dauerhaft abgeschlossen; eine erneute Rechnungsstellung ist nicht mehr vorgesehen.',
					{ title: 'Auftrag abschließen', confirmLabel: 'Abschließen', danger: true },
				))
			)
				return
			try {
				state.currentCase = await api(`${apiBase}/cases/${state.currentCase.id}/commercial/close-order`, {
					method: 'POST',
					body: new URLSearchParams({ reason, expectedUpdatedAt: state.currentCase.updatedAt || '' }),
				})
				await loadCaseServices()
				state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false })
				notifySuccess('Auftrag wurde als erledigt markiert.')
				render()
			} catch (error) {
				notifyError(error.message)
			}
		})
		document.getElementById('sign-order')?.addEventListener('click', () => orderSignature.open()) // 0.89.0: Unterschrift am Tablet
		document.getElementById('preview-order-docs').onclick = async (event) => {
			const button = event.currentTarget
			button.disabled = true
			try {
				if (!(await save())) return
				await saveCaseServices()
				await loadRecordType('document', state.currentCase.id)
				await showOrderDocumentPreview()
			} catch (error) {
				notifyError(error.message)
			} finally {
				if (button.isConnected) button.disabled = false
			}
		}
	}
	return { bindOrderForm }
}
