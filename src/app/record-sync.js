// 0.92.20: Laden von Aufgaben, Terminen und Nebenaufträgen sowie Abgleich mit Nextcloud im Hintergrund (aus main.js).
import { groupwareSyncChanged, recordSinceDate } from '../modules/startup.js'

export function createRecordSync(context) {
	const recordsLoadedAt = {}
	async function loadRecordType(type, caseId = 0) {
		const { api, recordUrl, state } = context // 0.92.10: recordsLoadedAt – die Hintergrund-Synchronisation lädt eine gerade geladene Liste ohne Änderungen nicht erneut
		const since = !caseId && ['task', 'schedule'].includes(type) && !state.recordHistory[type] ? recordSinceDate() : '' // 0.92.10: ältere abgeschlossene Einträge erst auf Knopfdruck
		state.records[type] = await api(`${recordUrl(type)}${caseId ? `?caseId=${caseId}` : since ? `?since=${since}` : ''}`)
		recordsLoadedAt[`${type}:${Number(caseId) || 0}`] = Date.now()
	}
	async function loadSideOrders(caseId = 0) {
		const { api, sideOrdersUrl, state } = context
		state.sideOrders = caseId ? await api(sideOrdersUrl(caseId), { feedback: false }) : []
	}
	async function syncGroupware(type) {
		const { api, apiBase, notifyError, notifySuccess, notifyWarning, render, state } = context
		try {
			const result = await api(`${apiBase}/groupware/sync?type=${encodeURIComponent(type)}`, {
				method: 'POST',
				feedback: false,
				loadingLabel: 'Nextcloud-Daten werden synchronisiert …',
			})
			if (result.errors?.length) notifyWarning(`Synchronisation teilweise fehlgeschlagen: ${result.errors.join(' · ')}`)
			else if (Number(result.removedLocalMirrors || 0) > 0)
				notifyWarning(
					`${result.removedLocalMirrors} irrtümlich übernommene Einträge aus ausgeschlossenen Kalendern wurden nur aus der Bestatter-App entfernt. Die Nextcloud-Kalendereinträge bleiben unverändert.`,
				)
			else
				notifySuccess(
					`Synchronisation mit Nextcloud wurde abgeschlossen.${Number(result.ignored || 0) > 0 ? ` ${result.ignored} fremde Einträge wurden ignoriert.` : ''}`,
				)
		} catch (error) {
			notifyError(error.message)
		}
		await loadRecordType(type, state.view === 'case-detail' ? state.currentCase.id : 0)
		render()
	}
	let backgroundSyncInFlight = false
	async function refreshGroupwareSilently() {
		const { api, apiBase, render, root, state } = context
		if (
			backgroundSyncInFlight ||
			state.view === 'customizing' ||
			state.view === 'master-data' ||
			root.querySelector('.bp-modal, [data-order-signature], form:focus-within, .is-dirty')
		)
			return // 0.89.1: nie während der Unterschrift am Tablet
		backgroundSyncInFlight = true
		try {
			const results = await Promise.allSettled([
				api(`${apiBase}/groupware/sync?type=task`, { method: 'POST', feedback: false }),
				api(`${apiBase}/groupware/sync?type=schedule`, { method: 'POST', feedback: false }),
			])
			const activeCaseId = state.view === 'case-detail' ? Number(state.currentCase?.id || 0) : 0
			// 0.92.10: nichts Neues und Listen gerade erst geladen (z. B. direkt nach dem Start)
			const freshlyLoaded = ['task', 'schedule'].every((type) => Date.now() - (recordsLoadedAt[`${type}:${activeCaseId}`] || 0) < 45000)
			if (!groupwareSyncChanged(results) && freshlyLoaded) return
			await Promise.all([loadRecordType('task', activeCaseId), loadRecordType('schedule', activeCaseId)])
			state.personalDay = await api(`${apiBase}/dashboard/personal-day`, { feedback: false })
			// Eine während der Synchronisation begonnene Eingabe darf nicht durch
			// den abschließenden Neuaufbau der Ansicht verloren gehen.
			if (root.querySelector('.bp-modal, [data-order-signature], form:focus-within, .is-dirty')) return
			render()
		} finally {
			backgroundSyncInFlight = false
		}
	}
	return { loadRecordType, loadSideOrders, syncGroupware, refreshGroupwareSilently }
}
