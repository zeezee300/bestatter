const STORAGE_KEY = 'bestatter:workspace:v1'
const ALLOWED_VIEWS = new Set(['dashboard', 'capture', 'cases', 'orders', 'precare', 'case-detail', 'task', 'schedule', 'document', 'inbox', 'master-data', 'customizing', 'administration'])

export function readWorkspace() {
	let value = {}
	try { value = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) || '{}') || {} } catch (_) { value = {} }
	return { ...value, view: ALLOWED_VIEWS.has(value.view) ? value.view : 'dashboard' }
}

export function rememberWorkspace(state) {
	if (state.newCase) return
	try {
		globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify({
			view: state.view, caseId: Number(state.currentCase?.id || state.currentCaseId || 0),
			caseTab: state.caseTab, masterTab: state.masterTab, customizingTab: state.customizingTab, masterDataTab: state.masterDataTab,
			administrationTab: state.administrationTab, dashboardDate: state.dashboardDate, dashboardDateChosenOn: state.dashboardDateChosenOn || '',
		}))
	} catch (_) {}
}

export async function restoreWorkspace(ctx) {
	const { state, urls, apiBase, api, loadRecordType, loadCaseFiles, loadAllCaseFiles, loadCommercial, loadSystemCheck, loadOperationsCockpit, loadReportingSummary, loadPaperlessInbox, loadPaperlessConfiguration, schedulingUrl, deregistrationUrl, notifyWarning, render } = ctx
	try {
		if (state.view === 'case-detail') {
			if (!state.currentCaseId) { state.view = 'cases'; return }
			state.currentCase = await api(`${urls.cases}/${state.currentCaseId}`, { feedback: false })
			state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCaseId}/completeness`, { feedback: false })
			state.assistantSidebar.caseId = state.currentCaseId
			// 0.93.1: Aufgaben des Falls laden; im Übersicht-Reiter währenddessen mit Ladezustand zeichnen.
			const tasksLoad = state.caseTab === 'task'
				? loadRecordType('task', state.currentCaseId)
				: loadRecordType('task', state.currentCaseId).catch(() => null)
			if (state.caseTab === 'overview') render?.()
			if (['schedule', 'document', 'history'].includes(state.caseTab)) await loadRecordType(state.caseTab === 'history' ? 'activity' : state.caseTab, state.currentCaseId)
			if (state.caseTab === 'document') await Promise.all([
				loadCaseFiles(state.currentCaseId),
				api(`${apiBase}/cases/${state.currentCaseId}/business-mail/availability`, { feedback: false }).then((result) => { state.businessMailAvailability = result }),
				api(`${apiBase}/cases/${state.currentCaseId}/business-mail`, { feedback: false }).then((result) => { state.businessMailHistory = result; state.businessMailCaseId = Number(state.currentCaseId) }),
			])
			if (state.caseTab === 'contact') await Promise.all([loadRecordType('contact'), loadRecordType('case_contact', state.currentCaseId)])
			if (state.caseTab === 'deregistration') await Promise.all([loadRecordType('contact'), loadRecordType('document', state.currentCaseId), loadCaseFiles(state.currentCaseId), api(deregistrationUrl(state.currentCaseId), { feedback: false }).then((items) => { state.records.deregistration = items }), api(`${apiBase}/cases/${state.currentCaseId}/business-mail/availability`, { feedback: false }).then((result) => { state.businessMailAvailability = result }), api(`${apiBase}/cases/${state.currentCaseId}/deregistrations/mail`, { feedback: false }).then((items) => { state.deregistrationMailHistory = items; state.deregistrationMailCaseId = Number(state.currentCaseId) })])
			if (['order', 'services', 'finances'].includes(state.caseTab)) await loadCommercial()
			await tasksLoad
		}
		if (state.view === 'document') await loadAllCaseFiles()
		if (state.view === 'inbox') await loadPaperlessInbox()
		// 0.92.0: Stammdaten lädt der Reiter selbst nach (Ressourcen, Niederlassungen, Leistungen, Wertelisten, Marker).
		if (state.view === 'master-data' && ctx.loadMasterDataTab) await ctx.loadMasterDataTab(state.masterDataTab)
		if (state.view === 'customizing') {
			if (state.customizingTab === 'scheduling') [state.schedulingAdmin, state.scheduling] = await Promise.all([api(`${schedulingUrl()}?all=1`, { feedback: false }), api(schedulingUrl(), { feedback: false })])
		}
		if (state.view === 'administration' && state.administrationTab === 'system') await loadSystemCheck()
		if (state.view === 'administration' && state.administrationTab === 'cockpit') await loadOperationsCockpit()
		if (state.view === 'administration' && state.administrationTab === 'reports') await loadReportingSummary()
		if (state.view === 'administration' && state.administrationTab === 'paperless') await loadPaperlessConfiguration()
	} catch (error) {
		state.currentCase = null; state.currentCaseId = 0; state.view = 'cases'
		notifyWarning(`Der zuletzt geöffnete Arbeitsbereich konnte nicht vollständig wiederhergestellt werden: ${error.message}`)
	}
}
