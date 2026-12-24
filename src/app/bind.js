/* global OC */
// 0.92.20: Ereignisse nach jedem Neuaufbau binden – Navigation, Listen, Fall, Dokumente; die Fachmodule binden ihre Bereiche selbst (aus main.js).
import { CASE_LIST_VIEWS, caseKindForView } from '../modules/case-kinds.js'
import { UNSAVED_CASE_TABS, isUnsavedCase } from '../modules/case-unsaved.js'
import { prepareDocumentMail, printNextcloudPdf } from '../modules/document-actions.js'
import { runExclusive } from '../modules/save-lock.js'
import { localDay } from '../modules/local-date.js'

export function createBinder(context) {
	function bind() {
		const {
			api,
			apiBase,
			applyCatalog,
			articleUrl,
			bindAccounting,
			bindArticleAdministration,
			bindAssistant,
			bindAssistantSettings,
			bindBackupRestore,
			bindBranchLogos,
			bindCaseContacts,
			bindCaseSearch,
			bindCommercial,
			bindConfigurationAdministration,
			bindCustomizing,
			bindDocumentKindsAdmin,
			bindHelp,
			bindIncomingInvoices,
			bindLabels,
			bindMasterData,
			bindMasterForm,
			bindOnboarding,
			bindOperationsCockpit,
			bindOrderForm,
			bindOrderFormAdmin,
			bindOrderFormEntry,
			bindPaperlessInbox,
			bindPaperlessSettings,
			bindProcess,
			bindProcessAdmin,
			bindReporting,
			bindServiceSelection,
			bindSetupPackage,
			bindSideOrders,
			bindSystemCheck,
			branchUrl,
			caseDeletion,
			caseGuidance,
			deregistrationTemplateUrl,
			deregistrationUrl,
			documentTemplateOptionsUrl,
			documentTemplateUrl,
			documentTemplatesModule,
			download,
			loadAccounting,
			loadAllCaseFiles,
			loadBackups,
			loadBranchLogos,
			loadCaseFiles,
			loadCaseSearch,
			loadCaseServices,
			loadCommercial,
			loadDocumentKinds,
			loadLabels,
			loadMasterDataTab,
			loadOnboarding,
			loadOperationsCockpit,
			loadPaperlessConfiguration,
			loadPaperlessInbox,
			loadProcess,
			loadProcessAdmin,
			loadRecordType,
			loadReportingSummary,
			loadSideOrders,
			loadSystemCheck,
			navigationModule,
			notifyError,
			notifySuccess,
			notifyWarning,
			recordLabels,
			render,
			root,
			saveRecord,
			schedulingUrl,
			showBusinessMailDialog,
			showContactForm,
			showDeregistrationForm,
			showDeregistrationMailDialog,
			showDeregistrationTransitionForm,
			showDocumentDialog,
			showEditRecord,
			showFilePreview,
			showLetterPreview,
			showPaperContractReview,
			showPaperContractUpload,
			showRecordForm,
			showRetentionHoldDialog,
			showTextPreview,
			state,
			syncGroupware,
			uploadCaseFile,
			urls,
		} = context
		bindLabels()
		context.bindCaseNotes()
		bindDocumentKindsAdmin()
		root.querySelectorAll('[data-dashboard-record-id]').forEach((button) =>
			button.addEventListener('click', async () => {
				const type = button.dataset.dashboardRecordType === 'schedule' ? 'schedule' : 'task'
				const id = Number(button.dataset.dashboardRecordId || 0)
				await loadRecordType(type)
				const item = (state.records[type] || []).find((record) => Number(record.id) === id)
				if (!item) {
					notifyWarning(`${type === 'schedule' ? 'Der Termin' : 'Die Aufgabe'} wurde nicht gefunden oder ist nicht mehr zugänglich.`)
					return
				}
				showRecordForm(type, Number(item.caseId || 0), item)
			}),
		)
		navigationModule.bindNavigation()
		root.querySelectorAll('[data-view]').forEach((button) =>
			button.addEventListener('click', async () => {
				navigationModule.closeNavigationDrawer()
				state.view = button.dataset.view
				if (CASE_LIST_VIEWS.includes(state.view)) {
					state.caseSearch.kind = caseKindForView(state.view)
					await Promise.all([loadCaseSearch(true), context.loadOrderTypes()])
				}
				if (recordLabels[state.view]) await Promise.all([loadRecordType(state.view), context.loadCaseOptions?.()])
				if (state.view === 'inbox') await context.loadCaseOptions?.()
				// 0.93.1: Nach dem fallbezogenen Laden der Fallaufgaben wieder die fallübergreifende Aufgabenliste laden.
				if (state.view === 'dashboard') await loadRecordType('task').catch(() => {})
				if (state.view === 'task') {
					await loadRecordType('schedule').catch(() => {}) // 0.92.0: Ressourcen des Termins bei Aufgaben mit Terminbezug
					await context.loadTaskScheduleActions?.().catch(() => {}) // 0.92.27: Terminaktionen gebündelt je Fall
				}
				if (state.view === 'document') await loadAllCaseFiles()
				if (state.view === 'inbox') await loadPaperlessInbox()
				if (state.view === 'accounting') await loadAccounting().catch((error) => notifyError(error.message))
				if (state.view === 'customizing' && state.customizingTab === 'processes') await loadProcessAdmin().catch((error) => notifyError(error.message))
				if (state.view === 'master-data') await loadMasterDataTab(state.masterDataTab).catch((error) => notifyError(error.message))
				if (state.view === 'administration') {
					applyCatalog(await api(articleUrl()))
					state.branches = await api(branchUrl())
					if (['branches', 'setup'].includes(state.administrationTab)) await loadBranchLogos()
					if (state.administrationTab === 'system') await loadSystemCheck()
					if (state.administrationTab === 'cockpit') await loadOperationsCockpit()
					if (state.administrationTab === 'backup') await loadBackups()
					if (state.administrationTab === 'paperless') await loadPaperlessConfiguration()
				}
				render()
			}),
		)
		const openCase = (context.openCaseById = async (caseId, sideOrderId = 0) => {
			state.currentCase = await api(`${urls.cases}/${caseId}`)
			state.currentCaseId = Number(caseId)
			state.caseCompleteness = await api(`${apiBase}/cases/${caseId}/completeness`)
			await loadSideOrders(state.currentCase.id)
			state.activeSideOrderId = Number(sideOrderId)
			await Promise.all([loadCaseServices(), loadProcess(caseId), context.loadCaseKindData(caseId)])
			state.sideOrderView = sideOrderId ? 'header' : 'list'
			state.assistantSidebar.caseId = Number(caseId)
			globalThis.localStorage?.setItem('bestatter-assistant-case-id', String(state.assistantSidebar.caseId))
			state.view = 'case-detail'
			state.caseTab = sideOrderId ? 'side-orders' : 'overview'
			// 0.93.1: Aufgaben des Falls für die Übersichtskachel laden; währenddessen zeigt die Kachel „wird geladen …“.
			const tasksLoad = loadRecordType('task', Number(caseId)).catch(() => null)
			render()
			await tasksLoad
			render()
		})
		root.querySelectorAll('tr[data-case-id]').forEach((row) => {
			const open = async () => openCase(row.dataset.caseId).catch((error) => caseDeletion.openFailed(row.dataset.caseId, error))
			row.addEventListener('click', open)
			row.addEventListener('keydown', (event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault()
					open()
				}
			})
		})
		root.querySelectorAll('[data-expand-case]').forEach((button) =>
			button.addEventListener('click', (event) => {
				event.stopPropagation()
				const id = Number(button.dataset.expandCase)
				state.expandedCaseIds[id] = !state.expandedCaseIds[id]
				render()
			}),
		)
		root.querySelectorAll('[data-open-side-order]').forEach((button) =>
			button.addEventListener('click', async (event) => {
				event.stopPropagation()
				await openCase(button.dataset.sideOrderCase, button.dataset.openSideOrder).catch((error) =>
					caseDeletion.openFailed(button.dataset.sideOrderCase, error),
				)
			}),
		)
		root.querySelectorAll('[data-case-tab]').forEach((button) =>
			button.addEventListener('click', async () => {
				// 0.79.3: Neuer, noch nicht gespeicherter Fall – nur Stammdaten (kein Aufruf mit „undefined“ als Fallnummer).
				if (button.disabled || (isUnsavedCase(state) && !UNSAVED_CASE_TABS.includes(button.dataset.caseTab))) return
				state.activeSideOrderId = 0
				state.sideOrderView = 'list'
				state.caseTab = button.dataset.caseTab
				if (['overview', 'side-orders'].includes(state.caseTab))
					await Promise.all([
						api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false }).then((result) => {
							state.caseCompleteness = result
						}),
						loadSideOrders(state.currentCase.id),
					])
				if (['overview', 'task', 'document'].includes(state.caseTab)) await loadProcess(state.currentCase.id) // 0.92.18: Dokumente → Gruppe „Offen“
				if (['task', 'schedule', 'document', 'history'].includes(state.caseTab))
					await loadRecordType(state.caseTab === 'history' ? 'activity' : state.caseTab, state.currentCase.id)
				if (state.caseTab === 'document')
					await Promise.all([
						loadCaseFiles(state.currentCase.id),
						api(`${apiBase}/cases/${state.currentCase.id}/business-mail/availability`).then((result) => {
							state.businessMailAvailability = result
						}),
						api(`${apiBase}/cases/${state.currentCase.id}/business-mail`, { feedback: false })
							.then((result) => {
								state.businessMailHistory = result
								state.businessMailCaseId = Number(state.currentCase.id)
							})
							.catch(() => {
								state.businessMailHistory = []
								state.businessMailCaseId = Number(state.currentCase.id)
							}),
					])
				if (state.caseTab === 'contact') await Promise.all([loadRecordType('contact'), loadRecordType('case_contact', state.currentCase.id)])
				if (state.caseTab === 'deregistration')
					await Promise.all([
						loadRecordType('contact'),
						loadRecordType('document', state.currentCase.id),
						loadCaseFiles(state.currentCase.id),
						api(deregistrationUrl(state.currentCase.id)).then((items) => {
							state.records.deregistration = items
						}),
						api(deregistrationTemplateUrl()).then((items) => {
							state.deregistrationTemplates = items
						}),
						api(`${apiBase}/cases/${state.currentCase.id}/business-mail/availability`).then((result) => {
							state.businessMailAvailability = result
						}),
						api(`${apiBase}/cases/${state.currentCase.id}/deregistrations/mail`, { feedback: false })
							.then((items) => {
								state.deregistrationMailHistory = items
								state.deregistrationMailCaseId = Number(state.currentCase.id)
							})
							.catch(() => {
								state.deregistrationMailHistory = []
								state.deregistrationMailCaseId = Number(state.currentCase.id)
							}),
					])
				if (['order', 'services', 'finances'].includes(state.caseTab)) await loadCommercial()
				if (['overview', 'precare', 'funding'].includes(state.caseTab)) await context.loadCaseKindData(state.currentCase.id)
				render()
			}),
		)
		root.querySelectorAll('[data-burial-defer]').forEach((button) =>
			button.addEventListener('click', async () => {
				const id = Number(button.dataset.burialDefer || 0)
				const master = state.currentCase?.masterData || {}
				const deferred = [...new Set([...(Array.isArray(master.burial_deferred_rule_ids) ? master.burial_deferred_rule_ids : []), id])]
				try {
					state.currentCase = await runExclusive(() =>
						api(`${urls.cases}/${state.currentCase.id}/master-data`, {
							method: 'PUT',
							body: new URLSearchParams({
								masterData: JSON.stringify({ ...master, burial_deferred_rule_ids: deferred }),
								expectedUpdatedAt: state.currentCase.updatedAt || '',
							}),
						}),
					)
					render()
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root.querySelectorAll('[data-burial-find-article]').forEach((button) =>
			button.addEventListener('click', async () => {
				const article = state.articles.find((entry) => Number(entry.id) === Number(button.dataset.burialFindArticle))
				if (!article) return
				state.caseTab = 'services'
				await loadCommercial()
				state.serviceCatalogOpen = true
				state.serviceQuery = article.articleNumber
				render()
			}),
		)
		bindSideOrders()
		root.querySelectorAll('[data-master-tab]').forEach((button) =>
			button.addEventListener('click', () => {
				state.masterTab = button.dataset.masterTab
				render()
			}),
		)
		root.querySelectorAll('[data-customizing-tab]').forEach((button) =>
			button.addEventListener('click', async () => {
				state.customizingTab = button.dataset.customizingTab
				if (state.customizingTab === 'processes') await loadProcessAdmin()
				if (state.customizingTab === 'labels') await loadLabels().catch((error) => notifyError(error.message))
				if (state.customizingTab === 'document-kinds') {
					await loadDocumentKinds().catch((error) => notifyError(error.message))
					if (state.documentKinds?.canEdit) await context.paperlessTypes()
				}
				// 0.92.23: Erforderliche Unterlagen – Liste und Dokumentarten (für die Auswahl) laden
				if (state.customizingTab === 'required-documents')
					await Promise.all([context.loadRequiredDocumentsCatalog(), state.documentKinds ? null : loadDocumentKinds()])
						.catch((error) => notifyError(error.message))
				if (state.customizingTab === 'scheduling')
					[state.schedulingAdmin, state.scheduling] = await Promise.all([api(`${schedulingUrl()}?all=1`), api(schedulingUrl())])
				if (state.customizingTab === 'surcharges') state.surchargeRules = await api(`${apiBase}/customizing/surcharges`)
				if (state.customizingTab === 'burial-rules') state.burialVariantRules = await api(`${apiBase}/customizing/burial-rules`)
				if (state.customizingTab === 'documents') {
					;[state.documentTemplates, state.documentTemplateOptions] = await Promise.all([api(documentTemplateUrl()), api(documentTemplateOptionsUrl())])
					state.documentTemplateFiles = null
					state.documentTemplateEditing = null
				}
				if (state.customizingTab === 'deregistration') {
					;[state.deregistrationTemplates] = await Promise.all([api(deregistrationTemplateUrl()), loadRecordType('contact')])
				}
				render()
			}),
		)
		bindCaseSearch()
		// 0.92.13: Anlage-Dialog (Dokument, Vorlage); „Leere Erfassungsmaske“ = showNewCase()
		document.getElementById('new-case')?.addEventListener('click', () => context.openCaseCreate('STERBEFALL').catch((error) => notifyError(error.message)))
		document.getElementById('delete-case')?.addEventListener('click', () => caseDeletion.deleteCurrentCase()) // 0.89.7: Aufräumen und Neuaufbau in modules/case-deletion.js
		document.getElementById('export-case')?.addEventListener('click', async () => {
			try {
				await download(
					`${apiBase}/cases/${state.currentCase.id}/export.zip`,
					`Bestatter-Fallexport-${state.currentCase.caseNumber || state.currentCase.id}.zip`,
				)
			} catch (error) {
				notifyError(error.message)
			}
		})
		document.getElementById('toggle-retention-hold')?.addEventListener('click', showRetentionHoldDialog)
		document.getElementById('show-completed-tasks')?.addEventListener('change', (event) => {
			state.showCompletedTasks = event.target.checked
			render()
		})
		document.getElementById('show-completed-schedules')?.addEventListener('change', (event) => {
			state.showCompletedSchedules = event.target.checked
			render()
		})
		root.querySelectorAll('[data-load-record-history]').forEach((button) =>
			button.addEventListener('click', async () => {
				const type = button.dataset.loadRecordHistory
				state.recordHistory[type] = true
				if (type === 'task') state.showCompletedTasks = true
				else state.showCompletedSchedules = true
				await loadRecordType(type)
				render()
			}),
		) // 0.92.10
		document.getElementById('show-technical-history')?.addEventListener('change', (event) => {
			state.showTechnicalHistory = event.target.checked
			render()
		})
		document.getElementById('show-technical-files')?.addEventListener('change', (event) => {
			state.showTechnicalFiles = event.target.checked
			render()
		})
		root.querySelectorAll('[data-task-filter]').forEach((select) =>
			select.addEventListener('change', () => {
				state.taskFilters[select.dataset.taskFilter] = select.value
				render()
			}),
		)
		document.getElementById('task-sort')?.addEventListener('change', (event) => {
			state.taskSort = event.target.value
			render()
		})
		root.querySelectorAll('[data-record-filter]').forEach((select) =>
			select.addEventListener('change', () => {
				const filters = select.dataset.recordFilterType === 'schedule' ? state.scheduleFilters : state.documentFilters
				filters[select.dataset.recordFilter] = select.value
				render()
			}),
		)
		document.querySelector('[data-document-query]')?.addEventListener('input', (event) => {
			state.documentFilters.query = event.target.value
			clearTimeout(event.target._renderTimer)
			event.target._renderTimer = setTimeout(() => {
				render()
				const input = document.querySelector('[data-document-query]')
				input?.focus()
				input?.setSelectionRange(input.value.length, input.value.length)
			}, 180)
		})
		root.querySelectorAll('[data-record-sort]').forEach((select) =>
			select.addEventListener('change', () => {
				if (select.dataset.recordSort === 'schedule') state.scheduleSort = select.value
				if (select.dataset.recordSort === 'document') state.documentSort = select.value
				render()
			}),
		)
		document.getElementById('sync-groupware')?.addEventListener('click', (event) => syncGroupware(event.currentTarget.dataset.recordType))
		document
			.getElementById('new-record')
			?.addEventListener('click', (event) => showRecordForm(event.currentTarget.dataset.recordType, Number(event.currentTarget.dataset.caseId || 0)))
		root.querySelectorAll('.edit-record,[data-record-id]').forEach((button) =>
			button.addEventListener('click', (event) => {
				event.stopPropagation()
				showEditRecord(button.dataset.recordType, Number(button.dataset.recordId))
			}),
		)
		root.querySelectorAll('[data-task-complete]').forEach((input) =>
			input.addEventListener('change', async () => {
				const item = (state.records.task || []).find((record) => record.id === Number(input.dataset.taskComplete))
				if (!item) return
				const previousStatus = item.status
				input.disabled = true
				item.status = input.checked ? 'ERLEDIGT' : 'OFFEN'
				try {
					await saveRecord(item, 'task')
					// 0.92.21: Versehentliches Abhaken sofort zurücknehmen
					if (item.status === 'ERLEDIGT' && previousStatus !== 'ERLEDIGT')
						context.ui.notify(`„${item.title}“ erledigt.`, 'success', 8000, {
							actionLabel: 'Rückgängig',
							onAction: async () => {
								item.status = previousStatus
								try {
									await saveRecord(item, 'task')
								} catch (error) {
									context.notifyError(error.message)
								}
								render()
							},
						})
					// 0.93.5: Liste, Zähler und Terminknopf gemeinsam neu aufbauen; der Fokus bleibt bei der Aufgabe bzw. der nächsten Zeile.
					if (['task', 'case-detail'].includes(state.view)) {
						const ids = [...root.querySelectorAll('[data-task-complete]')].map((entry) => entry.dataset.taskComplete)
						const position = ids.indexOf(input.dataset.taskComplete)
						const hadFocus = [input, document.body, null].includes(document.activeElement)
						render()
						if (hadFocus && !root.querySelector('.bp-modal')) {
							const next = [input.dataset.taskComplete, ...ids.slice(position + 1), ...ids.slice(0, Math.max(0, position)).reverse()]
								.map((id) => root.querySelector(`[data-task-complete="${id}"]`)).find(Boolean)
							next?.focus({ preventScroll: true })
						}
					} else input.disabled = false
				} catch (error) {
					item.status = previousStatus
					input.checked = previousStatus === 'ERLEDIGT'
					input.disabled = false
					notifyError(error.message)
				}
			}),
		)
		bindCaseContacts()
		context.bindCaseKinds()
		document.getElementById('new-deregistration')?.addEventListener('click', () => showDeregistrationForm())
		root
			.querySelectorAll('.edit-deregistration')
			.forEach((button) =>
				button.addEventListener('click', () =>
					showDeregistrationForm((state.records.deregistration || []).find((entry) => entry.id === Number(button.dataset.id))),
				),
			)
		root.querySelectorAll('.preview-deregistration').forEach((button) =>
			button.addEventListener('click', async () => {
				const item = (state.records.deregistration || []).find((entry) => entry.id === Number(button.dataset.id))
				if (!item) return
				const preview = await api(`${deregistrationUrl(state.currentCase.id)}/preview`, {
					method: 'POST',
					body: new URLSearchParams({ deregistration: JSON.stringify(item.data || {}) }),
				})
				if (preview.previewMode === 'LETTER') showLetterPreview(preview)
				else showTextPreview(item.title, preview.subject, preview.body, preview.missingFields)
			}),
		)
		root.querySelectorAll('.transition-deregistration').forEach((button) =>
			button.addEventListener('click', async () => {
				const item = (state.records.deregistration || []).find((entry) => entry.id === Number(button.dataset.id))
				if (!item) return
				try {
					await showDeregistrationTransitionForm(item, button.dataset.status)
				} catch (error) {
					notifyError(error.message)
				}
			}),
		)
		root
			.querySelectorAll('.send-deregistration-mail')
			.forEach((button) => button.addEventListener('click', () => showDeregistrationMailDialog(Number(button.dataset.id))))
		root.querySelectorAll('.create-document').forEach((button) => button.addEventListener('click', () => showDocumentDialog(button.dataset.templateKey)))
		root
			.querySelectorAll('.business-mail-send')
			.forEach((button) => button.addEventListener('click', () => showBusinessMailDialog(Number(button.dataset.recordId))))
		root.querySelector('#paper-contract-external')?.addEventListener('click', () => showPaperContractUpload('EXTERNAL'))
		root.querySelector('#paper-contract-generated')?.addEventListener('click', () => showPaperContractUpload('GENERATED'))
		root.querySelector('#paper-contract-create-final')?.addEventListener('click', () => showDocumentDialog('BESTATTUNGSAUFTRAG'))
		root
			.querySelectorAll('.review-paper-contract')
			.forEach((button) => button.addEventListener('click', () => showPaperContractReview(button.dataset.recordId)))
		root
			.querySelectorAll('.open-nextcloud-file')
			.forEach((button) => button.addEventListener('click', () => window.open(OC.generateUrl(`/f/${button.dataset.fileId}`), '_blank', 'noopener')))
		root.querySelectorAll('.print-nextcloud-pdf').forEach((button) => button.addEventListener('click', () => printNextcloudPdf(button, notifyWarning)))
		root
			.querySelectorAll('.mail-nextcloud-file')
			.forEach((button) => button.addEventListener('click', () => prepareDocumentMail(button, notifyWarning, notifySuccess)))
		root.querySelectorAll('.bp-document-thumb img').forEach((image) => {
			const unavailable = () => {
				image.hidden = true
				image.closest('.bp-document-thumb')?.classList.add('preview-unavailable')
			}
			if (image.complete && image.naturalWidth === 0) unavailable()
			else image.addEventListener('error', unavailable, { once: true })
		})
		root
			.querySelectorAll('.preview-nextcloud-file')
			.forEach((button) =>
				button.addEventListener('click', () => showFilePreview(button.dataset.fileId, button.getAttribute('aria-label') || 'Dokumentvorschau')),
			)
		document.getElementById('upload-case-documents')?.addEventListener('click', () => document.getElementById('case-document-files')?.click())
		// 0.80.0: Dokumentart wählt Ablage und Kategorie vor (beides bleibt änderbar; die Kategorie folgt der Art).
		document.getElementById('case-upload-kind')?.addEventListener('change', (event) => {
			const kind = context.documentKindByKey ? context.documentKindByKey(event.target.value) : null
			const folder = document.getElementById('case-upload-folder')
			const type = document.getElementById('case-upload-type')
			const hint = document.getElementById('case-upload-kind-hint')
			if (kind) {
				if (kind.folderName && [...folder.options].some((option) => option.value === kind.folderName)) folder.value = kind.folderName
				if ([...type.options].some((option) => option.value === kind.category)) type.value = kind.category
			}
			type.disabled = Boolean(kind)
			if (hint) {
				hint.hidden = !kind?.hint
				hint.textContent = kind?.hint || ''
			}
		})
		document.getElementById('case-document-files')?.addEventListener('change', async (event) => {
			const files = [...event.target.files]
			if (!files.length) return
			const button = document.getElementById('upload-case-documents')
			const status = document.getElementById('case-upload-state')
			button.disabled = true
			status.textContent = `${files.length} Datei(en) werden hochgeladen …`
			status.dataset.state = 'saving'
			try {
				const uploaded = []
				for (const file of files)
					uploaded.push(await uploadCaseFile(
						file,
						document.getElementById('case-upload-folder').value,
						document.getElementById('case-upload-type').value,
						document.getElementById('case-upload-kind')?.value || '',
					))
				const caseId = state.currentCase.id
				// 0.92.23: Unterlagenliste und Ablauf (Schritt „je erforderliche Unterlage“) nach dem Eingang neu laden
				const completeness = api(`${apiBase}/cases/${caseId}/completeness`, { feedback: false, loadingLabel: false }).then((result) => { state.caseCompleteness = result }).catch(() => null)
				await Promise.all([loadCaseFiles(caseId), loadRecordType('document', caseId), loadRecordType('task', caseId).catch(() => null), loadProcess(caseId).catch(() => null), completeness])
				render()
				// 0.92.23: Angaben aus Ausweis, Urkunde oder Versichertenkarte lesen und mit den Stammdaten abgleichen (nur bei einer Datei)
				const record = uploaded.length === 1 ? uploaded[0]?.record : null
				if (record && context.readableDocument?.(record)) void context.openDocumentRead(Number(record.id), { auto: true })
			} catch (error) {
				status.textContent = error.message
				status.dataset.state = 'error'
				button.disabled = false
			}
		})
		root.querySelectorAll('[data-administration-tab]').forEach((button) =>
			button.addEventListener('click', async () => {
				state.administrationTab = button.dataset.administrationTab
				if (state.administrationTab === 'branches') await loadBranchLogos()
				if (state.administrationTab === 'onboarding') await loadOnboarding()
				if (state.administrationTab === 'system') await loadSystemCheck()
				if (state.administrationTab === 'cockpit') await loadOperationsCockpit()
				if (state.administrationTab === 'backup') await loadBackups()
				if (state.administrationTab === 'reports') await loadReportingSummary()
				if (state.administrationTab === 'paperless') await loadPaperlessConfiguration()
				render()
			}),
		)
		root
			.querySelectorAll('.bp-add-contact')
			.forEach((button) => button.addEventListener('click', () => showContactForm(button.dataset.contactCategory, button.dataset.contactTarget)))
		bindMasterForm()
		bindOrderForm()
		caseGuidance.bindCaseGuidance()
		documentTemplatesModule.bindDocumentTemplates()
		bindCommercial()
		bindServiceSelection()
		bindOrderFormEntry()
		bindOrderFormAdmin()
		bindBranchLogos()
		bindSetupPackage()
		bindAccounting()
		bindArticleAdministration()
		bindIncomingInvoices()
		bindAssistantSettings()
		context.bindHelpFeedback?.()
		bindSystemCheck()
		context.bindAppUpdate?.()
		context.bindOperatingMode?.()
		bindBackupRestore()
		bindOnboarding()
		bindOperationsCockpit()
		bindPaperlessInbox()
		bindPaperlessSettings()
		bindReporting()
		bindCustomizing()
		bindMasterData()
		bindProcess()
		bindProcessAdmin()
		bindConfigurationAdministration()
		bindAssistant()
		bindHelp()
		root.querySelectorAll('[data-calendar-date]').forEach((button) =>
			button.addEventListener('click', () => {
				state.dashboardDate = button.dataset.calendarDate
				state.dashboardDateChosenOn = localDay()
				render()
			}),
		)
	}
	return { bind }
}
