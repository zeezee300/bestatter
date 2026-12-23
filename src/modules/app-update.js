// 0.92.16 (OP-084): Meldung neuer App-Versionen (ohne Nextcloud App Store).
// Die App fragt einmal täglich eine signierte Versionsdatei ab (Server, AppUpdateCheckJob). Hier wird das Ergebnis
// angezeigt – nur für die Bestatter-Administration:
// - Hinweisleiste in „Mein Arbeitstag“ (für 7 Tage ausblendbar, bei Sicherheitsupdates nicht),
// - Hinweis neben der Versionsnummer in Administration,
// - Abschnitt „App-Aktualisierung“ in der Systemprüfung (Jetzt prüfen, Ein/Aus, Anleitung zum Einspielen, Verlauf).
// Eingespielt wird nicht aus dem Browser, sondern auf dem Server mit bin/bestatter-update.sh --latest.

const SNOOZE_KEY = 'bestatter-app-update-snooze'
/** Kurztext als Satz (Punkt am Ende), damit der folgende Hinweis nicht anklebt. */
const sentence = (text) => { const value = String(text || '').trim(); return value && !/[.!?…]$/.test(value) ? `${value}.` : value }
const SNOOZE_DAYS = 7

/** Kurzfassung für Hinweisleiste und Abzeichen; null, wenn nichts zu melden ist. */
export function updateNoticeState(status) {
	if (!status?.enabled || !status.available || !status.latest?.version) return null
	return {
		version: status.latest.version,
		installed: status.installedVersion || '',
		security: Boolean(status.security),
		compatible: status.compatible !== false,
		note: status.compatibilityNote || '',
		summary: sentence(status.latest.summary),
		changes: status.latest.changes || '',
	}
}

/** Ist die Hinweisleiste für diese Version ausgeblendet? Sicherheitsupdates lassen sich nicht ausblenden. */
export function noticeSnoozed(notice, stored, now = Date.now()) {
	if (!notice || notice.security || !stored) return false
	const [version, until] = String(stored).split('|')
	return version === notice.version && Number(until) > now
}

/** Befehle für den Server-Betreuer (Probelauf, dann Ausführung). */
export function updateCommands() {
	return [
		'# im Ordner der installierten App (custom_apps/bestatter) bzw. eines entpackten Pakets:',
		'sudo bash bin/bestatter-update.sh --latest              # Probelauf: lädt, prüft Signatur und Prüfsumme',
		'sudo bash bin/bestatter-update.sh --latest --execute    # Update einspielen',
		'# Nextcloud in Docker: zusätzlich --docker <Container>',
	].join('\n')
}

export function createAppUpdateModule(ctx) {
	const { state, root, api, esc } = ctx
	const isAdmin = () => Boolean(state.team?.isBestatterAdmin)
	const readSnooze = () => { try { return globalThis.localStorage?.getItem(SNOOZE_KEY) || '' } catch { return '' } }
	const when = (value) => value ? new Date(value).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'noch nie'

	async function loadAppUpdate() {
		if (!isAdmin()) return null
		state.appUpdate = await api(`${ctx.apiBase}/app-update`, { feedback: false }).catch(() => state.appUpdate || null)
		return state.appUpdate
	}

	/** „Mein Arbeitstag“, nur für Administratoren. */
	function appUpdateNotice() {
		if (!isAdmin()) return ''
		const notice = updateNoticeState(state.appUpdate)
		if (!notice || noticeSnoozed(notice, readSnooze())) return ''
		return `<aside class="bp-warning bp-app-update-notice ${notice.security ? 'bp-app-update-security' : ''}" role="note"><div><b>${notice.security ? 'Sicherheitsupdate: ' : ''}Bestatter ${esc(notice.version)} ist verfügbar</b> (installiert ${esc(notice.installed)}).${notice.summary ? ` ${esc(notice.summary)}` : ''}${notice.compatible ? '' : ` <b>${esc(notice.note)}</b>`} Eingespielt wird auf dem Server – die App aktualisiert sich nicht selbst.</div><div class="bp-row-actions"><button type="button" class="bp-secondary" data-open-app-update>Details und Anleitung</button>${notice.changes ? `<a class="bp-secondary bp-link-as-button" href="${esc(notice.changes)}" target="_blank" rel="noopener noreferrer">Änderungen ansehen</a>` : ''}${notice.security ? '' : `<button type="button" class="bp-secondary" data-snooze-app-update="${esc(notice.version)}">7 Tage ausblenden</button>`}</div></aside>`
	}

	/** Neben der Versionsnummer in Administration. */
	function appUpdateBadge() {
		const notice = isAdmin() ? updateNoticeState(state.appUpdate) : null
		return notice ? `<button type="button" class="bp-version-badge bp-update-badge ${notice.security ? 'bp-app-update-security' : ''}" data-open-app-update title="Neue Version verfügbar">${notice.security ? 'Sicherheitsupdate' : 'Update'} ${esc(notice.version)}</button>` : ''
	}

	/** Abschnitt in Administration → Systemprüfung. */
	function appUpdateSection() {
		if (!isAdmin()) return ''
		const status = state.appUpdate
		if (!status) return '<section class="bp-panel" id="app-update"><h3>App-Aktualisierung</h3><p class="bp-muted">Der Stand der Prüfung auf neue Versionen konnte nicht geladen werden.</p></section>'
		const notice = updateNoticeState(status)
		const latest = status.latest
		const configured = Number(status.keys || 0) > 0
		const result = !configured ? '<p class="bp-muted">Dieses Paket enthält keinen Schlüssel zur Prüfung der Versionsdatei; die Meldung neuer Versionen ist darin nicht eingerichtet. Pakete von der Release-Seite enthalten ihn.</p>'
			: !status.enabled ? '<p class="bp-muted">Die tägliche Prüfung ist ausgeschaltet.</p>'
			: notice ? `<p class="bp-warning ${notice.security ? 'bp-app-update-security' : ''}"><b>${notice.security ? 'Sicherheitsupdate: ' : ''}Version ${esc(notice.version)} ist verfügbar.</b>${latest.date ? ` Veröffentlicht am ${esc(new Date(latest.date).toLocaleDateString('de-DE'))}.` : ''}${notice.summary ? ` ${esc(notice.summary)}` : ''}${notice.compatible ? '' : ` <b>${esc(notice.note)}</b>`}</p>`
				: status.error ? `<p class="bp-warning">Letzte Prüfung nicht erfolgreich: ${esc(status.error)}</p>`
					// 0.93.2: Ist die installierte Version neuer als die veröffentlichte, nicht „neueste veröffentlichte Version“ behaupten.
					: latest && status.installedNewer ? `<p><span class="bp-status ready">Aktuell</span> Installiert ist eine neuere Version als die zuletzt veröffentlichte (installiert: ${esc(status.installedVersion)}, zuletzt veröffentlicht: ${esc(latest.version)}).</p>`
					: latest ? `<p><span class="bp-status ready">Aktuell</span> Installiert ist die neueste veröffentlichte Version ${esc(status.installedVersion)}.</p>` : '<p class="bp-muted">Noch nicht geprüft.</p>'
		const history = (status.history || []).map((entry) => `<li>${esc(entry.from || '?')} → ${esc(entry.to || '?')} am ${esc(when(entry.at))} (${esc(entry.overall === 'OK' ? 'in Ordnung' : entry.overall === 'WARN' ? 'mit Hinweisen' : 'mit Fehlern')})</li>`).join('')
		return `<section class="bp-panel" id="app-update"><div class="bp-panel-head"><div><h3>App-Aktualisierung</h3><p class="bp-muted">Installiert: <b>${esc(status.installedVersion)}</b> · zuletzt veröffentlicht: <b>${esc(latest?.version || '–')}</b> · zuletzt geprüft: ${esc(when(status.checkedAt))}</p></div><div class="bp-row-actions">${status.enabled && configured ? '<button type="button" class="bp-secondary" id="app-update-check">Jetzt prüfen</button>' : ''}${latest?.changes ? `<a class="bp-secondary bp-link-as-button" href="${esc(latest.changes)}" target="_blank" rel="noopener noreferrer">Änderungen ansehen</a>` : ''}</div></div>
		${result}
		${notice ? `<details class="bp-system-details" open><summary>So wird das Update eingespielt</summary><p>Die App aktualisiert sich nicht selbst aus dem Browser. Der Server-Betreuer spielt das Update mit dem Update-Skript ein; es lädt das Paket, prüft Signatur und Prüfsumme, legt eine Sicherung an und prüft das Ergebnis. Bei Betreuung durch Ihren Dienstleister (Betriebsvertrag) übernimmt er das.</p><pre class="bp-code">${esc(updateCommands())}</pre></details>` : ''}
		<label class="bp-inline-check"><input type="checkbox" id="app-update-enabled" ${status.enabled ? 'checked' : ''}> Einmal täglich nach neuen Versionen suchen und die Bestatter-Administration benachrichtigen</label>
		<p class="bp-muted">Übertragen wird nur die Abfrage selbst an ${esc(new URL(status.url).host)} – keine Version, keine Kunden- oder Falldaten. Die Versionsdatei gilt nur mit gültiger Signatur.</p>
		${history ? `<details class="bp-system-details"><summary>Zuletzt eingespielte Updates</summary><ul>${history}</ul></details>` : ''}</section>`
	}

	async function openAppUpdate() {
		state.view = 'administration'; state.administrationTab = 'system'
		if (ctx.loadSystemCheck) await ctx.loadSystemCheck().catch(() => {})
		ctx.render()
		requestAnimationFrame(() => root.querySelector('#app-update')?.scrollIntoView({ block: 'start' }))
	}

	/** Link aus der Nextcloud-Benachrichtigung (?open=app-update). */
	async function openAppUpdateLink(params) {
		if (params?.get('open') !== 'app-update' || !isAdmin()) return false
		await openAppUpdate()
		return true
	}

	function bindAppUpdate() {
		root.querySelectorAll('[data-open-app-update]').forEach((button) => button.addEventListener('click', () => { openAppUpdate().catch((error) => ctx.notifyError(error.message)) }))
		root.querySelectorAll('[data-snooze-app-update]').forEach((button) => button.addEventListener('click', () => {
			try { globalThis.localStorage?.setItem(SNOOZE_KEY, `${button.dataset.snoozeAppUpdate}|${Date.now() + SNOOZE_DAYS * 86400000}`) } catch { /* nur für diese Sitzung */ }
			button.closest('.bp-app-update-notice')?.remove()
		}))
		document.getElementById('app-update-check')?.addEventListener('click', async () => {
			try {
				state.appUpdate = await api(`${ctx.apiBase}/app-update/check`, { method: 'POST', feedback: false, loadingLabel: 'Prüfe auf neue Versionen …' })
				const notice = updateNoticeState(state.appUpdate)
				if (state.appUpdate?.error) ctx.notifyWarning(`Prüfung nicht erfolgreich: ${state.appUpdate.error}`)
				else ctx.notifySuccess(notice ? `Version ${notice.version} ist verfügbar.` : 'Die installierte Version ist aktuell.')
				ctx.render()
			} catch (error) { ctx.notifyError(error.message) }
		})
		document.getElementById('app-update-enabled')?.addEventListener('change', async (event) => {
			try {
				state.appUpdate = await api(`${ctx.apiBase}/app-update/settings`, { method: 'PUT', feedback: false, body: new URLSearchParams({ enabled: event.target.checked ? '1' : '0' }) })
				ctx.notifySuccess(state.appUpdate.enabled ? 'Die tägliche Prüfung auf neue Versionen ist eingeschaltet.' : 'Die Prüfung auf neue Versionen ist ausgeschaltet.')
				ctx.render()
			} catch (error) { event.target.checked = !event.target.checked; ctx.notifyError(error.message) }
		})
	}

	return { loadAppUpdate, appUpdateNotice, appUpdateBadge, appUpdateSection, openAppUpdateLink, bindAppUpdate }
}
