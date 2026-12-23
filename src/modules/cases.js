import { burialGuidance } from './burial-guidance.js'
import { createCaseCreateModule } from './case-create.js'
import { createCaseAtAGlance } from './case-at-a-glance.js'
import { REPORTER_CONTACT_CATEGORIES, birthFieldVisible, familyPresentation, registerNumberDisplay, registerWarnings, reporterGroupVisible } from './case-fields.js'
import { CASE_KIND_LABELS, CASE_KIND_PLURALS, DEFAULT_ORDER_TYPES, PRECARE_LABELS, caseKindOf, caseDisplayName, masterSectionsFor, normalizeCaseKind, orderTypeLabel } from './case-kinds.js'
import { localDay, recordDay } from './local-date.js'
import { NEEDED_FIELD_LABELS, missingMasterFields } from './required-documents.js' // 0.92.23
import { matchListValue } from './value-match.js' // 0.92.24
import { createRegistryNeeds, insertFieldMark, REGISTRY_NEEDED_TITLE } from './registry-needs.js' // 0.92.26

const NEEDED_MARK_TITLE = 'Wird für die Unterlagen bzw. Abmeldungen gebraucht'

export function createCasesModule(ctx) {
	const { state, sections, labels, listMap, fixedOptions } = ctx
	const customizing = (...args) => ctx.customizing(...args)
	const esc = (...args) => ctx.esc(...args)
	const recordCaseNumber = (...args) => ctx.recordCaseNumber(...args)
	const formatRecordDate = (value) => ctx.formatRecordDate
		? ctx.formatRecordDate(value)
		: String(value || 'ohne Datum').replace('T', ' ')
	const recordBadges = (item, type) => ctx.recordBadges
		? ctx.recordBadges(item, type)
		: `<span class="bp-status">${esc(item.status || 'OFFEN')}</span>`
	const title = (...args) => ctx.title(...args)
	const render = (...args) => ctx.render(...args)
	const notifyError = (...args) => ctx.notifyError(...args)
	let searchRequest = 0
	const glance = createCaseAtAGlance(ctx) // 0.92.18: Fall auf einen Blick, Aufgaben in Kurzform
	const caseCreate = createCaseCreateModule(ctx) // 0.92.13: Anlage-Dialog mit Dokument und Vorlage (Sterbefall, Auftrag, Vorsorge)
	const registryNeeds = createRegistryNeeds(ctx, contactsByCategory) // 0.92.26: Sterbefallanzeige – Pflichtfelder und Dringlichkeit
	ctx.registryNeeds = registryNeeds
	const familyFields = ['spouse_first_name', 'spouse_last_name', 'spouse_date_of_birth', 'spouse_birth_place', 'spouse_residence', 'spouse_date_of_death', 'spouse_death_place', 'marriage_date', 'marriage_place', 'partnership_date', 'divorce_date']

	function familyState(data) {
		const status = String(data.civil_status || '').trim().toLocaleLowerCase('de-DE')
		const hasDetails = familyFields.some((key) => String(data[key] || '').trim() !== '')
		const showDetails = ['verheiratet', 'verwitwet', 'geschieden', 'lebenspartnerschaft'].includes(status) || hasDetails
		const messages = []
		if (status === 'ledig' && hasDetails) messages.push('Der Familienstand ist „ledig“, es sind aber Ehe-/Partnerschaftsangaben vorhanden. Bitte Angaben prüfen oder entfernen.')
		if (status === 'verwitwet' && !String(data.spouse_date_of_death || '').trim()) messages.push('Hinweis: Bei „verwitwet“ ist noch kein Todesdatum des Ehepartners / der Ehepartnerin eingetragen.')
		return { showDetails, messages }
	}

	function currentUser() {
		return (OC.getCurrentUser && OC.getCurrentUser().uid) || ''
	}

	function assigneeOptions(value) {
		const members = state.team.members?.length
			? state.team.members
			: [{ uid: currentUser(), displayName: currentUser() }]
		return members.map((member) => `<option value="${esc(member.uid)}" ${member.uid === value ? 'selected' : ''}>${esc(member.displayName)} (${esc(member.uid)})</option>`).join('')
	}

	function listOptions(key, value) {
		const list = state.customizing.find((entry) => entry.key === key), items = list?.items || []
		// 0.92.18: ein gespeicherter Wert, den die Werteliste nicht mehr enthält, bleibt sichtbar und wird beim Speichern nicht geleert
		// 0.92.24: andere Schreibweise („Verwitwet“) wählt den Listeneintrag; beim Speichern wird der Listenwert geschrieben
		const matched = matchListValue(items, value)
		const unlisted = value && !matched ? `<option value="${esc(value)}" selected>${esc(value)} (nicht mehr in der Werteliste)</option>` : ''
		return unlisted + items.map((item) => `<option value="${esc(item.value)}" ${String(item.value) === matched ? 'selected' : ''}>${esc(item.label)}</option>`).join('')
	}

	/**
	 * 0.92.21: Grabarten passend zur Bestattungsart – bei Erdbestattung ohne reine Urnengrabarten, bei Feuer- und Seebestattung
	 * die Urnengrabarten zuerst (eine Urne kann auch in ein vorhandenes Familien- oder Einzelgrab). Ein gespeicherter Wert bleibt sichtbar.
	 */
	function graveTypeOptions(listKey, value, data) {
		const items = state.customizing.find((entry) => entry.key === listKey)?.items || []
		const code = String(data?.burial_variant_code || '').toUpperCase()
		const type = String(data?.funeral_type || '').toLowerCase()
		const earth = code.startsWith('EARTH') || (!code && /erd/.test(type))
		const cremation = code && !code.startsWith('EARTH')
		const urnOnly = (item) => /urne/i.test(`${item.value} ${item.label}`)
		const matched = matchListValue(items, value) // 0.92.24
		const option = (item) => `<option value="${esc(item.value)}" ${String(item.value) === matched ? 'selected' : ''}>${esc(item.label)}</option>`
		const unlisted = value && !matched ? `<option value="${esc(value)}" selected>${esc(value)} (nicht mehr in der Werteliste)</option>` : ''
		if (earth) return unlisted + items.filter((item) => !urnOnly(item) || String(item.value) === matched).map(option).join('')
		if (cremation) return `${unlisted}<optgroup label="Urnengräber">${items.filter(urnOnly).map(option).join('')}</optgroup><optgroup label="Weitere Grabarten (z. B. vorhandenes Familiengrab)">${items.filter((item) => !urnOnly(item)).map(option).join('')}</optgroup>`
		return unlisted + items.map(option).join('')
	}

	function contactsByCategory(category) {
		// 0.92.21: Mitarbeitende der Bestatter-Gruppe (source „nextcloud-group“, Kategorie „Bestatter“) sind keine Bestattungsunternehmen
		return (state.records.contact || []).filter((contact) => contact.data?.source !== 'nextcloud-group').filter((contact) => {
			const categories = contact.data?.categories || contact.data?.category || ''
			return String(categories).split(/[,;]/).map((item) => item.trim()).includes(category)
		})
	}

	let labelOverrides = {} // 0.92.18: Beschriftung je Familienstand, nur während masterDataForm()
	const labelOf = (key) => labelOverrides[key] || labels[key] || key

	/** 0.92.21: Herkunft der Frist der Sterbefallanzeige unter dem Feld. */
	function registryDeadlineHintText(data) {
		if (!String(data?.registry_due_date || '').trim()) return ''
		return String(data.registry_due_date_auto || '') === '1'
			? 'Berechnet: 3. Werktag nach dem Tod (§ 28 PStG, ohne Sa/So/Feiertage). Bei Bedarf überschreiben.'
			: 'Von Hand eingetragen.'
	}

	/** 0.92.21: „JJJJ-MM-TT“ unverändert, „T.M.JJJJ“ umgewandelt, sonst leer. */
	function isoDateValue(value) {
		const text = String(value ?? '').trim()
		if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
		const match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
		if (!match) return ''
		const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])]
		const date = new Date(year, month - 1, day)
		if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return ''
		return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
	}

	function fieldType(key) {
		if (['pickup_time', 'police_reported_at'].includes(key)) return 'datetime-local'
		if (['body_height_cm', 'body_weight_kg'].includes(key)) return 'number'
		if (key === 'newborn_lifetime_hours') return 'number'
		if (['time_of_death'].includes(key)) return 'time'
		if (['death_time_from', 'death_time_to'].includes(key)) return 'datetime-local'
		if (/email$/.test(key)) return 'email'
		if (/date$|^date_|_date$|_date_of_|closed_at/.test(key)) return 'date' // 0.92.21: auch spouse_date_of_birth/-death
		return 'text'
	}

	function field(key, data) {
		let value = data[key] ?? ''
		if (key === 'funeral_type') {
			const variants = state.customizing.find((list) => list.key === 'BURIAL_VARIANT')?.tree || []
			if (variants.length) {
				const code = String(data.burial_variant_code || '')
				const path = []
				const locate = (items) => { for (const item of items) { if (item.value === code) { path.unshift(item); return true } if (locate(item.children || [])) { path.unshift(item); return true } } return false }
				if (code) locate(variants)
				let level = variants
				const selects = []
				const openDepth = code && path.length && (path[path.length - 1].children || []).length ? path.length : -1 // 0.92.24: offene Unterauswahl markieren
				for (let depth = 0; level.length; depth++) {
					const chosen = path[depth]?.value || ''
					const mark = depth === openDepth ? '<abbr class="bp-needed-mark" title="Unterauswahl noch offen">!</abbr> ' : ''
					selects.push(`<label${mark ? ' data-needed="1"' : ''}><span>${mark}${depth ? `Unterauswahl ${depth}` : 'Bestattungsvariante'}</span><select class="bp-field" data-burial-level="${depth}"><option value="">${depth ? 'Noch offen' : 'Bitte auswählen'}</option>${level.map((item) => `<option value="${esc(item.value)}" ${item.value === chosen ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>`)
					level = path[depth]?.children || []
				}
				const selected = path[path.length - 1]
				const hint = selected?.metadata?.classificationPending ? '<small>Fachliche Katalogzuordnung noch offen; es werden keine Leistungen abgeleitet.</small>' : selected?.children?.length ? `<small class="bp-needed-hint">Bitte die Unterauswahl treffen (z. B. ${esc(selected.children.slice(0, 2).map((child) => child.label).join(' oder '))}); der Zwischenstand darf gespeichert werden.</small>` : ''
				return `<div class="bp-span-2" data-field="funeral_type"><input type="hidden" name="burial_variant_code" value="${esc(code)}"><div class="bp-form-grid">${selects.join('')}</div>${!code && value ? `<small>Bisherige Angabe: ${esc(value)}. Sie bleibt erhalten, bis eine Variante gewählt wird.</small>` : ''}${hint}</div>`
			}
		}
		if (key === 'with_funeral_ceremony') return `<label data-field="${key}"><span>${esc(labels[key])}</span><select class="bp-field" name="${key}">${[['','Noch offen'],['1','Mit Trauerfeier'],['0','Ohne Trauerfeier']].map(([option,label])=>`<option value="${option}" ${String(value)===option?'selected':''}>${label}</option>`).join('')}</select></label>`
		const surchargeDimensions = {surcharge_pickup_rule_key:'PICKUP', surcharge_height_rule_key:'HEIGHT_CM', surcharge_weight_rule_key:'WEIGHT_KG', surcharge_other_rule_key:'OTHER'}
		if (surchargeDimensions[key]) {
			const tiers = (state.surchargeRules || []).filter((item) => item.dimension === surchargeDimensions[key] && (item.active || item.ruleKey === value))
			const locked = Boolean(state.caseServices?.contractProtection?.active)
			return `<label data-field="${key}"><span>${esc(labels[key])}</span><select class="bp-field" name="${key}" ${locked ? 'disabled' : ''}><option value="">Keine Staffel / noch offen</option>${tiers.map((item) => `<option value="${esc(item.ruleKey)}" ${item.ruleKey === value ? 'selected' : ''}>${esc(item.label)}${item.active ? '' : ' (inzwischen inaktiv)'}</option>`).join('')}</select><small>${locked ? 'Vertrag festgeschrieben: Zuschläge nur als begründeten Positionsnachtrag erfassen.' : 'Nur manuelle Vormerkung; kein automatischer Preis oder Vertragsnachtrag.'}</small></label>`
		}
		if (key === 'guardianship_status' && value === '') value = 'NEIN'
		if (key === 'death_time_mode' && value === '') value = 'EXAKT'
		if (key.endsWith('_country') && value === '') value = 'Deutschland'
		if (key === 'responsible_employee' && value === '' && state.newCase) value = currentUser()
		if (key === 'branch' && value === '') value = state.branches.find((entry) => entry.active && (entry.memberUids || []).includes(currentUser()))?.key || state.branches.find((entry) => entry.active)?.key || ''

		if (key === 'branch') {
			const options = state.branches.filter((entry) => entry.active).map((entry) => `<option value="${esc(entry.key)}" ${entry.key === value ? 'selected' : ''}>${esc(entry.name)}</option>`).join('')
			return `<label data-field="${key}"><span>${esc(labels[key])}</span><select class="bp-field" name="${key}"><option value=""></option>${options}</select></label>`
		}
		if (key === 'birth_registration' && value === '') value = 'INLAND'
		if (key === 'death_reporter_type' && value === '') value = 'BESTATTER'
		if (fixedOptions[key]) {
			const reporterClass = key === 'death_reporter_type' ? ' class="bp-field-reporter-type"' : ''
			return `<label data-field="${key}"${reporterClass}><span>${esc(labelOf(key))}</span><select class="bp-field" name="${key}">${fixedOptions[key].map(([option, label]) => `<option value="${option}" ${option === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`
		}
		if (key === 'grave_type' && listMap[key]) {
			return `<label data-field="${key}"><span>${esc(labelOf(key))}</span><select class="bp-field" name="${key}"><option value=""></option>${graveTypeOptions(listMap[key], value, data)}</select></label>`
		}
		if (listMap[key]) {
			return `<label data-field="${key}"><span>${esc(labelOf(key))}</span><select class="bp-field" name="${key}"><option value=""></option>${listOptions(listMap[key], value)}</select></label>`
		}
		if (key === 'responsible_employee') {
			const known = (state.team.members || []).some((member) => member.uid === value)
			const legacy = value && !known ? `<option value="${esc(value)}" selected>${esc(value)} (Altdaten – bitte zuordnen)</option>` : ''
			const locked = !state.newCase && !state.team.isBestatterAdmin
			return `<label data-field="${key}"><span>${esc(labels[key])}</span><select class="bp-field" name="${key}" ${locked ? 'disabled' : ''}><option value="" ${!value ? 'selected' : ''}>Nicht zugeordnet</option>${legacy}${assigneeOptions(value)}</select>${locked ? `<input type="hidden" name="${key}" value="${esc(value)}">` : ''}</label>`
		}
		// 0.92.15: Krematorium wie Friedhof aus den Nextcloud-Kontakten (Kategorie „Krematorien“), z. B. für den Antrag auf Feuerbestattung.
		// 0.92.24: Rentenversicherungsträger und Krankenkasse aus den Adressbüchern (Kontaktgruppen „Rentenversicherungsträger“ bzw. „GKV“);
		// ohne passende Kontakte bleibt es ein Textfeld
		const insuranceCategory = { pension_institution: 'Rentenversicherungsträger', health_insurance: 'GKV' }[key]
		if ((insuranceCategory && contactsByCategory(insuranceCategory).length) || ['birth_registry_office', 'registry_office', 'guardian_contact', 'cemetery_contact', 'crematorium_contact'].includes(key) || key in REPORTER_CONTACT_CATEGORIES) {
			// 0.92.18: Anzeigender – Bestatter, Polizeidienststelle oder beliebiger Kontakt (Kategorie leer = alle Kontakte)
			const category = insuranceCategory || (key in REPORTER_CONTACT_CATEGORIES ? REPORTER_CONTACT_CATEGORIES[key] : ['birth_registry_office', 'registry_office'].includes(key) ? 'Standesämter' : key === 'cemetery_contact' ? 'Friedhöfe' : key === 'crematorium_contact' ? 'Krematorien' : 'Betreuer')
			const contacts = category ? contactsByCategory(category) : (state.records.contact || []).filter((contact) => contact.data?.source !== 'nextcloud-group')
			const options = contacts.map((item) => `<option value="${esc(item.title)}" ${item.title === value ? 'selected' : ''}>${esc(item.title)}</option>`).join('')
			// 0.71.0: Freitext aus Schnellerfassung/Assistent (kein Adressbuch-Eintrag) sichtbar halten statt beim nächsten Speichern zu verlieren.
			const unmatched = value && !contacts.some((item) => item.title === value) ? `<option value="${esc(value)}" selected>${esc(value)} (nicht im Adressbuch – bitte zuordnen oder „Neu“)</option>` : ''
			const empty = key === 'death_reporter_undertaker' ? `Eigener Betrieb${ownBranchName() ? ` (${esc(ownBranchName())})` : ''}` : ''
			return `<label data-field="${key}"><span>${esc(labelOf(key))}</span><div class="bp-contact-field"><select class="bp-field" name="${key}"><option value="">${empty}</option>${unmatched}${options}</select><button type="button" class="bp-secondary bp-add-contact" data-contact-category="${category || 'Anzeigende'}" data-contact-target="${key}">Neu</button></div>${key === 'registry_office' ? registryNeeds.officeHint(data) : ''}</label>`
		}
		const required = key === 'last_name' || (key === 'first_name' && caseKindOf(state.currentCase) !== 'AUFTRAG') // 0.92.10: Pflichtfelder sichtbar (wie masterNamesMissing)
		// 0.92.21: Datumsfelder: „04.05.2019“ aus Altdaten oder Schnellerfassung ins Datumsformat übernehmen; nicht lesbarer Freitext
		// (z. B. „ca. 1990“) bleibt als Textfeld erhalten, statt beim nächsten Speichern verloren zu gehen.
		let inputType = fieldType(key)
		if (inputType === 'date' && value !== '') {
			const iso = isoDateValue(value)
			if (iso) value = iso
			else inputType = 'text'
		}
		if (key === 'registry_due_date') {
			// 0.93.1: Frist automatisch aus Sterbedatum und Niederlassung berechnen lassen; der Merker wird mitgespeichert.
			const hintText = registryDeadlineHintText(data)
			return `<label data-field="${key}"><span>${esc(labelOf(key))}</span><div class="bp-contact-field"><input class="bp-field" name="${key}" type="${inputType}" value="${esc(value)}"><button type="button" class="bp-secondary bp-registry-due-auto" data-registry-due-auto>automatisch berechnen</button></div><input type="hidden" name="registry_due_date_auto" value="${esc(String(data.registry_due_date_auto ?? ''))}"><small class="bp-field-hint" data-registry-due-hint ${hintText ? '' : 'hidden'}>${esc(hintText)}</small></label>`
		}
		return `<label data-field="${key}"><span>${esc(labelOf(key))}${required ? '<abbr class="bp-required" title="Pflichtfeld" aria-hidden="true">*</abbr>' : ''}</span><input class="bp-field" name="${key}" type="${inputType}" ${required ? 'aria-required="true"' : ''} ${key === 'newborn_lifetime_hours' ? 'min="0" step="1"' : ['body_height_cm','body_weight_kg'].includes(key) ? 'min="1" step="1"' : ''} value="${esc(value)}"></label>`
	}

	if (labels) Object.assign(labels, PRECARE_LABELS)
	const orderTypes = () => state.orderTypes?.types?.length ? state.orderTypes.types : DEFAULT_ORDER_TYPES

	function ownBranchName() {
		const key = state.currentCase?.masterData?.branch || state.currentCase?.branch || ''
		return (state.branches || []).find((entry) => entry.key === key)?.name || ''
	}

	/** 0.92.18: Geburtsregisternummer als „G 1234/1958“ und Prüfhinweise unter der Gruppe „Geburt“. */
	function birthRegisterNote(data) {
		const display = registerNumberDisplay(data)
		const warnings = registerWarnings(data)
		if (!display && !warnings.length) return ''
		return `<p class="bp-section-help bp-register-number">${display ? `Geburtsregisternummer: <b>${esc(display)}</b>` : ''}${warnings.map((warning) => `<span class="bp-warning-text"> ${esc(warning)}</span>`).join('')}</p>`
	}

	const currentSectionSet = () => masterSectionsFor(state.currentCase, orderTypes()) || sections

	function neededHintHtml(needed) {
		if (!needed.length || state.masterTab !== 'Personendaten') return ''
		return `<p class="bp-section-help bp-needed-hint">Noch offen für die Unterlagen: ${needed.map((key) => esc(NEEDED_FIELD_LABELS[key] || labels[key] || key)).join(', ')} (mit „!“ markiert).</p>`
	}

	/**
	 * 0.93.1: Markierungen, Hinweise und Zähler aus dem aktuellen Formularstand neu berechnen – ohne Neuaufbau
	 * (Fokus und Cursor bleiben) und ohne Speichern. Sterbefall- und Unterlagen-Marke sind getrennt und
	 * entfernen sich nicht gegenseitig; beide können am selben Feld stehen.
	 */
	function refreshMasterNeeds(explicitData = null) {
		const scope = ctx.root || document
		const form = scope.querySelector?.('#case-form') || document.getElementById('case-form')
		if (!form) return
		const base = state.currentCase?.masterData || {}
		const data = explicitData && typeof explicitData === 'object'
			? { ...base, ...explicitData }
			: { ...base, ...Object.fromEntries(new FormData(form)) }
		const required = ctx.requiredDocumentsEvaluation ? ctx.requiredDocumentsEvaluation() : null
		const needed = required ? missingMasterFields(data, required) : []
		const neededSet = new Set(needed)
		const registrySet = new Set(registryNeeds.missing(data))
		const syncMark = (span, selector, wanted, html) => {
			const existing = span.querySelector(`:scope > ${selector}`)
			if (wanted && !existing) span.insertAdjacentHTML('afterbegin', html)
			else if (!wanted && existing) {
				if (existing.nextSibling?.nodeType === 3 && existing.nextSibling.textContent === ' ') existing.nextSibling.remove()
				existing.remove()
			}
		}
		form.querySelectorAll('label[data-field]').forEach((label) => {
			const key = label.dataset.field
			const span = label.querySelector(':scope > span')
			if (!span) return
			if (neededSet.has(key)) label.dataset.needed = '1'
			else delete label.dataset.needed
			if (registrySet.has(key)) label.dataset.registryNeeded = '1'
			else delete label.dataset.registryNeeded
			syncMark(span, '.bp-needed-mark:not(.bp-registry-needed-mark)', neededSet.has(key), `<abbr class="bp-needed-mark" title="${NEEDED_MARK_TITLE}">!</abbr> `)
			syncMark(span, '.bp-registry-needed-mark', registrySet.has(key), `<abbr class="bp-needed-mark bp-registry-needed-mark" title="${REGISTRY_NEEDED_TITLE}">!</abbr> `)
		})
		const registrySlot = form.querySelector('[data-registry-needs-slot]')
		if (registrySlot) registrySlot.innerHTML = registryNeeds.hint(data)
		// 0.93.2: Standesamt-Vorschlag folgt dem Sterbeort sofort (bisher erst nach Reiterwechsel).
		const officeLabel = form.querySelector('label[data-field="registry_office"]')
		if (officeLabel) {
			const html = registryNeeds.officeHint(data)
			const current = officeLabel.querySelector(':scope > .bp-registry-office-suggestion')
			if ((current?.outerHTML || '') !== html) {
				current?.remove()
				if (html) officeLabel.insertAdjacentHTML('beforeend', html)
			}
		}
		const neededSlot = form.querySelector('[data-needed-hint-slot]')
		if (neededSlot) neededSlot.innerHTML = neededHintHtml(needed)
		const tabs = form.previousElementSibling?.matches?.('.bp-master-subtabs') ? form.previousElementSibling : scope.querySelector?.('.bp-master-subtabs')
		if (!tabs) return
		const sectionSet = currentSectionSet()
		tabs.querySelectorAll('[data-master-tab]').forEach((button) => {
			const keys = (sectionSet[button.dataset.masterTab] || []).flatMap(([, entries]) => entries)
			const open = needed.filter((key) => keys.includes(key)).length + registryNeeds.countIn(data, keys)
			const counter = button.querySelector(':scope > .bp-needed-count')
			if (open > 0) {
				const title = `${open} Angabe(n) offen – Unterlagen bzw. Sterbefallanzeige`
				if (counter) {
					counter.textContent = String(open)
					counter.title = title
				} else {
					button.insertAdjacentHTML('beforeend', ` <span class="bp-needed-count" title="${esc(title)}">${open}</span>`)
				}
			} else counter?.remove()
		})
	}

	/** 0.93.1: Nach dem Speichern berechnete Frist, Merker und Hinweistext im bestehenden Formular nachziehen. */
	function syncRegistryDeadlineField() {
		const scope = ctx.root || document
		const label = scope.querySelector?.('#case-form label[data-field="registry_due_date"]')
		if (!label) return
		const master = state.currentCase?.masterData || {}
		const input = label.querySelector('input[name="registry_due_date"]')
		if (input) {
			const next = isoDateValue(master.registry_due_date) || String(master.registry_due_date ?? '')
			if (input.value !== next) input.value = next
		}
		const auto = label.querySelector('input[name="registry_due_date_auto"]')
		if (auto) auto.value = String(master.registry_due_date_auto ?? '')
		const hint = label.querySelector('[data-registry-due-hint]')
		if (hint) {
			const text = registryDeadlineHintText(master)
			hint.textContent = text
			hint.hidden = !text
		}
	}

	// Auch ohne Object.assign(context, casesModule) verfügbar (z. B. für Tests und andere Module).
	ctx.refreshMasterNeeds = refreshMasterNeeds
	ctx.syncRegistryDeadlineField = syncRegistryDeadlineField
	ctx.registryDeadlineHintText = registryDeadlineHintText

	function masterDataForm(data) {
		// 0.89.7: Bereiche je Vorgangsart (Auftrag: Kunde bzw. verstorbene Person, Vorsorge: Person und Wünsche)
		const sectionSet = currentSectionSet()
		if (!sectionSet[state.masterTab]) state.masterTab = Object.keys(sectionSet)[0]
		const groups = sectionSet[state.masterTab]
		const exact = String(data.death_time_mode || 'EXAKT').toUpperCase()
		const hasGuardian = String(data.guardianship_status || 'NEIN').toUpperCase() === 'JA'
		const family = familyState(data)
		const familyView = familyPresentation(data) // 0.92.18: Überschriften und Beschriftungen je Familienstand
		labelOverrides = familyView.labels
		const content = groups.map(([title, keys]) => {
			if (title === 'Betreuerkontakt' && !hasGuardian) return ''
			if (['Ehepartner/in', 'Ehe / Lebenspartnerschaft'].includes(title) && !family.showDetails) return ''
			if (!reporterGroupVisible(title, data)) return ''
			const help = title === 'Todeszeitpunkt' ? '<p class="bp-section-help">Entweder exaktes Sterbedatum und Sterbezeit erfassen oder einen Zeitraum von/bis angeben.</p>' : ''
			const fields = keys.filter((key) => !['found_at', 'place_found'].includes(key)).filter((key) => birthFieldVisible(key, data) && reporterGroupVisible(key, data) && (!['Ehepartner/in', 'Ehe / Lebenspartnerschaft'].includes(title) || familyView.visible(key))).filter((key) => {
				if (state.masterTab !== 'Sterbedaten') return true
				if (['date_of_death', 'time_of_death'].includes(key)) return exact === 'EXAKT'
				if (['death_time_from', 'death_time_to'].includes(key)) return exact === 'ZEITRAUM'
				return true
			}).map((key) => field(key, data)).join('')
			const heading = title === 'Ehepartner/in' ? familyView.spouseTitle : title === 'Ehe / Lebenspartnerschaft' ? familyView.unionTitle : title.replace(/^Anzeigender: /, 'Anzeigender – ')
			return `<section class="bp-field-section"><h3>${esc(heading)}</h3>${help}<div class="bp-form-grid">${fields}</div>${title === 'Geburt' ? birthRegisterNote(data) : ''}</section>`
		}).join('')
		labelOverrides = {}
		// 0.92.23: Felder, die für die Unterlagen je Familienstand bzw. Abmeldungen gebraucht werden und leer sind, mit „!“ kennzeichnen
		const required = ctx.requiredDocumentsEvaluation ? ctx.requiredDocumentsEvaluation() : null
		const needed = required ? missingMasterFields(data, required) : []
		let marked = needed.reduce((html, key) => insertFieldMark(html, key, `<abbr class="bp-needed-mark" title="${NEEDED_MARK_TITLE}">!</abbr> `, 'data-needed="1"'), content)
		marked = registryNeeds.markFields(marked, data)
		const neededIn = (name) => needed.filter((key) => (sectionSet[name] || []).some(([, keys]) => keys.includes(key))).length
		const registryIn = (name) => registryNeeds.countIn(data, (sectionSet[name] || []).flatMap(([, keys]) => keys))
		const neededHint = neededHintHtml(needed)
		const kindHint = caseKindOf(state.currentCase) === 'AUFTRAG' && sectionSet.Kunde ? '<p class="bp-section-help">Anschrift, Firma, USt-IdNr. und Rechnungsempfänger erfassen Sie im Reiter „Auftrag / KVA“.</p>' : caseKindOf(state.currentCase) === 'VORSORGE' && state.masterTab === 'Wünsche' ? '<p class="bp-section-help">Die Wünsche gehen beim Einlösen der Vorsorge in die gleichnamigen Felder des Sterbefalls über. Vertrauenspersonen erfassen Sie unter „Kontakte“.</p>' : ''
		const guidance = `${caseCreate.summaryBanner()}${kindHint}<div class="bp-registry-needs-slot" data-registry-needs-slot>${registryNeeds.hint(data)}</div><div class="bp-needed-hint-slot" data-needed-hint-slot>${neededHint}</div>${family.messages.length ? `<div class="bp-family-guidance" role="status">${family.messages.map((message) => `<p>${esc(message)}</p>`).join('')}</div>` : ''}`
		return `<div class="bp-subtabs bp-master-subtabs">${Object.keys(sectionSet).map((name) => { const open = neededIn(name) + registryIn(name); return `<button class="${state.masterTab === name ? 'active' : ''}" data-master-tab="${esc(name)}">${esc(name)}${open ? ` <span class="bp-needed-count" title="${open} Angabe(n) offen – Unterlagen bzw. Sterbefallanzeige">${open}</span>` : ''}</button>` }).join('')}</div><form id="case-form" class="bp-master-form bp-case-form">${guidance}${marked}<div class="bp-save-state bp-save-mirrored" id="case-save-state">Änderungen werden automatisch gespeichert.</div></form>`
	}

	/**
	 * 0.89.7: eine Listenansicht für alle Vorgangsarten (state.caseSearch.kind). Sterbefälle wie bisher mit Nebenaufträgen,
	 * Aufträge mit Auftragsart, Vorsorgen mit Geburtsdatum. Nicht passende Arten aus dem Zwischenspeicher werden ausgeblendet.
	 */
	function caseList() {
		const search = state.caseSearch || {}; const kind = normalizeCaseKind(search.kind); const death = kind === 'STERBEFALL'
		const source = search.items?.length || state.query || search.view !== 'ALL' || search.branch !== 'ALL' || (search.labels || []).length ? (search.items || []) : state.cases
		const rows = source.filter((item) => caseKindOf(item) === kind)
		const page = Math.floor((search.offset || 0) / (search.limit || 25)) + 1; const pages = Math.max(1, Math.ceil((search.total || 0) / (search.limit || 25)))
		const plural = CASE_KIND_PLURALS[kind]
		const views = death ? [['ALL','Alle Fälle'],['MY_OPEN','Meine offenen Fälle'],['OPEN','Alle offenen Fälle'],['SIDE_OPEN','Offene Nebenaufträge'],['CLOSED','Abgeschlossene Fälle']] : [['ALL',`Alle ${plural}`],['MY_OPEN',`Meine offenen ${plural}`],['OPEN',`Alle offenen ${plural}`],['CLOSED',`Abgeschlossene ${plural}`]]
		const branches = (state.branches || []).filter((entry) => entry.active).map((entry) => `<option value="${esc(entry.key)}" ${search.branch===entry.key?'selected':''}>${esc(entry.name)}</option>`).join('')
		const sideOrderFilters = [['ALL','Alle Nebenaufträge'],['HAS','Vorhanden'],['OPEN','Offen'],['BILLING_OPEN','Abrechnung offen'],['DONE','Erledigt'],['NONE','Keine']]
		const statusLabels = { ENTWURF:'Entwurf', BEAUFTRAGT:'Beauftragt', ABGESCHLOSSEN:'Abgeschlossen', STORNIERT:'Storniert' }
		const date = (value) => value ? esc(new Date(`${value}T12:00:00`).toLocaleDateString('de-DE')) : '–'
		const columns = death ? ['Fallnummer', 'Verstorbene Person', 'Hinweise', 'Sterbedatum', 'Bestattungsart', 'Status', 'Nebenaufträge'] : (kind === 'AUFTRAG' ? ['Auftragsnummer', 'Kunde', 'Hinweise', 'Auftragsart', 'Niederlassung', 'Status'] : ['Vorsorgenummer', 'Vorsorgenehmer/in', 'Hinweise', 'Geburtsdatum', 'Niederlassung', 'Status'])
		const tableRows = rows.map((item) => {
			const symbols = `<td data-label="Hinweise" class="bp-case-symbols">${ctx.caseListSymbols ? ctx.caseListSymbols(item) : ''}${ctx.caseNotesListSymbol ? ctx.caseNotesListSymbol(item) : ''}</td>`
			const menu = `<td class="bp-row-menu-cell">${ctx.caseRowMenuButton ? ctx.caseRowMenuButton(item) : ''}</td>`
			if (!death) {
				const detail = kind === 'AUFTRAG' ? `<td data-label="Auftragsart">${esc(item.orderTypeLabel || orderTypeLabel(item.orderType, orderTypes()) || '–')}</td>` : `<td data-label="Geburtsdatum">${date(item.masterData?.date_of_birth)}</td>`
				return `<tr data-case-id="${item.id}" tabindex="0"><td data-label="${columns[0]}">${esc(item.caseNumber)}</td><td data-label="${columns[1]}">${esc(caseDisplayName(item))}</td>${symbols}${detail}<td data-label="Niederlassung">${esc(item.branch || '–')}</td><td data-label="Status"><span class="bp-status">${esc(item.status)}</span></td>${menu}</tr>`
			}
			const summary = item.sideOrderSummary || { total:0, open:0, items:[] }; const expanded = Boolean(state.expandedCaseIds?.[item.id])
			const disclosure = summary.total ? `<button type="button" class="bp-disclosure" data-expand-case="${item.id}" aria-expanded="${expanded}" aria-controls="case-side-orders-${item.id}" title="Nebenaufträge ${expanded?'einklappen':'aufklappen'}">${expanded?'▾':'▸'}</button>` : '<span class="bp-disclosure-spacer"></span>'
			const sideOrderCountLabel = summary.total === 1 ? '1 Nebenauftrag' : `${summary.total} Nebenaufträge`
			const main = `<tr data-case-id="${item.id}" tabindex="0"><td data-label="Fallnummer"><span class="bp-case-number-cell">${disclosure}${esc(item.caseNumber)}</span></td><td data-label="Verstorbene Person">${esc(item.lastName)}, ${esc(item.firstName)}</td>${symbols}<td data-label="Sterbedatum">${date(item.dateOfDeath)}</td><td data-label="Bestattungsart">${esc(item.funeralType || '–')}</td><td data-label="Status"><span class="bp-status">${esc(item.status)}</span></td><td data-label="Nebenaufträge">${summary.total ? `<span class="bp-side-order-count">${sideOrderCountLabel}${summary.open?` · ${summary.open} offen`:''}</span>` : '–'}</td>${menu}</tr>`
			const children = expanded ? (summary.items || []).map((order,index) => `<tr class="bp-side-order-child ${order.matched?'is-match':''}" ${index===0?`id="case-side-orders-${item.id}"`:''} data-parent-case-id="${item.id}"><td colspan="8"><button type="button" data-open-side-order="${order.id}" data-side-order-case="${item.id}"><span><b>${esc(order.sideOrderNumber)}</b><small>${esc(order.customerName || 'Auftraggeber nicht vollständig')}</small></span><span class="bp-status">${esc(statusLabels[order.status] || order.status)}</span>${order.nextAction?`<small>${esc(order.nextAction)}</small>`:''}</button></td></tr>`).join('') : ''
			return main + children
		}).join('')
		const colspan = columns.length + 1
		const head = death
			? `<div class="bp-page-head"><div><p class="bp-eyebrow">Fallführung</p><h2>Sterbefälle</h2></div><button class="bp-primary" id="new-case">Neuen Sterbefall anlegen</button></div>`
			: `<div class="bp-page-head"><div><p class="bp-eyebrow">${kind === 'AUFTRAG' ? 'Aufträge ohne Sterbefall' : 'Bestattungsvorsorge'}</p><h2>${plural}</h2></div><button class="bp-primary" id="new-kind-case" data-new-case-kind="${kind}">${kind === 'AUFTRAG' ? 'Neuen Auftrag anlegen' : 'Neue Vorsorge anlegen'}</button></div>`
		const searchPlaceholder = death ? 'Fall-, Nebenauftragsnummer, Name, Status oder Notiz …' : (kind === 'AUFTRAG' ? 'Auftragsnummer, Kunde, Status oder Notiz …' : 'Vorsorgenummer, Name, Status oder Notiz …')
		const sideOrderSelect = death ? `<select id="case-side-order-filter" aria-label="Nebenaufträge filtern">${sideOrderFilters.map(([value,label])=>`<option value="${value}" ${String(search.sideOrders||'ALL')===value?'selected':''}>${label}</option>`).join('')}</select>` : ''
		return `${head}<div class="bp-saved-filters" aria-label="Gespeicherte Ansichten">${views.map(([key,label])=>`<button type="button" class="bp-secondary ${search.view===key?'active':''}" data-case-view="${key}">${label}</button>`).join('')}</div><div class="bp-toolbar"><input id="case-search" value="${esc(state.query)}" placeholder="${searchPlaceholder}" aria-label="${death ? 'Fälle und Nebenaufträge durchsuchen' : `${plural} durchsuchen`}"><select id="case-branch-filter" aria-label="Niederlassung filtern"><option value="ALL">Alle Niederlassungen</option>${branches}</select>${sideOrderSelect}<span>${search.total ?? rows.length} ${death ? 'Fälle' : (Number(search.total ?? rows.length) === 1 ? CASE_KIND_LABELS[kind] : plural)}</span></div>${ctx.caseListFilterBar ? ctx.caseListFilterBar() : ''}<section class="bp-panel bp-table bp-case-table"><table><thead><tr>${columns.map((column) => `<th>${column}</th>`).join('')}<th><span class="hidden-visually">Aktionen</span></th></tr></thead><tbody>${tableRows || `<tr><td colspan="${colspan}" class="bp-empty">${death ? 'Keine passenden Fälle gefunden.' : `Keine passenden ${plural} gefunden.`}</td></tr>`}</tbody></table><div class="bp-pagination"><button class="bp-secondary" data-case-page="previous" ${page<=1?'disabled':''}>Zurück</button><b>Seite ${page} von ${pages}</b><button class="bp-secondary" data-case-page="next" ${page>=pages?'disabled':''}>Weiter</button></div></section>`
	}

	async function loadCaseSearch(reset = false) {
		if (reset) state.caseSearch.offset = 0
		const request = ++searchRequest; const view = state.caseSearch.view || 'ALL'; const kind = normalizeCaseKind(state.caseSearch.kind)
		if (view === 'SIDE_OPEN' && kind !== 'STERBEFALL') state.caseSearch.view = 'ALL'
		const sideOrders = kind !== 'STERBEFALL' ? 'ALL' : (view === 'SIDE_OPEN' ? 'OPEN' : (state.caseSearch.sideOrders || 'ALL'))
		const params = new URLSearchParams({ query: state.query || '', status: view === 'CLOSED' ? 'ABGESCHLOSSEN' : (['OPEN','MY_OPEN','SIDE_OPEN'].includes(view) ? 'OPEN' : 'ALL'), branch: state.caseSearch.branch || 'ALL', responsible: view === 'MY_OPEN' ? currentUser() : 'ALL', sideOrders, labels: (state.caseSearch.labels || []).join(','), kind, limit: String(state.caseSearch.limit || 25), offset: String(state.caseSearch.offset || 0) })
		const result = await ctx.api(`${ctx.apiBase}/cases/search?${params}`, { loadingLabel: `${CASE_KIND_PLURALS[kind]} werden gesucht …` })
		if (request !== searchRequest) return false
		state.caseSearch = { ...state.caseSearch, ...result }
		const merged = new Map(state.cases.map((item) => [Number(item.id), item])); result.items.forEach((item) => merged.set(Number(item.id), item)); state.cases = [...merged.values()]
		return true
	}

	function bindCaseSearch() {
		const search = document.getElementById('case-search')
		if (search) search.addEventListener('input', (event) => { state.query = event.target.value; clearTimeout(search._searchTimer); search._searchTimer = setTimeout(async()=>{ try { if(await loadCaseSearch(true)){render();const refreshed=document.getElementById('case-search');refreshed?.focus();refreshed?.setSelectionRange(refreshed.value.length,refreshed.value.length)} } catch(error){notifyError(error.message)} },280) })
		document.querySelectorAll('[data-case-view]').forEach((button)=>button.addEventListener('click',async()=>{state.caseSearch.view=button.dataset.caseView;if(button.dataset.caseView==='SIDE_OPEN')state.caseSearch.sideOrders='OPEN';try{await loadCaseSearch(true);render()}catch(error){notifyError(error.message)}}))
		document.getElementById('case-branch-filter')?.addEventListener('change',async(event)=>{state.caseSearch.branch=event.target.value;try{await loadCaseSearch(true);render()}catch(error){notifyError(error.message)}})
		document.getElementById('case-side-order-filter')?.addEventListener('change',async(event)=>{state.caseSearch.sideOrders=event.target.value;if(state.caseSearch.view==='SIDE_OPEN'&&event.target.value!=='OPEN')state.caseSearch.view='ALL';try{await loadCaseSearch(true);render()}catch(error){notifyError(error.message)}})
		document.querySelectorAll('[data-case-page]').forEach((button)=>button.addEventListener('click',async()=>{const step=button.dataset.casePage==='next'?1:-1;state.caseSearch.offset=Math.max(0,(state.caseSearch.offset||0)+step*(state.caseSearch.limit||25));try{await loadCaseSearch(false);render()}catch(error){notifyError(error.message)}}))
		document.getElementById('new-kind-case')?.addEventListener('click', (event) => { const kind = event.currentTarget.dataset.newCaseKind; if (['AUFTRAG', 'VORSORGE'].includes(normalizeCaseKind(kind))) caseCreate.open(normalizeCaseKind(kind)).catch((error) => notifyError(error.message)); else showNewKindCase(kind) })
	}

	/**
	 * 0.89.7: Auftrag ohne Sterbefall bzw. Vorsorge anlegen – kurze Abfrage der Pflichtangaben, danach öffnet sich die Akte.
	 * Auftrag: Auftragsart (Customizing → Auftragsarten); verlangt sie die verstorbene Person (Überführung, Urnenbeisetzung),
	 * werden Verstorbene/r und Auftraggeber getrennt erfasst, sonst nur der Kunde (Nachname oder Firma genügt). Der Kunde bzw.
	 * Auftraggeber wird als Auftraggeber im Auftrag vorbelegt. Vorsorge: Vor-, Nachname und Geburtsdatum (vorsorgende Person
	 * ist zugleich Vertragspartner/in).
	 */
	function showNewKindCase(kindValue) {
		const kind = normalizeCaseKind(kindValue)
		if (kind === 'STERBEFALL') return
		const order = kind === 'AUFTRAG'
		const types = orderTypes().filter((type) => type.active !== false)
		if (order && !types.length) { notifyError('Es ist keine Auftragsart eingerichtet. Bitte unter Customizing → Auftragsarten anlegen.'); return }
		const branches = (state.branches || []).filter((entry) => entry.active)
		const branchSelect = branches.length ? `<label><span>Niederlassung</span><select name="branch">${branches.map((entry) => `<option value="${esc(entry.key)}">${esc(entry.name)}</option>`).join('')}</select></label>` : ''
		const typeSelect = order ? `<label class="bp-span-2"><span>Auftragsart</span><select name="orderType" required>${types.map((type) => `<option value="${esc(type.key)}" data-requires-deceased="${type.requiresDeceased ? '1' : ''}">${esc(type.label)}</option>`).join('')}</select></label>` : ''
		const customer = `<label data-new-kind-customer><span>Nachname oder Firma</span><input name="lastName" required maxlength="100" autocomplete="off"></label><label data-new-kind-customer><span>Vorname <small>(bei Firmen leer lassen)</small></span><input name="firstName" maxlength="100" autocomplete="off"></label>`
		const deceased = `<fieldset class="bp-span-2 bp-new-kind-deceased" data-new-kind-deceased hidden><legend>Verstorbene Person</legend><div class="bp-form-grid bp-new-kind-grid"><label><span>Vorname</span><input name="deceasedFirstName" maxlength="100" autocomplete="off"></label><label><span>Nachname</span><input name="deceasedLastName" maxlength="100" autocomplete="off"></label><label><span>Sterbedatum</span><input name="dateOfDeath" type="date"></label></div></fieldset>`
		const nameFields = order
			? `${deceased}<p class="bp-span-2 bp-muted" data-new-kind-client-hint hidden>Auftraggeber/in (z. B. Angehörige oder ein anderes Bestattungsunternehmen):</p>${customer}`
			: `<label><span>Vorname</span><input name="firstName" required maxlength="100" autocomplete="off"></label><label><span>Nachname</span><input name="lastName" required maxlength="100" autocomplete="off"></label><label><span>Geburtsdatum</span><input name="dateOfBirth" type="date" required></label>`
		const hint = order ? 'Die Auftragsnummer beginnt mit „A-“. Leistungen, Auftrag und Rechnung erfassen Sie danach in der Akte.' : 'Die Vorsorgenummer beginnt mit „V-“. Das Geburtsdatum hilft, die Vorsorge im Sterbefall sicher zu finden.'
		document.getElementById('bestatter-app')?.insertAdjacentHTML('beforeend', `<div class="bp-modal" role="dialog" aria-modal="true" aria-labelledby="new-kind-case-title"><form id="new-kind-case-form" class="bp-modal-card"><div class="bp-panel-head"><div><p class="bp-eyebrow">${esc(CASE_KIND_LABELS[kind])}</p><h2 id="new-kind-case-title">${order ? 'Neuen Auftrag anlegen' : 'Neue Vorsorge anlegen'}</h2><p class="bp-muted">${esc(hint)}</p></div></div><div class="bp-form-grid bp-new-kind-grid">${typeSelect}${nameFields}${branchSelect}</div><div class="bp-actions"><button type="button" class="bp-secondary" data-close-modal>Abbrechen</button><button type="submit" class="bp-primary">Anlegen</button></div></form></div>`)
		const modal = [...document.querySelectorAll('.bp-modal')].pop()
		const form = modal.querySelector('form')
		modal.querySelector('[data-close-modal]').onclick = () => modal.remove()
		const requiresDeceased = () => Boolean(form.elements.orderType?.selectedOptions?.[0]?.dataset.requiresDeceased)
		const syncType = () => {
			if (!order) return
			const needs = requiresDeceased()
			form.querySelector('[data-new-kind-deceased]').hidden = !needs
			form.querySelector('[data-new-kind-client-hint]').hidden = !needs
			form.elements.deceasedFirstName.required = needs; form.elements.deceasedLastName.required = needs
		}
		form.elements.orderType?.addEventListener('change', syncType); syncType()
		form.querySelector('input,select')?.focus()
		const token = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replaceAll('-', '') : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`
		form.onsubmit = async (event) => {
			event.preventDefault()
			const values = Object.fromEntries(new FormData(form).entries())
			const trim = (value) => String(value || '').trim()
			const needs = order && requiresDeceased()
			// Kunde bzw. Auftraggeber: als Auftraggeber im Auftrag vorbelegen (Vorsorge: die vorsorgende Person selbst)
			const client = { order_client_name: trim(values.lastName), order_client_first_name: trim(values.firstName), order_client_relation: order ? (trim(values.firstName) ? 'Kunde' : 'Firma') : 'Selbst' }
			const masterData = { first_name: needs ? trim(values.deceasedFirstName) : trim(values.firstName), last_name: needs ? trim(values.deceasedLastName) : trim(values.lastName), branch: String(values.branch || ''), responsible_employee: currentUser(), status: 'NEU', ...client }
			if (order && !trim(values.firstName) && trim(values.lastName)) { masterData.order_client_company = trim(values.lastName); masterData.order_client_name = '' }
			if (needs && values.dateOfDeath) masterData.date_of_death = String(values.dateOfDeath)
			if (!order) masterData.date_of_birth = String(values.dateOfBirth || '')
			const body = new URLSearchParams({ caseKind: kind, orderType: String(values.orderType || ''), firstName: masterData.first_name, lastName: masterData.last_name, branch: masterData.branch, responsibleEmployee: masterData.responsible_employee, masterData: JSON.stringify(masterData), creationToken: token })
			try {
				const created = await ctx.api(ctx.urls.cases, { method: 'POST', body, feedback: `${CASE_KIND_LABELS[kind]} wurde angelegt.` })
				modal.remove()
				state.cases = [created, ...state.cases.filter((item) => Number(item.id) !== Number(created.id))]
				if (ctx.openCaseById) await ctx.openCaseById(created.id)
				else render()
			} catch (error) { notifyError(error.message) }
		}
	}

	function overview() {
		const openTasks = (state.records.task || []).filter((item) => item.status !== 'ERLEDIGT').length
		const externalAppointments = (state.records.schedule || []).filter((item) => item.data?.scheduleKind === 'EXTERNAL_APPOINTMENT').length
		return `<section class="bp-hero"><div><p class="bp-eyebrow">Mein Arbeitstag</p><h2>Arbeitsübersicht</h2><p>Fälle, Aufgaben, interne Tätigkeiten und externe Fixtermine aus der Bestatter-Fallakte und Nextcloud.</p></div></section><section class="bp-metrics"><article><strong>${state.dashboard.openCases || state.cases.length}</strong><span>Aktive Fälle</span></article><article><strong>${openTasks}</strong><span>Offene Aufgaben</span></article><article><strong>${(state.records.schedule || []).length}</strong><span>Termine (${externalAppointments} extern)</span></article></section>`
	}

	function dashboardView() {
		const today = localDay()
		const tasks = state.records.task || []
		const events = state.records.schedule || []
		const openTasks = tasks.filter((item) => item.status !== 'ERLEDIGT')
		const day = state.dashboardDate && state.dashboardDateChosenOn === today ? state.dashboardDate : today // 0.92.21: gewählter Tag gilt nur am selben Tag
		const month = new Date(`${day}T12:00:00`)
		const first = new Date(month.getFullYear(), month.getMonth(), 1)
		const offset = (first.getDay() + 6) % 7
		const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
		const cells = Array.from({ length: offset }, () => '<i></i>')
		for (let date = 1; date <= days; date++) {
			const key = localDay(new Date(month.getFullYear(), month.getMonth(), date, 12))
			const count = openTasks.filter((item) => recordDay(item.date) === key).length + events.filter((item) => recordDay(item.date) === key).length
			cells.push(`<button class="bp-cal-day ${key === day ? 'selected' : ''} ${key === today ? 'today' : ''}" data-calendar-date="${key}">${date}${count ? `<b>${count}</b>` : ''}</button>`)
		}
		const selected = [...openTasks.map((item) => ({ ...item, kind: 'Aufgabe' })), ...events.map((item) => ({ ...item, kind: 'Termin' }))].filter((item) => recordDay(item.date) === day)
		const personal = state.personalDay || { counts: {}, tasksToday: [], overdueTasks: [], schedulesToday: [], nextTasks: [] }
		const workload = (personal.nextTasks?.length ? personal.nextTasks : openTasks).slice().sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999'))).slice(0, 20)
		const rows = workload.length ? workload.map((item) => `<button type="button" class="bp-work-item" data-dashboard-record-type="task" data-dashboard-record-id="${Number(item.id)}" aria-label="Aufgabe ${esc(item.title)} bearbeiten"><span></span><div><b>${recordCaseNumber(item) ? `<span class="bp-case-number">Fall ${esc(recordCaseNumber(item))}</span>` : ''}${esc(item.title)}</b><small>${esc(item.data?.description || 'Keine Beschreibung hinterlegt.')}</small><div class="bp-dashboard-record-meta"><em>F\u00e4llig: ${esc(formatRecordDate(item.date))}</em><em>Zust\u00e4ndig: ${esc(item.assigneeName || item.data?.assigneeName || item.assigneeUid || item.data?.assigneeUid || 'nicht festgelegt')}</em><span class="bp-record-badges">${recordBadges(item, 'task')}</span></div></div></button>`).join('') : '<p class="bp-empty">Keine offenen Aufgaben.</p>'
		// 0.88.1: unbesetzte Rollen der Abläufe einmal zentral melden (nur Administratoren, ausblendbar)
		return `${ctx.roleNoticeView ? ctx.roleNoticeView() : ''}${ctx.appUpdateNotice ? ctx.appUpdateNotice() : ''}<section class="bp-hero"><div><p class="bp-eyebrow">Mein Arbeitstag</p><h2>Arbeits\u00fcbersicht</h2><p>Eigene Aufgaben, interne Tätigkeiten und externe Fixtermine aus Nextcloud Tasks und Kalender.</p></div></section>
		<section class="bp-metrics"><article><strong>${personal.counts?.openCases ?? state.dashboard.openCases ?? 0}</strong><span>Meine offenen F\u00e4lle</span></article><article><strong>${personal.counts?.tasksToday ?? 0}</strong><span>Meine Aufgaben heute</span></article><article><strong>${personal.counts?.overdueTasks ?? 0}</strong><span>\u00dcberf\u00e4llige Aufgaben</span></article><article><strong>${personal.counts?.schedulesToday ?? 0}</strong><span>Termine heute</span></article></section>
		${ctx.precareReviewsPanel ? ctx.precareReviewsPanel() : ''}
		<section class="bp-mobile-quick" aria-label="Mobile Tages\u00fcbersicht"><h3>Heute schnell im Blick</h3>${[...(personal.overdueTasks || []), ...(personal.tasksToday || []), ...(personal.schedulesToday || [])].slice(0, 12).map((item) => { const type = item.type || 'task'; return `<button type="button" data-dashboard-record-type="${esc(type)}" data-dashboard-record-id="${Number(item.id)}"><b>${esc(item.title)}</b><span class="bp-mobile-record-meta"><small>${esc(item.caseNumber || 'Ohne Fall')} · ${esc(formatRecordDate(item.date))}</small><span class="bp-record-badges">${recordBadges(item, type)}</span></span>${ctx.recordResourceChips ? ctx.recordResourceChips(item, type) : ''}</button>` }).join('') || '<p class="bp-empty">Heute sind keine pers\u00f6nlichen Aktivit\u00e4ten vorhanden.</p>'}</section>
		<div class="bp-dashboard-grid"><section class="bp-panel"><div class="bp-panel-head"><div><p class="bp-eyebrow">Aufgaben</p><h3>Arbeitsvorrat</h3></div><button class="bp-secondary" data-view="task">Alle Aufgaben</button></div><div class="bp-work-list">${rows}</div></section>
		<section class="bp-panel"><div class="bp-panel-head"><div><p class="bp-eyebrow">Termine und Fristen</p><h3>Kalender</h3></div><button class="bp-secondary" data-view="schedule">Alle Termine</button></div><div class="bp-calendar"><b>${month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</b><div class="bp-calendar-grid"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>${cells.join('')}</div><div class="bp-day-agenda"><h3>${selected.length} Eintr\u00e4ge</h3>${selected.length ? selected.map((item) => { const type = item.kind === 'Termin' ? 'schedule' : 'task'; return `<button type="button" class="bp-agenda-item" data-dashboard-record-type="${type}" data-dashboard-record-id="${Number(item.id)}"><b>${recordCaseNumber(item) ? `Fall ${esc(recordCaseNumber(item))} · ` : ''}${esc(item.kind)}: ${esc(item.title)}</b><span class="bp-agenda-meta"><small>${esc(formatRecordDate(item.date))}</small><span class="bp-record-badges">${recordBadges(item, type)}</span></span>${ctx.recordResourceChips ? ctx.recordResourceChips(item, type) : ''}</button>` }).join('') : '<p class="bp-muted">F\u00fcr diesen Tag sind keine Aufgaben oder Termine vorhanden.</p>'}</div></div></section></div>`
	}

	function caseOverview() {
		const item = state.currentCase
		const data = item.masterData || {}
		const completeness = state.caseCompleteness
		const notices = burialGuidance(state)
		const guidance = notices.length ? `<aside class="bp-compliance-note"><b>Bestattungsvariante – offene Entscheidungen</b><ul>${notices.map((notice)=>`<li>${esc(notice.text)}${notice.ruleId?` <button type="button" class="bp-secondary" data-burial-defer="${Number(notice.ruleId)}">Später entscheiden</button>`:''}</li>`).join('')}</ul></aside>` : ''
		const completenessSection = completeness?.cancelled
			? `<section class="bp-panel bp-completeness bp-completeness-cancelled" aria-labelledby="case-completeness-title"><div class="bp-panel-head"><div><p class="bp-eyebrow">Prozessqualität</p><h3 id="case-completeness-title">Auftrag storniert</h3></div><span class="bp-status">Storniert</span></div><p class="bp-muted">Der Auftrag wurde storniert. Die Vollständigkeitsprüfung entfällt für diesen Fall.</p></section>`
			: completeness?.closedWithoutInvoice
				? `<section class="bp-panel bp-completeness bp-completeness-cancelled" aria-labelledby="case-completeness-title"><div class="bp-panel-head"><div><p class="bp-eyebrow">Prozessqualität</p><h3 id="case-completeness-title">Auftrag abgeschlossen</h3></div><span class="bp-status">Abgeschlossen</span></div><p class="bp-muted">Der Auftrag wurde ohne weitere Rechnungsstellung als erledigt markiert${data.order_closed_reason ? `: ${esc(data.order_closed_reason)}` : '.'} Die Vollständigkeitsprüfung entfällt für diesen Fall.</p></section>`
				: `<section class="bp-panel bp-completeness" aria-labelledby="case-completeness-title"><div class="bp-panel-head"><div><p class="bp-eyebrow">Prozessqualität</p><h3 id="case-completeness-title">Vollständigkeit ${completeness?.percentage ?? 0} %</h3></div><span class="bp-status ${completeness?.ready ? 'ready' : ''}">${completeness?.ready ? 'Vollständig' : 'Offene Angaben'}</span></div><div class="bp-completeness-grid">${completeness?.phases?.map((phase) => `<article class="bp-completeness-phase ${phase.ready ? 'ready' : ''}"><div><b>${esc(phase.label)}</b><span>${phase.complete} von ${phase.required} vollständig</span></div><progress max="100" value="${phase.percentage}">${phase.percentage} %</progress>${!phase.ready ? `<ul>${phase.checks.filter((check) => !check.complete).map((check) => `<li>${esc(check.label)}</li>`).join('')}</ul>` : '<small>Alle Voraussetzungen erfüllt.</small>'}</article>`).join('') || '<p class="bp-muted">Prüfung wird geladen.</p>'}</div></section>`
		// Befund #15: bestatter_cases.status (Fallstatus) und masterData.order_status (Auftragsstatus)
		// laufen unabhängig voneinander; CommercialStateService::state() erkennt eine Abweichung
		// bereits selbst (statusInconsistent). Rein additiver Hinweis, löst nichts automatisch auf.
		const protection = state.caseServices?.contractProtection || {}
		const statusWarning = protection.statusInconsistent
			? `<aside class="bp-compliance-note"><b>Status-Hinweis</b><p>Fallstatus und Auftragsstatus stimmen aktuell nicht überein (gespeicherter Auftragsstatus „${esc(protection.storedOrderStatus || '')}“, ermittelt „${esc(protection.effectiveOrderStatus || '')}“). Beim nächsten Öffnen des Reiters „Auftrag“ wird der Auftragsstatus automatisch nachgezogen; bitte bei Bedarf dort kurz prüfen.</p></aside>`
			: ''
		// 0.89.7: Herkunft (Vorsorge/Auftrag), passende Vorsorge, Vorsorgestand bzw. „Als Sterbefall weiterführen“
		return `${caseKindOf(item) === 'STERBEFALL' ? glance.caseAtAGlance() : ''}${ctx.caseKindOverview ? ctx.caseKindOverview() : ''}${ctx.caseNotesPinnedAside ? ctx.caseNotesPinnedAside() : ''}${guidance}${statusWarning}${ctx.processOverviewCard ? ctx.processOverviewCard() : ''}${completenessSection}<section class="bp-case-summary"><article><p class="bp-eyebrow">Auftrag / KVA</p><h3>${esc(data.order_status || 'Noch nicht angelegt')}</h3><button class="bp-primary" data-case-tab="order">Auftrag öffnen</button></article>${glance.caseTasksCard()}${ctx.caseNotesSummaryCard ? ctx.caseNotesSummaryCard() : ''}</section>${caseKindOf(item) === 'STERBEFALL' ? sideOrdersPanel() : ''}`
	}

	function sideOrdersPanel() {
		const orders = state.sideOrders || []
		const statusLabels = { ENTWURF: 'Entwurf', BEAUFTRAGT: 'Beauftragt', ABGESCHLOSSEN: 'Abgeschlossen', STORNIERT: 'Storniert' }
		const editFields = (order = {}) => `<div class="bp-form-grid"><label><span>Vorname</span><input name="firstName" value="${esc(order.firstName || '')}" autocomplete="given-name"></label><label><span>Nachname</span><input name="lastName" value="${esc(order.lastName || '')}" required autocomplete="family-name"></label><label><span>Straße</span><input name="street" value="${esc(order.street || '')}" autocomplete="street-address"></label><label><span>PLZ / Ort</span><input name="postalCity" value="${esc(order.postalCity || '')}"></label><label><span>Land</span><input name="country" value="${esc(order.country || 'Deutschland')}" autocomplete="country-name"></label><label><span>Beziehung zum/zur Verstorbenen</span><input name="relation" value="${esc(order.relation || 'Sonstige')}"></label><label><span>Telefon</span><input name="phone" value="${esc(order.phone || '')}" type="tel"></label><label><span>E-Mail</span><input name="email" value="${esc(order.email || '')}" type="email"></label><label><span>Benötigt bis</span><input name="requiredBy" value="${esc(String(order.requiredBy || '').slice(0, 16))}" type="datetime-local"></label></div>`
		const active = orders.find((order) => Number(order.id) === Number(state.activeSideOrderId || 0)) || null
		if (!active && state.activeSideOrderId) { state.activeSideOrderId = 0; state.sideOrderView = 'list' }
		const rows = orders.map((order) => `<tr class="${Number(order.id)===Number(state.activeSideOrderId)?'is-selected':''} ${order.status==='STORNIERT'?'is-cancelled':''}"><td data-label="Auftragsnummer"><button type="button" class="bp-side-order-select" data-select-side-order="${Number(order.id)}" aria-pressed="${Number(order.id)===Number(state.activeSideOrderId)}">${esc(order.sideOrderNumber)}</button></td><td data-label="Auftraggeber">${esc(`${order.firstName} ${order.lastName}`.trim() || 'nicht vollständig')}</td><td data-label="Status"><span class="bp-status">${esc(statusLabels[order.status] || order.status)}</span></td><td data-label="Benötigt bis">${order.requiredBy?esc(formatRecordDate(order.requiredBy)):'–'}</td></tr>`).join('')
		let detail = ''
		if (active) {
			const id = Number(active.id), draft = active.status === 'ENTWURF', commissioned = active.status === 'BEAUFTRAGT'
			const subnav = `<div class="bp-subtabs bp-side-order-tabs" aria-label="Bereiche des Nebenauftrags"><button type="button" class="${state.sideOrderView==='header'?'active':''}" data-side-order-view="header">Kopfdaten</button><button type="button" class="${state.sideOrderView==='positions'?'active':''}" data-side-order-view="positions" ${active.status==='STORNIERT'?'disabled':''}>Positionen</button><button type="button" class="${state.sideOrderView==='finances'?'active':''}" data-side-order-view="finances" ${commissioned||active.status==='ABGESCHLOSSEN'?'':'disabled'}>Finanzen / Abrechnung</button></div>`
			const contextHead = `<div class="bp-side-order-context"><div><p class="bp-eyebrow">Nebenauftrag ${esc(active.sideOrderNumber)}</p><h3>${esc(`${active.firstName} ${active.lastName}`.trim())}</h3><small>${esc(active.relation || 'Beziehung nicht angegeben')} · ${esc(statusLabels[active.status] || active.status)}</small></div><button type="button" class="bp-secondary" data-side-order-list>Zur Nebenauftragsübersicht</button></div>`
			if (state.sideOrderView === 'positions') detail = `${contextHead}${subnav}${ctx.serviceSelectionPanel()}`
			else if (state.sideOrderView === 'finances') detail = `${contextHead}${subnav}${ctx.financesPanel()}`
			else {
				const commission = draft ? `<button type="button" class="bp-primary" data-side-order-status="BEAUFTRAGT" data-side-order-id="${id}">Beauftragen</button>` : ''
				const close = commissioned ? `<button type="button" class="bp-primary" data-side-order-status="ABGESCHLOSSEN" data-side-order-id="${id}">Abschließen</button>` : ''
				const cancel = ['ENTWURF','BEAUFTRAGT'].includes(active.status) ? `<button type="button" class="bp-danger" data-cancel-side-order="${id}">Stornieren</button>` : ''
				const headerBody = draft ? `<form class="side-order-edit-form" data-side-order-id="${id}">${editFields(active)}<div class="bp-row-actions"><button class="bp-primary">Kopfdaten speichern</button><span class="bp-card-state" aria-live="polite"></span></div></form>` : `<dl class="bp-side-order-data"><div><dt>Anschrift</dt><dd>${esc([active.street,active.postalCity,active.country].filter(Boolean).join(', ')||'nicht vollständig')}</dd></div><div><dt>Telefon</dt><dd>${esc(active.phone||'–')}</dd></div><div><dt>E-Mail</dt><dd>${esc(active.email||'–')}</dd></div><div><dt>Benötigt bis</dt><dd>${active.requiredBy?esc(formatRecordDate(active.requiredBy)):'–'}</dd></div></dl>`
				detail = `${contextHead}${subnav}<section class="bp-field-section bp-side-order-detail">${headerBody}<div class="bp-row-actions">${commission}${close}${cancel}</div></section>`
			}
		}
		const list = `<div class="bp-table-scroll bp-side-order-overview"><table><thead><tr><th>Auftragsnummer</th><th>Auftraggeber</th><th>Status</th><th>Benötigt bis</th></tr></thead><tbody>${rows||'<tr><td colspan="4" class="bp-empty">Noch keine Nebenaufträge erfasst.</td></tr>'}</tbody></table></div>`
		const createDisabled = ['ABGESCHLOSSEN','STORNIERT'].includes(String(state.currentCase?.status||''))
		return `<section class="bp-panel bp-side-orders" id="side-orders"><div class="bp-panel-head"><div><p class="bp-eyebrow">Weitere Auftraggeber</p><h3>Nebenaufträge</h3><p class="bp-muted">Zusätzliche Bestellungen Dritter werden getrennt vom Hauptauftrag geführt, bleiben aber diesem Sterbefall zugeordnet.</p></div><span class="bp-status">${orders.length} vorhanden · ${orders.filter((order)=>['ENTWURF','BEAUFTRAGT'].includes(order.status)).length} offen</span></div>${list}${detail?`<div class="bp-side-order-workspace">${detail}</div>`:''}<details class="bp-side-order-create" ${createDisabled?'hidden':''}><summary>Nebenauftrag anlegen</summary><form id="side-order-form">${editFields()}<div class="bp-row-actions"><button type="button" class="bp-secondary" data-close-side-order-create>Abbrechen</button><button type="submit" class="bp-primary">Nebenauftrag anlegen</button><span class="bp-card-state" id="side-order-save-state" aria-live="polite"></span></div></form></details>${createDisabled?'<p class="bp-warning">In abgeschlossenen oder stornierten Fällen können keine neuen Nebenaufträge angelegt werden.</p>':''}</section>`
	}

	function bindSideOrders() {
		const load = () => ctx.loadSideOrders(state.currentCase.id)
		ctx.root.querySelector('#side-order-form')?.addEventListener('submit', async (event) => {
			event.preventDefault()
			const form = event.currentTarget; const status = form.querySelector('#side-order-save-state'); status.textContent = 'Speichert …'
			try { const created = await ctx.api(ctx.sideOrdersUrl(state.currentCase.id), { method: 'POST', feedback: false, body: new URLSearchParams({ data: JSON.stringify(Object.fromEntries(new FormData(form))) }) }); await load(); state.activeSideOrderId=Number(created.id);state.sideOrderView='header';ctx.notifySuccess('Nebenauftrag wurde angelegt.'); render() } catch (error) { status.textContent = error.message; status.dataset.state = 'error' }
		})
		ctx.root.querySelectorAll('.side-order-edit-form').forEach((form) => form.addEventListener('submit', async (event) => {
			event.preventDefault()
			const status = form.querySelector('.bp-card-state'); status.textContent = 'Speichert …'; status.dataset.state = 'saving'
			try { await ctx.api(`${ctx.apiBase}/side-orders/${form.dataset.sideOrderId}`, { method: 'PUT', feedback: false, body: new URLSearchParams({ data: JSON.stringify(Object.fromEntries(new FormData(form))) }) }); await load(); ctx.notifySuccess('Nebenauftrag wurde aktualisiert.'); render() } catch (error) { status.textContent = error.message; status.dataset.state = 'error' }
		}))
		ctx.root.querySelectorAll('[data-side-order-status]').forEach((button) => button.addEventListener('click', async () => {
			const target = button.dataset.sideOrderStatus
			const prompt = target === 'BEAUFTRAGT' ? 'Nebenauftrag verbindlich beauftragen? Auftraggeber und Positionen werden danach geschützt; Änderungen sind nur noch als begründeter Nachtrag möglich.' : 'Nebenauftrag abschließen? Dies ist erst nach Freigabe der Schlussrechnung möglich.'
			if (!await ctx.confirmAction(prompt, { title: target === 'BEAUFTRAGT' ? 'Nebenauftrag beauftragen' : 'Nebenauftrag abschließen', confirmLabel: target === 'BEAUFTRAGT' ? 'Beauftragen' : 'Abschließen' })) return
			try { await ctx.api(`${ctx.apiBase}/side-orders/${button.dataset.sideOrderId}/transition`, { method: 'POST', body: new URLSearchParams({ status: target }) }); await load(); render() } catch (error) { notifyError(error.message) }
		}))
		ctx.root.querySelectorAll('[data-cancel-side-order]').forEach((button) => button.addEventListener('click', async () => {
			if (!await ctx.confirmAction('Nebenauftrag wirklich stornieren?', { title: 'Nebenauftrag stornieren', confirmLabel: 'Stornieren', danger: true })) return
			try { await ctx.api(`${ctx.apiBase}/side-orders/${button.dataset.cancelSideOrder}/cancel`, { method: 'POST' }); await load(); render() } catch (error) { notifyError(error.message) }
		}))
		ctx.root.querySelectorAll('[data-select-side-order]').forEach((button)=>button.addEventListener('click',()=>{state.activeSideOrderId=Number(button.dataset.selectSideOrder);state.sideOrderView='header';render()}))
		ctx.root.querySelectorAll('[data-side-order-view]').forEach((button)=>button.addEventListener('click',async()=>{state.sideOrderView=button.dataset.sideOrderView;if(['positions','finances'].includes(state.sideOrderView))await ctx.loadCommercial();render()}))
		ctx.root.querySelectorAll('[data-side-order-list]').forEach((button)=>button.addEventListener('click',()=>{state.activeSideOrderId=0;state.sideOrderView='list';render()}))
		ctx.root.querySelector('[data-close-side-order-create]')?.addEventListener('click',()=>{const details=ctx.root.querySelector('.bp-side-order-create');if(details)details.open=false})
	}

	return { currentUser, assigneeOptions, listOptions, contactsByCategory, fieldType, field, masterDataForm, refreshMasterNeeds, syncRegistryDeadlineField, registryDeadlineHintText, caseList, overview, dashboardView, caseOverview, sideOrdersPanel, loadCaseSearch, bindCaseSearch, bindSideOrders, showNewKindCase, openCaseCreate: (kind) => caseCreate.open(kind) }
}
