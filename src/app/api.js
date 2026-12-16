/* global OC */
// 0.92.20: Zugriff auf die App-API (aus main.js): Anfragen mit Ladeanzeige und Rückmeldung, Herunterladen, Dateien der Fallakte.
import { OUTDATED_MESSAGE, checkResponseVersion } from '../modules/version-guard.js'

export function createApi(context) {
	const { state, ui, caseFilesUrl, allCaseFilesUrl } = context
	const { notifySuccess, beginLoading } = ui
	const download = (url, filename, options = {}) => ui.download(url, filename, OC.requestToken, options)
	async function api(url, options = {}) {
		const { feedback = true, loadingLabel = 'Wird verarbeitet …', ...requestOptions } = options
		// 0.79.0: loadingLabel: false = Hintergrundabfrage ohne Ladeüberlagerung (z. B. Status der Texterkennung).
		const method = String(requestOptions.method || 'GET').toUpperCase()
		// 0.92.21: Nach einem Update keine Änderungen mehr aus der veralteten Seite senden (version-guard.js)
		if (state.outdatedVersion && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw Object.assign(new Error(OUTDATED_MESSAGE), { status: 409 })
		const endLoading = loadingLabel === false ? () => {} : beginLoading(loadingLabel)
		try {
			const response = await fetch(url, {
				credentials: 'same-origin',
				headers: { requesttoken: OC.requestToken, ...(requestOptions.headers || {}) },
				...requestOptions,
			})
			if (checkResponseVersion(response, context.appVersion, context.root, { esc: context.esc }))
				state.outdatedVersion = { server: response.headers.get('X-Bestatter-Version'), page: context.appVersion }
			const text = await response.text()
			let data = {}
			try {
				data = text ? JSON.parse(text) : {}
			} catch (_) {
				const plain = text
					.replace(/<[^>]+>/g, ' ')
					.replace(/\s+/g, ' ')
					.trim()
				const requestId = plain.match(/Request ID:\s*([A-Za-z0-9_-]+)/i)?.[1]
				throw new Error(
					response.ok
						? plain || 'Ungültige Antwort der Nextcloud-App.'
						: `Serverfehler (HTTP ${response.status})${requestId ? ` · Request-ID ${requestId}` : ''}.`,
				)
			}
			if (!response.ok) throw Object.assign(new Error(data.message || 'Die Anfrage konnte nicht verarbeitet werden.'), { status: response.status })
			if (feedback !== false && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
				notifySuccess(typeof feedback === 'string' ? feedback : method === 'DELETE' ? 'Eintrag wurde gelöscht.' : 'Änderungen wurden gespeichert.')
			}
			return data
		} finally {
			endLoading()
		}
	}
	async function loadCaseFiles(caseId = state.currentCase?.id || 0) {
		if (!caseId) return state.caseFiles
		state.caseFiles = await api(caseFilesUrl(caseId))
		return state.caseFiles
	}
	async function loadAllCaseFiles() {
		state.allCaseFiles = (await api(allCaseFilesUrl())).files || []
		return state.allCaseFiles
	}
	async function uploadCaseFile(file, subfolder = '', documentType = 'Sonstiges', documentKind = '') {
		const body = new FormData()
		body.append('file', file)
		body.append('subfolder', subfolder)
		body.append('documentType', documentType)
		if (documentKind) body.append('documentKind', documentKind)
		return api(caseFilesUrl(state.currentCase.id), { method: 'POST', body })
	}
	return { api, download, loadCaseFiles, loadAllCaseFiles, uploadCaseFile }
}
