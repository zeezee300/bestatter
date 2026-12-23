import { formatRecordDate } from './local-date.js'

/** 0.92.27: Übersicht des Falls, zu dem eine Aufgabe gehört – gebündelt, nie je Aufgabe abgefragt. */
export function processForTask(task, state) {
	const caseId = Number(task?.caseId || 0)
	if (!caseId) return null
	if (state?.view === 'case-detail' && Number(state?.currentCase?.id) === caseId && Number(state?.process?.caseId) === caseId) return state.process
	const cached = state?.taskProcess?.[caseId]
	return cached && Number(cached.caseId) === caseId ? cached : null
}

/** Passender Ablaufschritt einer Aufgabe aus der bereits geladenen Ablaufübersicht. */
export function processViewForTask(task, state) {
	const overview = processForTask(task, state)
	if (!overview || !Array.isArray(overview.phases)) return null
	const runId = Number(task?.data?.processRunId || 0)
	const recordId = Number(task?.id || 0)
	for (const phase of overview.phases) {
		for (const view of phase.steps || []) {
			if ((runId && Number(view.runId) === runId) || (recordId && Number(view.recordId) === recordId)) return view
		}
	}
	// nextSteps enthält nur offene Schritte; für abgeschlossene Aufgaben genügt die Phasenliste.
	return null
}

function linkedSchedule(task, schedules) {
	return (schedules || []).find((entry) => Number(entry.data?.link?.parentRecordId || 0) === Number(task?.id || -1) && entry.status !== 'ABGESAGT') || null
}

/**
 * Terminaktion und vorhandener Termin für eine Aufgabe.
 * Bevorzugt die in der Ablaufübersicht bereits angereicherten Aktionen (existingSchedule),
 * ergänzt sie um einen direkt mit der Aufgabe verknüpften Termin.
 */
export function taskScheduleInfo(task, state) {
	if (!task || String(task.status || '').toUpperCase() === 'ERLEDIGT') return null
	const view = processViewForTask(task, state)
	if (!view) return null
	const actions = (view.actions || []).filter((action) => action.type === 'SCHEDULE' && (action.openForm || action.schedulePresetKey))
	if (!actions.length) return null
	const action = actions.find((entry) => !entry.executed) || actions[0]
	const existing = action.existingSchedule || linkedSchedule(task, state?.records?.schedule || [])
	return { view, action, existing }
}

export function taskScheduleControlHtml(task, state, esc) {
	const info = taskScheduleInfo(task, state)
	if (!info) return ''
	if (info.existing) {
		const date = info.existing.date || info.existing.displayDate || ''
		return `<button type="button" class="bp-link-button bp-task-schedule-link" data-record-id="${Number(info.existing.id)}" data-record-type="schedule">Termin am ${esc(formatRecordDate(date))}</button>`
	}
	return `<button type="button" class="bp-secondary bp-task-schedule-action" data-task-schedule-action="${Number(task.id)}" title="Termin aus dem Ablaufschritt anlegen">Termin anlegen</button>`
}
