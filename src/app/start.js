// 0.92.20: Start der App – Daten laden, Link auf Aufgabe/Fall öffnen, Arbeitsbereich wiederherstellen, Abgleich im Hintergrund (aus main.js).
import { installTableFieldLabels } from '../modules/a11y.js'
import { loadStartupData } from '../modules/startup.js'
import { restoreWorkspace } from '../modules/workspace.js'

export function createStart(context) {
	async function openDeepLinkedTask() {
		const { api, apiBase, loadProcess, loadRecordType, loadSideOrders, notifyError, notifyWarning, render, showRecordForm, state, urls } = context
		const params = new URLSearchParams(window.location.search)
		const caseId = Number(params.get('caseId') || 0)
		const taskId = Number(params.get('taskId') || 0)
		const taskUid = params.get('taskUid') || ''
		if (!caseId && !taskId && !taskUid) return context.openAppUpdateLink ? context.openAppUpdateLink(params) : false // 0.92.16: Link aus der Benachrichtigung „neue Version“
		try {
			if (caseId) {
				state.currentCase = await api(`${urls.cases}/${caseId}`)
				state.currentCaseId = caseId
				await Promise.all([
					api(`${apiBase}/cases/${caseId}/completeness`).then((result) => {
						state.caseCompleteness = result
					}),
					loadSideOrders(caseId),
				])
				state.assistantSidebar.caseId = caseId
				globalThis.localStorage?.setItem('bestatter-assistant-case-id', String(caseId))
				state.view = 'case-detail'
				state.caseTab = taskId || taskUid ? 'task' : params.get('tab') === 'notes' ? 'notes' : 'overview' // 0.91.0: Erwähnung öffnet „Notizen“
				await loadProcess(caseId)
				if (taskId || taskUid) await loadRecordType('task', caseId)
				else {
					// 0.93.1: Aufgaben des Falls für die Übersichtskachel laden; währenddessen „wird geladen …“ zeigen.
					const tasksLoad = loadRecordType('task', caseId).catch(() => null)
					render()
					await tasksLoad
				}
			} else {
				state.view = 'task'
			}
			render()
			const item = (state.records.task || []).find(
				(record) => (taskId > 0 && Number(record.id) === taskId) || (taskUid !== '' && record.data?.nextcloud?.uid === taskUid),
			)
			if (item) showRecordForm('task', item.caseId || caseId, item)
			else if (taskId || taskUid)
				notifyWarning(
					'Die verlinkte Aufgabe wurde in diesem Fall nicht gefunden. Bitte die Aufgaben aus Nextcloud aktualisieren oder den Eintrag erneut speichern.',
				)
			return true
		} catch (error) {
			notifyError(`Der Aufgabenlink konnte nicht vollständig geöffnet werden: ${error.message}`)
			return false
		}
	}
	/** Startet die App: Daten laden, verlinkte Aufgabe oder gemerkten Arbeitsbereich öffnen, Abgleich im Hintergrund. */
	function start() {
		const {
			api,
			apiBase,
			applyCatalog,
			caseGuidance,
			deregistrationUrl,
			esc,
			initializeAssistantCapture,
			loadAllCaseFiles,
			loadCaseFiles,
			loadCommercial,
			loadMasterDataTab,
			loadOperationsCockpit,
			loadPaperlessConfiguration,
			loadPaperlessInbox,
			loadProcess,
			loadProcessAdmin,
			loadRecordType,
			loadReportingSummary,
			loadSystemCheck,
			navigationModule,
			notifyWarning,
			recordUrl,
			refreshGroupwareSilently,
			render,
			root,
			schedulingUrl,
			state,
			urls,
		} = context
		Promise.all([
			api(urls.dashboard),
			api(`${apiBase}/dashboard/personal-day`),
			api(`${apiBase}/cases/search?status=ALL&branch=ALL&responsible=ALL&limit=25&offset=0&kind=${state.caseSearch.kind}`),
			loadRecordType('task'),
			loadRecordType('schedule'),
			api(recordUrl('contact')),
			loadStartupData({ api, apiBase, urls }),
		]) // 0.92.10: Kataloge gebündelt in /api/startup
			.then(async ([dashboard, personalDay, caseResult, , , contacts, start]) => {
				await context.loadCaseOptions?.() // 0.93.5: vor dem ersten Zeichnen, damit jede Aufgabe ihren Fall kennt
				const { team, helpAvailability } = start
				state.labels = start.labels
				state.documentKinds = start.documentKinds
				state.dashboard = dashboard
				state.personalDay = personalDay
				state.team = team
				state.cases = caseResult.items || []
				state.caseSearch = { ...state.caseSearch, ...caseResult }
				state.customizing = start.customizing.lists || []
				state.burialVariantRules = start.burialRules || []
				state.surchargeRules = start.surcharges || []
				Object.assign(state.help, { available: Boolean(helpAvailability?.available), chat: Boolean(helpAvailability?.chat) })
				state.records.contact = contacts
				applyCatalog(start.articles)
				state.branches = start.branches
				state.documentTemplates = start.documentTemplates
				state.documentTemplateOptions = start.documentTemplateOptions
				state.deregistrationTemplates = start.deregistrationTemplates
				state.invoiceSettings = start.invoiceSettings
				state.schedulePresets = start.schedulePresets
				state.scheduling = start.scheduling
				state.assistantConfiguration = start.assistantConfiguration
				state.appUpdate = start.appUpdate || null
				state.operatingMode = start.operatingMode || null
				state.onboarding = team?.isBestatterAdmin
					? await api(`${apiBase}/operations/onboarding`, { feedback: false }).catch(() => ({ ready: true, completed: false }))
					: { ready: true, completed: false } // 0.92.8: Ersteinrichtung nur für Bestatter-Administratoren abfragen (kein 403 und keine Warnung im Nextcloud-Protokoll bei jedem Seitenaufruf)
				initializeAssistantCapture()
				await caseGuidance.loadRoleStatus()
				if (!(await openDeepLinkedTask())) {
					await restoreWorkspace({
						state,
						urls,
						apiBase,
						api,
						loadMasterDataTab,
						loadRecordType,
						loadCaseFiles,
						loadAllCaseFiles,
						loadCommercial,
						loadSystemCheck,
						loadOperationsCockpit,
						loadReportingSummary,
						loadPaperlessInbox,
						loadPaperlessConfiguration,
						schedulingUrl,
						deregistrationUrl,
						notifyWarning,
						render,
					})
					if (state.view === 'case-detail' && state.currentCase)
						await Promise.all([loadProcess(state.currentCase.id), context.loadCaseKindData(state.currentCase.id)])
					if (state.view === 'customizing' && state.customizingTab === 'processes') await loadProcessAdmin().catch(() => {})
					if (state.view === 'task') await context.loadTaskScheduleActions?.().catch(() => {})
					render()
				}
				refreshGroupwareSilently().catch(() => {})
			})
			.catch((error) => {
				root.innerHTML = `<p class="bp-error">${esc(error.message)}</p>`
			})
		window.addEventListener('focus', () => {
			refreshGroupwareSilently().catch(() => {})
		})
		window.setInterval(() => {
			refreshGroupwareSilently().catch(() => {})
		}, 60000)
		navigationModule.installMediaListeners()
		installTableFieldLabels(root) // 0.92.10: Feldnamen in Tabellen für Screenreader
	}
	return { openDeepLinkedTask, start }
}
