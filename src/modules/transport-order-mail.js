import { mailTestNotice, mailTestResult } from './operating-mode.js'

/**
 * 0.92.29: Zusätzlicher, ausdrücklich bestätigter E-Mail-Versand des Transportauftrags.
 * Empfänger sind ausschließlich die im Termin eingeteilten Mitarbeitenden mit E-Mail-Adresse;
 * der Server prüft Auswahl, Inhalt und PDF-Fassung erneut.
 */
export function createTransportOrderMail(ctx) {
	const { root, apiBase, state, esc } = ctx
	const api = (...args) => ctx.api(...args)
	const notifyWarning = (message) => ctx.notifyWarning?.(message)

	async function open(scheduleId, caseIdOverride = 0) {
		const caseId = Number(caseIdOverride || state.currentCase?.id || state.caseId || 0)
		if (!caseId) { notifyWarning('Bitte den Fall öffnen, bevor der Transportauftrag per E-Mail versandt wird.'); return null }
		let preview
		try {
			preview = await api(`${apiBase}/cases/${caseId}/transport-mail/${Number(scheduleId)}/preview`, { feedback: false })
		} catch (error) {
			notifyWarning(error.message)
			return null
		}
		const requestKey = globalThis.crypto?.randomUUID?.()
		if (!requestKey) { notifyWarning('Dieser Browser kann keine sichere Versandkennung erzeugen.'); return null }
		const recipients = Array.isArray(preview.recipients) ? preview.recipients : []
		const missing = Array.isArray(preview.missingEmail) ? preview.missingEmail : []
		// 0.93.1: Der Hinweis auf fehlende E-Mail-Adressen erscheint nur einmal – als Liste der Betroffenen oder, wenn
		// keine Person zugeordnet ist, als allgemeiner Hinweis; der Versandgrund wiederholt ihn nicht.
		const recipientRows = recipients.length
			? recipients.map((person) => `<label class="bp-inline-check" data-transport-mail-recipient="${esc(person.uid)}"><input type="checkbox" name="recipientUid" value="${esc(person.uid)}" checked> ${esc(person.name)} · ${esc(person.email)}</label>`).join('')
			: (missing.length ? '' : '<p class="bp-warning">Keine eingeteilte Person ist mit einer E-Mail-Adresse eingeteilt.</p>')
		const missingRows = missing.length
			? `<p class="bp-warning" data-transport-mail-missing>Ohne E-Mail-Adresse: ${missing.map((person) => `${esc(person.name)} (${esc(person.reason || 'keine Adresse')})`).join(' · ')}</p>`
			: ''
		root.insertAdjacentHTML('beforeend', `<div class="bp-modal"><form id="transport-mail-form" class="bp-wide-modal">
			<div class="bp-panel-head"><div><p class="bp-eyebrow">Geschäfts-Postfach · Transportauftrag</p><h2>Transportauftrag per E-Mail an Fahrer senden</h2><p class="bp-muted">Fall ${esc(preview.caseNumber || '')} · ${esc(preview.scheduleTitle || 'Termin')}${preview.sender ? ` · Absender ${esc(preview.sender)}` : ''}</p></div></div>
			${mailTestNotice(preview, esc)}
			${!preview.enabled ? `<p class="bp-warning">${esc(preview.reason || 'Das Geschäfts-Postfach ist nicht verfügbar.')}</p>` : ''}
			<table class="bp-transport-mail-preview">
				<tbody>
					<tr><th>Termin</th><td>${esc(preview.scheduleDate || '')}</td></tr>
					<tr><th>Abholort</th><td>${esc(preview.location || '')}</td></tr>
					<tr><th>Zielort</th><td>${esc(preview.destination || '')}</td></tr>
				</tbody>
			</table>
			<fieldset class="bp-transport-mail-recipients"><legend>Empfänger – nur eingeteilte Mitarbeitende</legend>${recipientRows}${missingRows}</fieldset>
			<label>Betreff<input name="subject" readonly value="${esc(preview.subject || '')}"></label>
			<label>Text<textarea name="body" rows="5" readonly>${esc(preview.body || '')}</textarea></label>
			<p class="bp-record-case-context" data-transport-mail-attachment>Anlage: ${esc(preview.fileName || 'Transportauftrag')} (PDF, ${Math.max(1, Math.ceil(Number(preview.fileSize || 0) / 1024))} KB). Nur diese PDF wird angehängt.</p>
			<label class="bp-inline-check"><input type="checkbox" name="confirmed" required> Empfänger, Betreff, Text und Anlage habe ich geprüft.</label>
			<p class="bp-muted">„Vom Mailserver angenommen“ ist kein Zustellnachweis. Das PDF bleibt für den Kalender im Termin verlinkt; Papier bleibt Grundlage des Übernahmeprotokolls.</p>
			<p class="bp-save-state" aria-live="polite"></p>
			${!preview.sendEnabled && recipients.length && preview.sendReason ? `<p class="bp-warning" data-transport-mail-blocked>${esc(preview.sendReason)}</p>` : ''}
			<div class="bp-modal-actions"><button type="button" class="bp-secondary" data-close-modal>Abbrechen</button><button class="bp-primary" ${preview.sendEnabled ? '' : 'disabled'}>Jetzt senden</button></div>
		</form></div>`)
		const modal = [...root.querySelectorAll('.bp-modal')].pop()
		const form = modal.querySelector('form')
		modal.querySelectorAll('[data-close-modal]').forEach((button) => { button.onclick = () => modal.remove() })
		form.onsubmit = async (event) => {
			event.preventDefault()
			const status = form.querySelector('.bp-save-state')
			const button = form.querySelector('button.bp-primary')
			const selected = [...form.querySelectorAll('[name="recipientUid"]:checked')].map((input) => input.value)
			if (!selected.length) { status.textContent = 'Bitte mindestens eine eingeteilte Person mit E-Mail-Adresse auswählen.'; status.dataset.state = 'error'; return }
			button.disabled = true
			status.textContent = 'Wird gesendet …'; status.dataset.state = 'saving'
			const mail = {
				requestKey,
				recipientUids: selected,
				fileSha256: preview.fileSha256,
				confirmed: Boolean(form.elements.confirmed?.checked),
			}
			try {
				const result = await api(`${apiBase}/cases/${caseId}/transport-mail/${Number(scheduleId)}/send`, { method: 'POST', body: new URLSearchParams({ mail: JSON.stringify(mail) }) })
				if (result?.schedule) {
					const local = (state.records.schedule || []).find((entry) => Number(entry.id) === Number(scheduleId))
					if (local) Object.assign(local, result.schedule)
					else state.records.schedule = [...(state.records.schedule || []), result.schedule]
				}
				// 0.93.1: Ein dahinter offener Termindialog (z. B. nach dem Erzeugen) bleibt beim Neuzeichnen erhalten.
				const otherModals = [...root.querySelectorAll('.bp-modal')].filter((entry) => entry !== modal)
				otherModals.forEach((entry) => entry.remove())
				modal.remove()
				try { ctx.render?.() } finally { otherModals.forEach((entry) => root.appendChild(entry)) }
				ctx.notifySuccess?.(`Transportauftrag an ${(result?.recipients || []).map((person) => person.name).filter(Boolean).join(', ') || 'die eingeteilten Mitarbeitenden'} gesendet.${mailTestResult(result)}`)
				return result
			} catch (error) {
				status.textContent = error.message
				status.dataset.state = 'error'
				button.disabled = false
				return null
			}
		}
		return modal
	}

	return { open }
}
