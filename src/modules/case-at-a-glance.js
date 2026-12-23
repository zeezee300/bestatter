/**
 * 0.92.18: Übersicht der Fallakte – „Fall auf einen Blick“ (Verstorbene, Auftraggeber, Beisetzung) und offene Aufgaben in Kurzform.
 * Liest nur Daten, die im Browser schon vorliegen (Stammdaten, Termine, Aufgaben); keine eigene Schnittstelle.
 */
import { taskScheduleControlHtml } from './task-schedule.js' // 0.92.27: direkte Terminaktion an der Aufgabe

/** Termine je Art wie DocumentService::selectSchedules: nächster ab heute, sonst letzter; abgesagte zählen nicht. */
export const SCHEDULE_KINDS = [
	['trauerfeier', 'Trauerfeier', ['TRAUERFEIER_1', 'TRAUERFEIER_2'], ['trauerfeier']],
	['einaescherung', 'Einäscherung', ['EINAESCHERUNG'], ['einäscherung', 'einaescherung', 'kremation', 'krematorium']],
	['beisetzung', 'Beisetzung', ['BEISETZUNG'], ['beisetzung']],
]

export function selectSchedules(records = [], today = new Date()) {
	const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
	const sorted = records.filter((item) => String(item.status || '').toUpperCase() !== 'ABGESAGT' && !Number.isNaN(new Date(item.date || 'x').getTime()))
		.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))
	const selected = {}
	for (const [kind, , presets, words] of SCHEDULE_KINDS) {
		let upcoming = null; let past = null
		for (const item of sorted) {
			const preset = String(item.data?.schedulePresetKey || item.data?.scheduleTypeKey || '').toUpperCase()
			const text = `${item.data?.appointmentCategory || ''} ${item.title || ''}`.toLocaleLowerCase('de-DE')
			if (!(preset ? presets.includes(preset) : words.some((word) => text.includes(word)))) continue
			if (new Date(item.date) >= start) upcoming ??= item
			else past = item
		}
		if (upcoming || past) selected[kind] = upcoming || past
	}
	return selected
}

/** Alter in Jahren aus Geburts- und Sterbedatum (ISO), sonst null. */
export function ageAtDeath(birth = '', death = '') {
	const b = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birth)); const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(death))
	if (!b || !d) return null
	let age = Number(d[1]) - Number(b[1])
	if (Number(d[2]) < Number(b[2]) || (Number(d[2]) === Number(b[2]) && Number(d[3]) < Number(b[3]))) age -= 1
	return age >= 0 && age < 130 ? age : null
}

export function germanDate(value = '') {
	const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(value))
	if (!match) return String(value || '')
	return `${match[3]}.${match[2]}.${match[1]}${match[4] ? `, ${match[4]}:${match[5]}` : ''}`
}

/** Offene Aufgaben des Falls: überfällige zuerst, dann nach Fälligkeit, ohne Datum zuletzt. */
export function openTasks(tasks = [], caseId = 0) {
	return tasks.filter((item) => Number(item.caseId) === Number(caseId) && item.status !== 'ERLEDIGT')
		.slice().sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')))
}

export function dueLabel(value = '', today = new Date()) {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value))
	if (!match) return { text: 'ohne Datum', overdue: false }
	const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
	const diff = Math.round((day - start) / 86400000)
	if (diff < 0) return { text: 'überfällig', overdue: true }
	if (diff === 0) return { text: 'heute', overdue: false }
	if (diff === 1) return { text: 'morgen', overdue: false }
	return { text: germanDate(value).slice(0, 10), overdue: false }
}

/** Fehlende Angaben je Karte (für das „!“). 0.92.24: options.variantOpen – die gewählte Bestattungsvariante hat noch Unterauswahlen. */
export function missingFacts(data = {}, schedules = {}, options = {}) {
	const has = (key) => String(data[key] ?? '').trim() !== ''
	const deceased = []
	if (!has('date_of_birth')) deceased.push('Geburtsdatum')
	if (!has('birth_place')) deceased.push('Geburtsort')
	if (!has('date_of_death') && !has('death_time_from')) deceased.push('Sterbedatum')
	if (!has('place_of_death')) deceased.push('Sterbeort')
	if (!has('registry_office')) deceased.push('Standesamt')
	if (!has('gender')) deceased.push('Geschlecht')
	if (!has('last_residence') && !has('last_residence_city')) deceased.push('Letzter Wohnsitz')
	const client = []
	if (!has('order_client_name') && !has('order_client_company')) client.push('Name')
	if (!has('order_client_phone') && !has('order_client_mobile') && !has('order_client_email')) client.push('Telefon oder E-Mail')
	if (!has('order_client_street') && !has('order_client_postal_city')) client.push('Anschrift')
	const burial = []
	if (!has('burial_variant_code') && !has('funeral_type')) burial.push('Bestattungsart')
	else if (options.variantOpen) burial.push('Unterauswahl der Bestattungsart')
	if (!has('cemetery_contact') && !has('crematorium_contact')) burial.push('Friedhof bzw. Krematorium')
	if (!schedules.beisetzung) burial.push('Beisetzungstermin')
	return { deceased, client, burial }
}

export function createCaseAtAGlance(ctx) {
	const { state } = ctx
	const esc = (...args) => ctx.esc(...args)

	/** 0.92.24: Hat die gewählte Bestattungsvariante noch Unterauswahlen (z. B. „Feuerbestattung“ ohne Beisetzungsart)? */
	const variantHasChildren = (code) => {
		if (!code) return false
		const walk = (items) => { for (const item of items || []) { if (item.value === code) return (item.children || []).length > 0; const found = walk(item.children); if (found !== null) return found } return null }
		return Boolean(walk((state.customizing || []).find((entry) => entry.key === 'BURIAL_VARIANT')?.tree || []))
	}
	const listLabel = (key, value) => {
		if (!value) return ''
		const list = (state.customizing || []).find((entry) => entry.key === key)
		return (list?.items || []).find((item) => String(item.value) === String(value))?.label || String(value)
	}
	const row = (label, value, extra = '') => value ? `<div class="bp-glance-row"><dt>${esc(label)}</dt><dd${extra}>${value}</dd></div>` : ''
	const warn = (missing) => missing.length ? `<span class="bp-glance-warning" role="img" aria-label="Fehlt: ${esc(missing.join(', '))}" title="Fehlt: ${esc(missing.join(', '))}">!</span>` : ''
	const head = (title, missing, target, urgent = '') => `<div class="bp-glance-head"><h3>${esc(title)}</h3>${warn(missing)}${urgent ? `<span class="bp-registry-urgent bp-glance-urgent">${esc(urgent)}</span>` : ''}<button type="button" class="bp-icon-button" ${target} aria-label="${esc(title)} öffnen" title="${esc(title)} öffnen">›</button></div>`

	function view() {
		const item = state.currentCase || {}
		const data = item.masterData || {}
		const schedules = selectSchedules((state.records?.schedule || []).filter((entry) => Number(entry.caseId) === Number(item.id)))
		const missing = missingFacts(data, schedules, { variantOpen: variantHasChildren(data.burial_variant_code) })
		// 0.92.23: Unterlagen der Angehörigen (je Familienstand) in der Karte „Verstorbene“
		const documents = ctx.glanceDocuments ? ctx.glanceDocuments() : null
		const registryUrgent = ctx.registryNeeds ? ctx.registryNeeds.urgentText(data) : ''
		if (documents?.missing?.length) missing.deceased.push(`Unterlagen: ${documents.missing.join(', ')}`)
		if (documents && !String(data.civil_status || '').trim()) missing.deceased.push('Familienstand')
		const name = `${item.firstName || data.first_name || ''} ${item.lastName || data.last_name || ''}`.trim() || 'Ohne Namen'
		const death = data.date_of_death || data.death_time_to || data.death_time_from || item.dateOfDeath || ''
		const age = ageAtDeath(data.date_of_birth, death)
		const deathText = data.date_of_death ? `${germanDate(data.date_of_death)}${data.time_of_death ? `, ${esc(data.time_of_death)}` : ''}` : (data.death_time_from || data.death_time_to ? `${esc(germanDate(data.death_time_from))} – ${esc(germanDate(data.death_time_to))}` : '')
		const address = [data.last_residence, [data.last_residence_postal_code, data.last_residence_city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
		const deceased = `<article class="bp-glance-card">${head('Verstorbene', missing.deceased, 'data-case-tab="master" data-glance-master="Personendaten"', registryUrgent)}<p class="bp-glance-name">${esc(name)}${age !== null ? ` (${age})` : ''}</p>${data.birth_name ? `<p class="bp-muted">geb. ${esc(data.birth_name)}</p>` : ''}<dl>${row('Geboren', data.date_of_birth ? `${esc(germanDate(data.date_of_birth))}${data.birth_place ? ` in ${esc(data.birth_place)}` : ''}` : '')}${row('Verstorben', deathText)}${row('Sterbeort', esc(data.place_of_death || ''))}${row('Letzter Wohnsitz', esc(address))}${row('Familienstand', esc(listLabel('CIVIL_STATUS', data.civil_status)))}${documents ? row('Unterlagen', `<button type="button" class="bp-link-button" data-case-tab="document">${esc(documents.text)}</button>`, documents.missing.length ? ' class="bp-warning-text"' : '') : ''}${row('Konfession', esc(listLabel('RELIGION', data.religion)))}${row('Todesart', esc(listLabel('MANNER_OF_DEATH', data.manner_of_death)))}${row('Feststellung', esc(listLabel('DEATH_DETERMINATION', data.death_determination)))}</dl></article>`
		const clientName = `${data.order_client_first_name || ''} ${data.order_client_name || ''}`.trim() || data.order_client_company || ''
		const tel = (value) => value ? `<a href="tel:${esc(String(value).replace(/[^\d+]/g, ''))}">${esc(value)}</a>` : ''
		const client = `<article class="bp-glance-card">${head('Auftraggeber', missing.client, 'data-case-tab="order"')}${clientName ? `<p class="bp-glance-name">${esc(clientName)}</p>` : '<p class="bp-muted">Noch nicht erfasst</p>'}${data.order_client_relation ? `<p class="bp-muted">${esc(listLabel('RELATIONSHIP_DECEASED', data.order_client_relation))}</p>` : ''}<dl>${row('Telefon', tel(data.order_client_phone))}${row('Mobil', tel(data.order_client_mobile))}${row('E-Mail', data.order_client_email ? `<a href="mailto:${esc(data.order_client_email)}">${esc(data.order_client_email)}</a>` : '')}${row('Anschrift', esc([data.order_client_street, data.order_client_postal_city].filter(Boolean).join(', ')))}</dl></article>`
		const variant = listLabel('BURIAL_VARIANT', data.burial_variant_code) || data.funeral_type || ''
		const ceremony = String(data.with_funeral_ceremony ?? '') === '1' ? 'mit Trauerfeier' : String(data.with_funeral_ceremony ?? '') === '0' ? 'ohne Trauerfeier' : ''
		const scheduleRows = SCHEDULE_KINDS.map(([kind, label]) => {
			const entry = schedules[kind]
			if (!entry) return ''
			const location = entry.data?.location ? ` · ${esc(entry.data.location)}` : ''
			return row(label, `${esc(germanDate(entry.date))}${location}`)
		}).join('')
		const grave = [listLabel('GRAVE_TYPE', data.grave_type), data.grave_number].filter(Boolean).join(' ')
		const burial = `<article class="bp-glance-card">${head('Beisetzung', missing.burial, 'data-case-tab="master" data-glance-master="Bestattung / Grab"')}<dl>${row('Bestattungsart', esc([variant, ceremony].filter(Boolean).join(', ')))}${row('Friedhof', esc(data.cemetery_contact || ''))}${row('Krematorium', esc(data.crematorium_contact || ''))}${scheduleRows}${row('Grab', esc(grave))}${row('Urnenübergabe', esc([listLabel('URN_HANDOVER_TYPE', data.urn_handover_type), germanDate(data.urn_handover_date || '')].filter(Boolean).join(', ')))}</dl>${scheduleRows ? '' : '<p class="bp-muted">Noch kein Termin für Trauerfeier, Einäscherung oder Beisetzung.</p>'}</article>`
		return `<section class="bp-glance" aria-label="Fall auf einen Blick">${deceased}${client}${burial}</section>`
	}

	/** Kachel „Aufgaben“ mit bis zu fünf offenen Aufgaben (Haken und Öffnen wie im Reiter „Aufgaben“). */
	function tasksCard() {
		const item = state.currentCase || {}
		// 0.93.1: Die Aufgaben des geöffneten Falls werden noch geladen – nicht fälschlich „0 offen“ zeigen.
		const taskLoading = state.recordsLoading?.task
		const loading = Boolean(Number(item.id || 0) && taskLoading?.loading && Number(taskLoading.caseId) === Number(item.id))
		if (loading) {
			return `<article class="bp-glance-tasks is-loading" aria-busy="true"><p class="bp-eyebrow">Aufgaben</p><h3>wird geladen …</h3><p class="bp-muted">Aufgaben des Falls werden geladen.</p><div class="bp-row-actions"><button class="bp-secondary" data-case-tab="task">Aufgaben öffnen</button></div></article>`
		}
		const tasks = openTasks(state.records?.task || [], item.id)
		const initials = (name = '') => String(name).split(/[\s.]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
		const rows = tasks.slice(0, 5).map((task) => {
			const due = dueLabel(task.date)
			const assignee = task.assigneeName || task.data?.assigneeName || task.assignee || ''
			const scheduleControl = taskScheduleControlHtml(task, state, esc)
			return `<li class="bp-glance-task"><input type="checkbox" data-task-complete="${Number(task.id)}" aria-label="${esc(task.title)} erledigen"><button type="button" class="bp-link-button" data-record-id="${Number(task.id)}" data-record-type="task">${esc(task.title)}</button><span class="${due.overdue ? 'bp-warning-text' : 'bp-muted'}">${esc(due.text)}</span>${scheduleControl}${assignee ? `<span class="bp-glance-initials" title="${esc(assignee)}">${esc(initials(assignee))}</span>` : ''}</li>`
		}).join('')
		const more = tasks.length > 5 ? `<button type="button" class="bp-link-button" data-case-tab="task">+ ${tasks.length - 5} weitere</button>` : ''
		return `<article class="bp-glance-tasks"><p class="bp-eyebrow">Aufgaben</p><h3>${tasks.length} offen</h3>${rows ? `<ul>${rows}</ul>` : '<p class="bp-muted">Keine offene Aufgabe.</p>'}<div class="bp-row-actions">${more}<button class="bp-secondary" data-case-tab="task">Aufgaben öffnen</button></div></article>`
	}

	// Unterreiter der Stammdaten vor dem Wechsel setzen (Erfassungsphase, damit es vor dem Neuzeichnen gilt)
	ctx.root?.addEventListener('click', (event) => {
		const target = event.target instanceof Element ? event.target.closest('[data-glance-master]') : null
		if (target) state.masterTab = target.dataset.glanceMaster
	}, true)

	return { caseAtAGlance: view, caseTasksCard: tasksCard }
}
