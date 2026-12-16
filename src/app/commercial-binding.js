// 0.92.20: Knöpfe im Bereich Finanzen – KVA/Auftrag festschreiben, Leistungsstand, Rechnungen, Storno, Gutschrift (aus main.js).

export function createCommercialBinding(context) {
	function bindCommercial() {
		const {
			api,
			apiBase,
			commercialUrl,
			confirmAction,
			finalizeCommercialDocument,
			loadCaseFiles,
			loadCommercial,
			loadRecordType,
			notifyError,
			notifySuccess,
			notifyWarning,
			promptAction,
			render,
			root,
			showCreditNoteForm,
			showInvoiceDocumentPreview,
			showInvoiceDraftForm,
			state,
			urls,
		} = context
		document.getElementById('back-to-side-orders-finances')?.addEventListener('click', () => {
			state.activeSideOrderId = 0
			state.caseTab = 'side-orders'
			state.sideOrderView = 'list'
			render()
		})
		document.getElementById('freeze-quote')?.addEventListener('click', () => finalizeCommercialDocument('QUOTE'))
		document.getElementById('freeze-order')?.addEventListener('click', () => finalizeCommercialDocument('ORDER'))
		root.querySelectorAll('.create-commercial-pdf').forEach((button) =>
			button.addEventListener('click', async () => {
				try {
					button.disabled = true
					await api(`${commercialUrl(state.currentCase.id)}/documents/${button.dataset.documentId}/pdf`, {
						method: 'POST',
						feedback: false,
						loadingLabel: 'PDF wird erzeugt …',
					})
					await Promise.all([loadCaseFiles(state.currentCase.id), loadRecordType('document', state.currentCase.id), loadCommercial()])
					notifySuccess('Die PDF wurde erzeugt und im Fallordner abgelegt.')
					render()
				} catch (error) {
					button.disabled = false
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('.convert-quote').forEach((button) =>
			button.addEventListener('click', async () => {
				if (
					!(await confirmAction(
						'Diesen festgeschriebenen KVA jetzt einmalig und unverändert in den verbindlichen Auftrag übernehmen? Diese Aktion kann nicht wiederholt werden.',
						{ title: 'KVA in Auftrag übernehmen', confirmLabel: 'Einmalig übernehmen' },
					))
				)
					return
				try {
					button.disabled = true
					await api(`${commercialUrl(state.currentCase.id)}/quotes/${button.dataset.quoteId}/order`, {
						method: 'POST',
						body: new URLSearchParams({
							data: JSON.stringify({
								number: `A-${state.currentCase.caseNumber}`,
								commissioningType: state.currentCase.masterData?.commissioning_type || 'SCHRIFTLICH',
							}),
						}),
					})
					state.currentCase = await api(`${urls.cases}/${state.currentCase.id}`)
					await loadCommercial()
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('.save-lifecycle').forEach((button) =>
			button.addEventListener('click', async () => {
				const id = Number(button.dataset.serviceId)
				try {
					await api(`${commercialUrl(state.currentCase.id)}/services/${id}`, {
						method: 'PUT',
						body: new URLSearchParams({
							data: JSON.stringify({
								performedQuantity: root.querySelector(`[data-performed="${id}"]`).value,
								billability: root.querySelector(`[data-billability="${id}"]`).value,
								reason: root.querySelector(`[data-service-reason="${id}"]`).value,
							}),
						}),
					})
					await loadCommercial()
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('.package-complete').forEach((button) =>
			button.addEventListener('click', async () => {
				try {
					await api(`${commercialUrl(state.currentCase.id)}/services/${Number(button.dataset.serviceId)}`, {
						method: 'PUT',
						body: new URLSearchParams({ data: JSON.stringify({ performedQuantity: 1 }) }),
					})
					await loadCommercial()
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		document.getElementById('run-billing-check')?.addEventListener('click', async () => {
			const sideOrderQuery = Number(state.activeSideOrderId || 0) > 0 ? `?sideOrderId=${Number(state.activeSideOrderId)}` : ''
			state.commercial.billingCheck = await api(`${commercialUrl(state.currentCase.id)}/billing-check${sideOrderQuery}`, { method: 'POST' })
			render()
		})
		root.querySelectorAll('.create-invoice').forEach((invoiceButton) =>
			invoiceButton.addEventListener('click', async () => {
				showInvoiceDraftForm(invoiceButton.dataset.invoiceType || 'PARTIAL')
			}),
		)
		root.querySelectorAll('.transition-invoice').forEach((button) =>
			button.addEventListener('click', async () => {
				let reason = ''
				if (button.dataset.status === 'STORNIERT') {
					reason =
						(await promptAction(
							'Der Entwurf wurde noch nicht ausgestellt. Bitte begründen Sie, warum er verworfen wird; die Nummer bleibt als verworfen dokumentiert.',
							'',
							{ title: 'Entwurf verwerfen', label: 'Begründung', multiline: true },
						)) || ''
					if (!reason) return
				}
				if (
					button.dataset.status === 'VERSENDET' &&
					!(await confirmAction(
						'Versand dokumentieren, der außerhalb der App erfolgt ist (z. B. per Post oder aus dem eigenen Mailprogramm)? ' +
							'Beim Versand aus dem Geschäfts-Postfach (Reiter „Dokumente“) setzt die App den Status selbst.',
						{ title: 'Versand dokumentieren', confirmLabel: 'Versand dokumentieren' },
					))
				)
					return
				if (
					button.dataset.status === 'FREIGEGEBEN' &&
					!(await confirmAction(
						`${button.dataset.documentKind || 'Rechnung'} ${button.dataset.invoiceNumber || ''} jetzt endgültig freigeben? ` +
							'Danach ist der Beleg ausgestellt und unveränderlich.' +
							((button.dataset.documentKind || 'Rechnung') === 'Rechnung' ? ' Ändern lässt er sich nur noch über Stornorechnung oder Gutschrift.' : ''),
						{ title: `${button.dataset.documentKind || 'Rechnung'} freigeben`, confirmLabel: 'Endgültig freigeben' },
					))
				)
					return // 0.92.9: Rückfrage vor der unumkehrbaren Freigabe
				try {
					await api(`${apiBase}/commercial/invoices/${button.dataset.invoiceId}/transition`, {
						method: 'POST',
						body: new URLSearchParams({ status: button.dataset.status, reason }),
					})
					await loadCommercial()
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('.create-cancellation').forEach((button) =>
			button.addEventListener('click', async () => {
				const reason =
					(await promptAction(
						`Stornorechnung zur Rechnung ${button.dataset.invoiceNumber} anlegen? Sie hebt die Rechnung vollständig auf und erhält eine eigene Nummer. ` +
							'Wirksam wird sie mit der Freigabe; dann werden die Positionen wieder abrechenbar.',
						'',
						{ title: 'Stornorechnung', label: 'Grund der Stornierung', multiline: true },
					)) || ''
				if (!reason) return
				try {
					const created = await api(`${apiBase}/commercial/invoices/${button.dataset.invoiceId}/cancellation`, {
						method: 'POST',
						feedback: false,
						body: new URLSearchParams({ reason }),
					})
					notifySuccess(`Stornorechnung ${created.invoiceNumber} wurde als Entwurf angelegt. Bitte prüfen und freigeben.`)
					await loadCommercial()
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('.create-credit-note').forEach((button) => button.addEventListener('click', () => showCreditNoteForm(button.dataset.invoiceId)))
		root.querySelectorAll('.generate-invoice-document').forEach((button) =>
			button.addEventListener('click', async () => {
				try {
					const invoiceId = button.dataset.invoiceId
					const correction = (state.commercial?.invoices || []).some(
						(item) => String(item.id) === String(invoiceId) && (item.documentKind || 'INVOICE') !== 'INVOICE',
					)
					const result = await api(`${apiBase}/commercial/invoices/${invoiceId}/document`, {
						method: 'POST',
						feedback: false,
						loadingLabel: correction ? 'Prüfdokument des Korrekturbelegs wird erzeugt …' : 'Rechnungs-Prüfdokument und Zahlungs-QR werden erzeugt …',
						body: new URLSearchParams({ createPdf: 'true' }),
					})
					// 0.92.9: Rechnungsstand neu laden – „Freigeben“ wird erst damit aktiv
					await Promise.all([loadCaseFiles(state.currentCase.id), loadRecordType('document', state.currentCase.id), loadCommercial()])
					if (result.file?.pdfWarning) notifyWarning(result.file.pdfWarning)
					else {
						const qrState = result.file?.paymentQr?.rendering
						const qrNote =
							qrState === 'SERVER_RENDERED_PNG'
								? ' Der EPC-SEPA-Zahlcode wurde serverseitig erzeugt und in DOCX und PDF eingebettet.'
								: qrState === 'SUPPRESSED_FOR_DIRECT_DEBIT'
									? ' Bei SEPA-Lastschrift wird bestimmungsgemäß kein Überweisungs-QR ausgegeben.'
									: qrState === 'DISABLED_BY_CONFIGURATION'
										? ' Der Zahlungs-QR ist in den Rechnungseinstellungen oder im Niederlassungsprofil deaktiviert.'
										: ' Der Status der Zahlungs-QR-Ausgabe konnte nicht ermittelt werden.'
						const eInvoice = result.file?.eInvoice
						const eNote = !eInvoice
							? 'Das Rechnungs-Prüf-PDF wurde im Fallordner abgelegt.'
							: eInvoice.embedded
								? eInvoice.pdfa
									? `Das Rechnungs-PDF wurde als ZUGFeRD-Rechnung (PDF/A-${eInvoice.pdfa}, eingebettete factur-x.xml` +
										`${eInvoice.validationStatus === 'NORMATIV_VALIDATED' ? ', normativ geprüft' : ''}) im Fallordner abgelegt.`
									: 'Das Rechnungs-PDF mit eingebetteter factur-x.xml wurde im Fallordner abgelegt.'
								: 'Rechnungs-PDF und E-Rechnungs-XML wurden getrennt im Fallordner abgelegt.'
						if (eInvoice && (!eInvoice.embedded || !eInvoice.pdfa || eInvoice.normativeValidation === 'INVALID')) notifyWarning(eInvoice.complianceNote)
						notifySuccess(eNote + qrNote)
					}
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('.preview-invoice-document').forEach((button) =>
			button.addEventListener('click', async () => {
				button.disabled = true
				try {
					await showInvoiceDocumentPreview(button.dataset.invoiceId, button.dataset.invoiceNumber || '')
				} catch (error) {
					notifyError(error.message)
				} finally {
					if (button.isConnected) button.disabled = false
				}
			}),
		)
		root.querySelectorAll('.jump-to-service').forEach((button) =>
			button.addEventListener('click', () => {
				const row = document.getElementById(`bp-service-row-${button.dataset.serviceId}`)
				if (!row) return
				row.scrollIntoView({ behavior: 'smooth', block: 'center' })
				row.classList.remove('bp-row-highlight')
				void row.offsetWidth
				row.classList.add('bp-row-highlight')
				row.querySelector('[data-performed]')?.focus({ preventScroll: true })
			}),
		)
	}
	return { bindCommercial }
}
