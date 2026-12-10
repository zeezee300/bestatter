/* global OC */ import { createCasesModule } from './modules/cases.js'; import { createRecordsModule } from './modules/records.js'; import { createCommercialModule } from './modules/commercial.js'; import { createDocumentsModule } from './modules/documents.js'; import { createAdministrationModule } from './modules/administration.js'; import { createCustomizingModule } from './modules/customizing.js'; import { createUi } from './modules/ui.js'; import { createAssistantModule } from './modules/assistant.js'; import { readWorkspace, rememberWorkspace, restoreWorkspace } from './modules/workspace.js'; import { createMasterDataModule } from './modules/master-data.js'
import { createPaperlessModule } from './modules/paperless.js'
import { createOrderFormModule } from './modules/order-form.js'
import { createSetupPackageModule } from './modules/setup-package.js'; import { createAccountingModule } from './modules/accounting.js'
import { prepareDocumentMail, printNextcloudPdf } from './modules/document-actions.js'
import { createHelpModule } from './modules/help.js'
import { createProcessModule } from './modules/process.js'
import { createLabelsModule } from './modules/labels.js'; import { createPrecareModule } from './modules/precare.js'; import { createCaseNotesModule } from './modules/case-notes.js'
import { createDocumentKindsModule } from './modules/document-kinds.js'; import { loadStartupData, recordSinceDate, groupwareSyncChanged } from './modules/startup.js'; import { installTableFieldLabels } from './modules/a11y.js'
import { createNavigation } from './modules/navigation.js'; import { createAppUpdateModule } from './modules/app-update.js'
import { createCaseGuidance } from './modules/case-guidance.js'; import { createCaseDeletion } from './modules/case-deletion.js'; import { createDocumentTemplatesModule } from './modules/document-templates.js'; import { createOrderSignature } from './modules/order-signature.js'
import { UNSAVED_CASE_TABS, isUnsavedCase } from './modules/case-unsaved.js'; import { coalesce, runExclusive } from './modules/save-lock.js'; import { caseKindForView, viewForCaseKind, CASE_LIST_VIEWS, CASE_KIND_LABELS, caseKindOf, caseEyebrow, caseDisplayName, masterNamesMissing, masterNameNotice } from './modules/case-kinds.js'
(function () {
	'use strict'; const root = document.getElementById('bestatter-app'); if (!root) return
	const appVersion = root.dataset.appVersion || ''; const urls = {
		dashboard: root.dataset.dashboardUrl,
		team: root.dataset.teamUrl,
		cases: root.dataset.casesUrl,
		customizing: root.dataset.customizingUrl,
		schema: root.dataset.caseSchemaUrl,
	}; const apiBase = urls.cases.replace(/\/cases(?:$|[?].*)/, '')
	const recordUrl = (type) => `${apiBase}/records/${type}`
	const recordItemUrl = (id) => `${apiBase}/records/${id}`
	const articleUrl = () => `${apiBase}/articles`
	const caseServicesUrl = (caseId) => `${apiBase}/cases/${caseId}/services`
	const sideOrdersUrl = (caseId) => `${apiBase}/cases/${caseId}/side-orders`
	const commercialUrl = (caseId) => `${apiBase}/cases/${caseId}/commercial`
	const schedulePresetsUrl = () => `${apiBase}/schedule-presets`
	const schedulingUrl = () => `${apiBase}/scheduling`
	const documentTemplateUrl = () => `${apiBase}/document-templates`
	const documentTemplateOptionsUrl = () => `${apiBase}/document-template-options`
	const deregistrationTemplateUrl = () => `${apiBase}/deregistration-templates`
	const deregistrationUrl = (caseId) => `${apiBase}/cases/${caseId}/deregistrations`
	const documentUrl = (caseId, key) => `${apiBase}/cases/${caseId}/documents/${encodeURIComponent(key)}`
	const caseFilesUrl = (caseId) => `${apiBase}/cases/${caseId}/files`
	const allCaseFilesUrl = () => `${apiBase}/files`
	const branchUrl = () => `${apiBase}/branches`
	const invoiceSettingsUrl = () => `${apiBase}/invoice-settings`
	const actionsUrl = (recordId) => `${apiBase}/records/${recordId}/actions`
	const executeActionUrl = (recordId, actionKey) => `${actionsUrl(recordId)}/${encodeURIComponent(actionKey)}`
	const savedWorkspace = readWorkspace()
	const state = {
		dashboard: {},
		team: { currentUid: '', members: [] },
		cases: [],
		customizing: [],
		surchargeRules: [],
		burialVariantRules: [],
		articles: [],
		articleGroupRules: [], catalogGroups: [], catalogAreas: [], priceLists: [], articleTypes: [], taxClasses: [], selectionRules: [], funeralScopes: [], bomPricing: [], bomItemTypes: [], printModes: [], catalogAdminTab: 'articles', selectedPriceListId: 0,
		positionTypes: [],
		quantityUnits: [],
		allowedVatRates: [0, 7, 19],
		countryProfiles: [],
		caseServices: { items: [], totals: { netCents: 0, vatCents: 0, grossCents: 0 } },
		sideOrders: [], activeSideOrderId: 0, sideOrderView: 'list', expandedCaseIds: {},
		commercial: { documents: [], invoices: [], incomingInvoices: { items: [], statuses: [], classifications: [], units: [] }, billingCheck: { result: 'OK', exceptions: [] }, statuses: { service: [], billability: [] } },
		serviceDraft: {},
		contractAmendmentReason: '', contractAmendmentCaseId: 0,
		schedulePresets: [],
		scheduling: { types: [], resources: [] },
		documentTemplates: [],
		documentTemplateOptions: { files: [], subfolders: [], requiredFields: [] },
		deregistrationTemplates: [],
		caseFiles: { folders: [], documentTypes: [], files: [] },
		businessMailAvailability: { enabled: false, sender: '', reason: 'Geschäfts-Postfach wird geprüft.' },
		businessMailHistory: [],
		businessMailCaseId: 0,
		deregistrationMailHistory: [],
		deregistrationMailCaseId: 0,
		allCaseFiles: [],
		branches: [],
		invoiceSettings: { prefix: 'RE', pattern: '{PREFIX}-{YYYY}-{SEQ}', sequenceLength: 6, sequenceScope: 'YEAR_GLOBAL', caseReference: true, zugferdEnabled: true, zugferdVersion: '2.5.2', zugferdProfile: 'EN16931', xrechnungEnabled: false, normativeValidationRequired: false, qrEnabled: true, preview: 'RE-2026-000001' },
		assistantConfiguration: { guidedCaptureEnabled: true, speechInputEnabled: true, assistantEnabled: true, providers: { speechToText: false, textToText: false } },
		installationSettings: null, retentionPolicy: null, retentionPreview: null, auditIntegrity: null, operationsCockpit: null, backupOperations: null, onboarding: null,
		paperlessInbox: { enabled: false, mode: 'OFF', items: [], manualFallback: true }, paperlessConfiguration: null,
		assistantCapture: null,
		assistantSidebar: { open: false, command: '', caseId: Number(globalThis.localStorage?.getItem('bestatter-assistant-case-id') || 0), preview: null },
		help: { available: false, open: false, pending: false, draft: '', entries: [] },
		personalDay: { openCases: [], tasksToday: [], overdueTasks: [], schedulesToday: [], nextTasks: [], counts: { openCases: 0, tasksToday: 0, overdueTasks: 0, schedulesToday: 0 } },
		caseCompleteness: null,
		systemCheck: null,
		records: { task: [], schedule: [], document: [], contact: [], case_contact: [], deregistration: [], activity: [] },
		view: savedWorkspace.view, caseTab: String(savedWorkspace.caseTab || 'overview'),
		masterTab: String(savedWorkspace.masterTab || 'Personendaten'), customizingTab: String(savedWorkspace.customizingTab || 'processes'),
		currentCase: null, currentCaseId: Number(savedWorkspace.caseId || 0), administrationTab: String(savedWorkspace.administrationTab || 'onboarding'), masterDataTab: String(savedWorkspace.masterDataTab || 'branches'),
		serviceQuery: '', serviceCostType: 'ALL', serviceArticleGroup: 'ALL', serviceItemType: 'ALL', serviceArea: 'ALL', serviceArticleType: 'ALL',
		serviceSelectedOnly: false, serviceCatalogOpen: false, servicePage: 1, servicePageSize: 20, serviceCatalogScrollTop: 0, serviceCatalogDialogScrollTop: 0,
		newCase: false,
		caseCreationToken: null,
		createInFlight: false,
		showCompletedTasks: false,
		showCompletedSchedules: false, recordHistory: { task: false, schedule: false }, showTechnicalHistory: false, showTechnicalFiles: false,
		taskFilters: { caseId: 'ALL', branch: 'ALL', assignee: 'ALL', status: 'ALL', role: 'ALL' },
		taskSort: 'DUE_ASC',
		scheduleFilters: { caseId: 'ALL', branch: 'ALL', status: 'ALL', kind: 'ALL' },
		scheduleSort: 'DATE_ASC',
		documentFilters: { caseId: 'ALL', branch: 'ALL', status: 'ALL', title: 'ALL', query: '' },
		documentSort: 'DATE_DESC',
		query: '',
		caseSearch: { items: [], total: 0, limit: 25, offset: 0, view: 'ALL', branch: 'ALL', sideOrders: 'ALL', labels: [], kind: caseKindForView(savedWorkspace.view) || 'STERBEFALL' },
		labels: null,
		reportFilters: { from: '', to: '', branch: 'ALL' },
		reportSummary: null,
		valueListKey: globalThis.localStorage?.getItem('bestatter:value-list-key') || '',
		process: null, processAdmin: null, processDraft: null, processDraftDirty: false, processPhaseOpen: 0,
		processAdminKey: globalThis.localStorage?.getItem('bestatter:process-admin-key') || '',
		processHideDone: globalThis.localStorage?.getItem('bestatter:process-hide-done') === '1',
		dashboardDate: /^\d{4}-\d{2}-\d{2}$/.test(String(savedWorkspace.dashboardDate || '')) ? String(savedWorkspace.dashboardDate) : new Date().toISOString().slice(0, 10),
	}
	const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
		'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
	}[char]))
	const ui = createUi(root, esc)
	const { notifySuccess, notifyError, notifyWarning, beginLoading, confirmAction, promptAction, enhanceAccessibility } = ui
	const download = (url, filename, options = {}) => ui.download(url, filename, OC.requestToken, options)
	async function api(url, options = {}) {
		const { feedback = true, loadingLabel = 'Wird verarbeitet …', ...requestOptions } = options
		// 0.79.0: loadingLabel: false = Hintergrundabfrage ohne Ladeüberlagerung (z. B. Status der Texterkennung).
		const endLoading = loadingLabel === false ? () => {} : beginLoading(loadingLabel)
		try {
			const response = await fetch(url, {
				credentials: 'same-origin',
				headers: { requesttoken: OC.requestToken, ...(requestOptions.headers || {}) },
				...requestOptions,
			})
			const text = await response.text()
			let data = {}
			try { data = text ? JSON.parse(text) : {} } catch (_) {
				const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
				const requestId = plain.match(/Request ID:\s*([A-Za-z0-9_-]+)/i)?.[1]
				throw new Error(response.ok ? (plain || 'Ungültige Antwort der Nextcloud-App.') : `Serverfehler (HTTP ${response.status})${requestId ? ` · Request-ID ${requestId}` : ''}.`)
			}
			if (!response.ok) throw Object.assign(new Error(data.message || 'Die Anfrage konnte nicht verarbeitet werden.'), { status: response.status })
			const method = String(requestOptions.method || 'GET').toUpperCase()
			if (feedback !== false && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
				notifySuccess(typeof feedback === 'string' ? feedback : (method === 'DELETE' ? 'Eintrag wurde gelöscht.' : 'Änderungen wurden gespeichert.'))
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
	const mainNavigation = [
		['dashboard', 'Dashboard'], ['capture', 'Schnellerfassung'], ['cases', 'Sterbefälle'], ['orders', 'Aufträge'], ['precare', 'Vorsorgen'], ['task', 'Aufgaben'],
		['schedule', 'Termine'], ['document', 'Dokumente'],
		['inbox', 'Belegeingang'], ['accounting', 'Buchhaltung'],
		['master-data', 'Stammdaten'], ['customizing', 'Customizing'],
		['administration', 'Administration'],
	]
	const recordLabels = { task: 'Aufgaben', schedule: 'Termine', document: 'Dokumente', contact: 'Kontakte', activity: 'Fall-Verlauf' }
	const recordCaseNumber = (item) => String(item?.caseNumber || item?.data?.caseNumber || '')
	const recordAssigneeUid = (item) => String(item?.assigneeUid || item?.data?.assigneeUid || '')
	const recordAssigneeName = (item) => String(item?.assigneeName || item?.data?.assigneeName || recordAssigneeUid(item))
	const recordCase = (item) => state.cases.find((entry) => Number(entry.id) === Number(item?.caseId)) || null
	const recordBranch = (item) => String(recordCase(item)?.branch || recordCase(item)?.masterData?.branch || '')
	const createToken = () => (globalThis.crypto?.randomUUID
		? globalThis.crypto.randomUUID()
		: `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`)
	const sections = {
		Personendaten: [
			['Persönliche Angaben', ['salutation', 'title', 'first_name', 'additional_first_names', 'last_name', 'birth_name', 'profession']],
			['Geburt', ['date_of_birth', 'birth_place', 'birth_registry_office']],
			['Familie und Zugehörigkeit', ['gender', 'civil_status', 'religion', 'religion_disclosure', 'nationality']],
			['Ehepartner/in', ['spouse_first_name', 'spouse_last_name', 'spouse_date_of_birth', 'spouse_birth_place', 'spouse_residence', 'spouse_date_of_death', 'spouse_death_place']], ['Ehe / Lebenspartnerschaft', ['marriage_date', 'marriage_place', 'partnership_date', 'divorce_date']],
			['Ausweisdaten', ['identity_document_type', 'identity_document_number', 'identity_document_issue_date', 'identity_document_issuer']],
			['Rentenversicherung', ['pension_insurance_number', 'pension_insurance_number_2', 'pension_institution', 'pension_notes']],
		],
		Sterbedaten: [
			['Todeszeitpunkt', ['death_time_mode', 'date_of_death', 'time_of_death', 'death_time_from', 'death_time_to', 'newborn_lifetime_hours']],
			['Feststellung und Sterbeort', ['death_determination', 'manner_of_death', 'medical_examiner', 'place_of_death', 'current_body_location']],
			['Letzter Wohnsitz', ['last_residence', 'last_residence_postal_code', 'last_residence_city', 'last_residence_country']],
			['Überführung und Freigabe', ['transfer_from', 'transfer_to', 'transfer_status', 'death_certificate_status', 'release_status']],
			['Standesamt', ['registry_office', 'registry_status', 'registry_due_date', 'registry_reference']],
		],
		Betreuung: [
			['Betreuungsstatus', ['guardianship_status']],
			['Betreuerkontakt', ['guardian_contact', 'guardian_name', 'guardian_street', 'guardian_postal_city', 'guardian_country', 'guardian_phone', 'guardian_email', 'guardianship_court', 'guardianship_notes']],
		],
		'Bestattung / Grab': [
			['Bestattung', ['funeral_type', 'with_funeral_ceremony', 'pickup_time', 'surcharge_pickup_rule_key', 'body_height_cm', 'surcharge_height_rule_key', 'body_weight_kg', 'surcharge_weight_rule_key', 'surcharge_other_rule_key', 'cemetery_contact', 'crematorium_contact']],
			['Grab', ['grave_number', 'grave_type', 'grave_holder', 'grave_depth', 'grave_location', 'coffin_urn_size', 'grave_inscription']],
			['Urne und Hinweise', ['urn_handover_type', 'urn_handover_date', 'funeral_notes']],
		],
		Administration: [
			['Zuständigkeit', ['responsible_employee', 'branch']],
			['Fallführung', ['status', 'close_reason', 'closed_at']], // 0.91.1: „Interne Notizen“ → Reiter „Notizen“
		],
	}
	const labels = {
		salutation: 'Anrede', title: 'Titel', first_name: 'Vorname', additional_first_names: 'Weitere Vornamen',
		last_name: 'Nachname', birth_name: 'Geburtsname', profession: 'Beruf', date_of_birth: 'Geburtsdatum',
		birth_place: 'Geburtsort', birth_registry_office: 'Geburtsstandesamt', gender: 'Geschlecht',
		civil_status: 'Familienstand', spouse_first_name: 'Vorname Ehepartner/in', spouse_last_name: 'Nachname Ehepartner/in',
		spouse_date_of_birth: 'Geburtsdatum Ehepartner/in', spouse_birth_place: 'Geburtsort Ehepartner/in', spouse_residence: 'Wohnort Ehepartner/in', spouse_date_of_death: 'Todesdatum Ehepartner/in (falls vorverstorben)', spouse_death_place: 'Sterbeort Ehepartner/in', marriage_date: 'Datum der Eheschließung', marriage_place: 'Ort der Eheschließung', partnership_date: 'Datum der Begründung der Lebenspartnerschaft', divorce_date: 'Datum der Scheidung / Aufhebung', religion: 'Religion', religion_disclosure: 'Religionsangabe',
		nationality: 'Staatsangehörigkeit', identity_document_type: 'Ausweisart', identity_document_number: 'Ausweisnummer',
		identity_document_issue_date: 'Ausstellungsdatum', identity_document_issuer: 'Ausstellende Behörde',
		pension_insurance_number: 'Postrentennummer', pension_insurance_number_2: 'Weitere Postrentennummer',
		pension_institution: 'Rentenversicherungsträger', pension_notes: 'Hinweise zur Rentenabmeldung',
		death_time_mode: 'Angabe des Todeszeitpunkts', death_determination: 'Feststellung des Todes', date_of_death: 'Sterbedatum (exakt)', time_of_death: 'Sterbezeit (exakt)',
		death_time_from: 'Sterbedatum / -zeit von', death_time_to: 'Sterbedatum / -zeit bis', newborn_lifetime_hours: 'Lebensdauer in Stunden (Neugeborene)',
		manner_of_death: 'Todesart', medical_examiner: 'Arzt / Totenbeschauer', place_of_death: 'Sterbeort / Einrichtung',
		last_residence: 'Straße / Hausnummer', last_residence_postal_code: 'PLZ', last_residence_city: 'Ort', last_residence_country: 'Land', current_body_location: 'Aufenthaltsort des Leichnams', transfer_from: 'Überführung von',
		transfer_to: 'Überführung nach', transfer_status: 'Überführungsstatus', death_certificate_status: 'Todesbescheinigung',
		release_status: 'Ärztliche / behördliche Freigabe', registry_office: 'Standesamt', registry_status: 'Status Sterbefallanzeige',
		registry_due_date: 'Frist der Sterbefallanzeige', registry_reference: 'Aktenzeichen / Urkundenreferenz',
		guardianship_status: 'Betreuung vorhanden?', guardian_contact: 'Kontakt aus Adressbuch', guardian_name: 'Name', guardian_street: 'Straße',
		guardian_postal_city: 'PLZ / Ort', guardian_country: 'Land', guardian_phone: 'Telefon', guardian_email: 'E-Mail', guardianship_court: 'Betreuungsgericht',
		guardianship_notes: 'Hinweise', funeral_type: 'Bestattungsart', with_funeral_ceremony: 'Trauerfeier', pickup_time: 'Abholzeit', body_height_cm: 'Körpergröße (cm)', body_weight_kg: 'Körpergewicht (kg)', surcharge_pickup_rule_key: 'Zuschlagsstaffel Abholung', surcharge_height_rule_key: 'Zuschlagsstaffel Größe', surcharge_weight_rule_key: 'Zuschlagsstaffel Gewicht', surcharge_other_rule_key: 'Weitere Zuschlagsstaffel', cemetery_contact: 'Friedhof aus Nextcloud-Kontakten', crematorium_contact: 'Krematorium aus Nextcloud-Kontakten',
		grave_number: 'Grabnummer', grave_type: 'Grabart', grave_holder: 'Grabinhaber', grave_depth: 'Grabtiefe', grave_location: 'Grablage',
		coffin_urn_size: 'Sarg- / Urnengröße', grave_inscription: 'Inschrift auf Grabmal', urn_handover_type: 'Übergabe der Urne',
		urn_handover_date: 'Urnenübergabedatum', funeral_notes: 'Bemerkung', responsible_employee: 'Verantwortlicher Mitarbeiter',
		branch: 'Niederlassung', status: 'Fallstatus', close_reason: 'Abschlussgrund', closed_at: 'Abgeschlossen am',
	}
	const listMap = {
		salutation: 'SALUTATION', title: 'TITLE', gender: 'GENDER', civil_status: 'CIVIL_STATUS', religion: 'RELIGION',
		religion_disclosure: 'YES_NO', identity_document_type: 'IDENTITY_DOCUMENT_TYPE', death_determination: 'DEATH_DETERMINATION',
		manner_of_death: 'MANNER_OF_DEATH', transfer_status: 'TRANSFER_STATUS', death_certificate_status: 'DEATH_CERTIFICATE_STATUS',
		release_status: 'RELEASE_STATUS', registry_status: 'REGISTRY_STATUS', guardianship_status: 'GUARDIANSHIP_STATUS',
		grave_type: 'GRAVE_TYPE', grave_depth: 'GRAVE_DEPTH', grave_location: 'GRAVE_LOCATION',
		coffin_urn_size: 'COFFIN_URN_SIZE', urn_handover_type: 'URN_HANDOVER_TYPE', branch: 'BRANCH',
	}
	const fixedOptions = { death_time_mode: [['EXAKT', 'Exakter Zeitpunkt'], ['ZEITRAUM', 'Zeitraum von/bis']] }
	/** Übernimmt die Katalogantwort (Artikel, Warengruppen, Preislisten, Wertelisten) in den Zustand. */
	function applyCatalog(catalog = {}) {
		state.articles = catalog.articles || []
		state.articleGroupRules = catalog.groupRules || []
		state.catalogGroups = catalog.groups || []
		state.catalogAreas = catalog.areas || []
		state.priceLists = catalog.priceLists || state.priceLists || []
		for (const key of ['articleTypes', 'taxClasses', 'selectionRules', 'funeralScopes', 'bomPricing', 'bomItemTypes', 'printModes', 'positionTypes', 'quantityUnits']) if (Array.isArray(catalog[key])) state[key] = catalog[key]
		state.allowedVatRates = catalog.allowedVatRates || state.allowedVatRates
		state.countryProfiles = catalog.countryProfiles || state.countryProfiles
	}
	const context = {
		root, urls, apiBase, appVersion, state, applyCatalog, mainNavigation, recordLabels, sections, labels, listMap, fixedOptions, api, download, ui, notifySuccess, notifyError, notifyWarning, confirmAction, promptAction, title, render, loadRecordType, loadSideOrders, loadCaseFiles, loadAllCaseFiles, uploadCaseFile, syncGroupware, refreshGroupwareSilently, bind, bindMasterForm, bindOrderForm, bindCommercial, showNewCase, openDeepLinkedTask, recordUrl, recordItemUrl, articleUrl, caseServicesUrl, sideOrdersUrl, commercialUrl, schedulePresetsUrl, schedulingUrl, documentTemplateUrl, documentTemplateOptionsUrl, deregistrationTemplateUrl, deregistrationUrl, documentUrl, caseFilesUrl, allCaseFilesUrl, branchUrl, invoiceSettingsUrl, actionsUrl, executeActionUrl, esc, recordCaseNumber, recordAssigneeUid, recordAssigneeName, recordCase, recordBranch, createToken,
	}
	const caseGuidance = createCaseGuidance(context); const documentTemplatesModule = createDocumentTemplatesModule(context); const orderSignature = createOrderSignature(context)
	Object.assign(context, caseGuidance, documentTemplatesModule)
	const assistantModule = createAssistantModule(context)
	Object.assign(context, assistantModule)
	const { guidedCaptureView, assistantSidebarView, bindAssistant, initializeAssistantCapture } = assistantModule
	const helpModule = createHelpModule(context); Object.assign(context, helpModule); const { helpView, bindHelp } = helpModule
	const casesModule = createCasesModule(context)
	Object.assign(context, casesModule)
	const { currentUser, assigneeOptions, listOptions, contactsByCategory, fieldType, field, masterDataForm, caseList, overview, dashboardView, caseOverview, sideOrdersPanel, loadCaseSearch, bindCaseSearch, bindSideOrders } = casesModule
	const caseDeletion = createCaseDeletion(context, { loadCaseSearch, caseGuidance })
	const labelsModule = createLabelsModule(context)
	Object.assign(context, labelsModule)
	const { loadLabels, bindLabels } = labelsModule
	const documentKindsModule = createDocumentKindsModule(context)
	Object.assign(context, documentKindsModule)
	const { loadDocumentKinds, bindDocumentKindsAdmin } = documentKindsModule
	const recordsModule = createRecordsModule(context)
	Object.assign(context, recordsModule)
	const { filteredTaskRecords, filterOptions, taskToolbar, selectableRecordValues, recordToolbar, filteredRecordRecords, recordMeta, recordBadges, recordRows, recordsView, documentOutputRow, normalizeDateTime, caseOptions, showRecordForm, showEditRecord, saveRecord, showContactForm } = recordsModule
	const commercialModule = createCommercialModule(context)
	Object.assign(context, commercialModule)
	const { orderField, funeralScope, hydrateServiceDraft, loadCaseServices, serviceConflictMessages, saveCaseServices, serviceSelectionPanel, orderPanel, bindServiceSelection, showInvoiceDraftForm, showCreditNoteForm, finalizeCommercialDocument, relationOptions, orderTypes, commissioningTypes, euro, formatMoney, costTypeLabels, unitLabels, quantityStep, formatQuantity, serviceSaveTimer } = commercialModule
	const documentsModule = createDocumentsModule(context)
	Object.assign(context, documentsModule)
	const { caseContactsPanel, showCaseContactForm, bindCaseContacts, chooseDuplicate, expandDeregistration, deliveryChannels, showTextPreview, showLetterPreview, deregistrationPanel, showDeregistrationForm, showDeregistrationTransitionForm, showDeregistrationMailDialog, documentPanel, showBusinessMailDialog, showPaperContractUpload, showPaperContractReview, showFilePreview, showOrderDocumentPreview, showInvoiceDocumentPreview, showDocumentDialog, caseDetail, showRetentionHoldDialog } = documentsModule
	const orderFormModule = createOrderFormModule(context)
	Object.assign(context, orderFormModule)
	const { bindOrderFormEntry, bindOrderFormAdmin } = orderFormModule
	const setupPackageModule = createSetupPackageModule(context)
	Object.assign(context, setupPackageModule)
	const { loadBranchLogos, bindBranchLogos, bindSetupPackage } = setupPackageModule
	const accountingModule = createAccountingModule(context); Object.assign(context, accountingModule); const { accountingView, bindAccounting, loadAccounting } = accountingModule // 0.90.0: Buchhaltungsexport (DATEV)
	const administrationModule = createAdministrationModule(context)
	Object.assign(context, administrationModule)
	const { branchesView, invoiceSettingsView, assistantSettingsView, reportingView, loadReportingSummary, loadOperationsCockpit, bindOperationsCockpit, bindReporting, loadCommercial, commercialVersionPanel, financesPanel, administration, articleOptions, packageComponentRows, supplierOptions, showArticleForm, bindArticleAdministration, bindIncomingInvoices, bindAssistantSettings, loadSystemCheck, bindSystemCheck, loadBackups, bindBackupRestore, loadOnboarding, bindOnboarding } = administrationModule
	const customizingModule = createCustomizingModule(context); Object.assign(context, customizingModule)
	const { documentTemplatesView, deregistrationTemplatesView, customizing, bindCustomizing, bindConfigurationAdministration } = customizingModule
	const masterDataModule = createMasterDataModule(context); Object.assign(context, masterDataModule); const { masterDataView, bindMasterData, loadMasterDataTab, redirectToMasterData } = masterDataModule // 0.92.0: Einstellungen → Stammdaten
	const paperlessModule = createPaperlessModule(context)
	Object.assign(context, paperlessModule)
	const { loadPaperlessInbox, loadPaperlessConfiguration, paperlessInboxView, bindPaperlessInbox, bindPaperlessSettings } = paperlessModule
	Object.assign(context, createPrecareModule(context), createCaseNotesModule(context), createAppUpdateModule(context)) // 0.92.16: Meldung neuer Versionen (OP-084); 0.89.7: Vorsorge, Einlösen, Auftrag als Sterbefall weiterführen; 0.91.0: Fallnotizen
	const processModule = createProcessModule(context)
	Object.assign(context, processModule, { runProcessStepAction: processModule.runStepAction })
	const { loadProcess, loadProcessAdmin, bindProcess, bindProcessAdmin } = processModule
	// 0.82.0 (OP-066): Seitennavigation links
	const navigationModule = createNavigation(context)
	Object.assign(context, navigationModule)
	function title() {
		if (state.view === 'case-detail') return caseKindOf(state.currentCase) === 'STERBEFALL' ? 'Fallakte' : CASE_KIND_LABELS[caseKindOf(state.currentCase)]
		return mainNavigation.find((item) => item[0] === state.view)?.[1] || 'Bestatter'
	}
	let renderedLocationKey = ''
	const scrollPositions = new Map()
	function renderLocationKey() {
		const parts = [state.view]
		if (state.view === 'case-detail') parts.push(String(state.currentCase?.id || 0), state.caseTab || '', state.masterTab || '', String(state.activeSideOrderId || 0), state.sideOrderView || '')
		if (state.view === 'customizing') parts.push(state.customizingTab || ''); if (state.view === 'master-data') parts.push(state.masterDataTab || '')
		if (state.view === 'administration') parts.push(state.administrationTab || '')
		return parts.join(':')
	}
	function render() {
		// 0.79.3: „Neuer Fall“ endet, sobald ein Fall mit Fallnummer angezeigt wird. Vorher blieb die Markierung stehen, wenn man
		// „Neuen Sterbefall anlegen“ ohne Eingabe verließ und einen bestehenden Fall öffnete – dessen Stammdaten wurden dann als neuer Fall gespeichert.
		if (state.newCase && Number(state.currentCase?.id || 0)) { state.newCase = false; state.caseCreationToken = null }
		const nextLocationKey = renderLocationKey()
		const currentContent = root.querySelector('.bp-content')
		if (renderedLocationKey && currentContent) scrollPositions.set(renderedLocationKey, { top: currentContent.scrollTop || 0, left: currentContent.scrollLeft || 0 })
		const scrollPosition = scrollPositions.get(nextLocationKey) || null
		let content = dashboardView()
		if (state.view === 'capture') content = guidedCaptureView()
		else if (CASE_LIST_VIEWS.includes(state.view)) content = caseList()
		else if (state.view === 'case-detail') content = caseDetail()
		else if (state.view === 'inbox') content = paperlessInboxView()
		else if (recordLabels[state.view]) content = recordsView(state.view)
		else if ((redirectToMasterData() || state.view === 'master-data') && state.team?.isBestatterAdmin) content = masterDataView() // 0.92.0: alte Orte (Wertelisten, Marker, Niederlassungen, Leistungen) → Stammdaten
		else if (state.view === 'customizing') content = customizing()
		else if (state.view === 'administration') content = administration()
		else if (state.view === 'accounting' && state.team?.canUseAccounting) content = accountingView()
		const setupNotice = Boolean(state.team.isBestatterAdmin && state.onboarding?.ready === false)
		root.innerHTML = `<div class="${navigationModule.shellClass()}">${navigationModule.navigationView()}<main class="bp-main${setupNotice ? ' bp-main-with-notice' : ''}">${navigationModule.mobileBarView(title())}${setupNotice ? '<aside class="bp-warning"><b>Einrichtungshinweis:</b> Mindestens eine Bereitschaftsprüfung ist noch offen. Der laufende Fachbetrieb bleibt zugänglich; Details stehen unter Administration → Ersteinrichtung. <button type="button" class="bp-link-button" data-help-open="h-ersteinrichtung-durchfuehren">Was bedeutet das?</button></aside>' : ''}<h1 class="hidden-visually">${esc(title())}</h1><section class="bp-content"><div class="bp-workspace bp-view-${esc(state.view)}">${content}</div></section></main></div>${assistantSidebarView()}${helpView()}`
		renderedLocationKey = nextLocationKey
		rememberWorkspace(state)
		bind()
		enhanceAccessibility(root)
		if (scrollPosition) requestAnimationFrame(() => {
			const refreshedContent = root.querySelector('.bp-content')
			if (refreshedContent && renderedLocationKey === nextLocationKey) refreshedContent.scrollTo(scrollPosition)
		})
	}
	const recordsLoadedAt = {}; async function loadRecordType(type, caseId = 0) { // 0.92.10: recordsLoadedAt – die Hintergrund-Synchronisation lädt eine gerade geladene Liste ohne Änderungen nicht erneut
		const since = !caseId && ['task', 'schedule'].includes(type) && !state.recordHistory[type] ? recordSinceDate() : '' // 0.92.10: ältere abgeschlossene Einträge erst auf Knopfdruck
		state.records[type] = await api(`${recordUrl(type)}${caseId ? `?caseId=${caseId}` : since ? `?since=${since}` : ''}`); recordsLoadedAt[`${type}:${Number(caseId) || 0}`] = Date.now()
	}
	async function loadSideOrders(caseId = 0) {
		state.sideOrders = caseId ? await api(sideOrdersUrl(caseId), { feedback: false }) : []
	}
	async function syncGroupware(type) {
		try {
			const result = await api(`${apiBase}/groupware/sync?type=${encodeURIComponent(type)}`, { method: 'POST', feedback: false, loadingLabel: 'Nextcloud-Daten werden synchronisiert …' })
			if (result.errors?.length) notifyWarning(`Synchronisation teilweise fehlgeschlagen: ${result.errors.join(' · ')}`)
			else if (Number(result.removedLocalMirrors || 0) > 0) notifyWarning(`${result.removedLocalMirrors} irrtümlich übernommene Einträge aus ausgeschlossenen Kalendern wurden nur aus der Bestatter-App entfernt. Die Nextcloud-Kalendereinträge bleiben unverändert.`); else notifySuccess(`Synchronisation mit Nextcloud wurde abgeschlossen.${Number(result.ignored || 0) > 0 ? ` ${result.ignored} fremde Einträge wurden ignoriert.` : ''}`)
		} catch (error) {
			notifyError(error.message)
		}
		await loadRecordType(type, state.view === 'case-detail' ? state.currentCase.id : 0)
		render()
	}
	let backgroundSyncInFlight = false
	async function refreshGroupwareSilently() {
		if (backgroundSyncInFlight || state.view === 'customizing' || state.view === 'master-data' || root.querySelector('.bp-modal, [data-order-signature], form:focus-within, .is-dirty')) return // 0.89.1: nie während der Unterschrift am Tablet
		backgroundSyncInFlight = true
		try {
			const results = await Promise.allSettled([
				api(`${apiBase}/groupware/sync?type=task`, { method: 'POST', feedback: false }),
				api(`${apiBase}/groupware/sync?type=schedule`, { method: 'POST', feedback: false }),
			])
			const activeCaseId = state.view === 'case-detail' ? Number(state.currentCase?.id || 0) : 0; if (!groupwareSyncChanged(results) && ['task', 'schedule'].every((type) => Date.now() - (recordsLoadedAt[`${type}:${activeCaseId}`] || 0) < 45000)) return // 0.92.10: nichts Neues und Listen gerade erst geladen (z. B. direkt nach dem Start)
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
	function bind() {
		bindLabels(); context.bindCaseNotes()
		bindDocumentKindsAdmin()
		root.querySelectorAll('[data-dashboard-record-id]').forEach((button) => button.addEventListener('click', async () => {
			const type = button.dataset.dashboardRecordType === 'schedule' ? 'schedule' : 'task'
			const id = Number(button.dataset.dashboardRecordId || 0)
			await loadRecordType(type)
			const item = (state.records[type] || []).find((record) => Number(record.id) === id)
			if (!item) { notifyWarning(`${type === 'schedule' ? 'Der Termin' : 'Die Aufgabe'} wurde nicht gefunden oder ist nicht mehr zugänglich.`); return }
			showRecordForm(type, Number(item.caseId || 0), item)
		}))
		navigationModule.bindNavigation()
		root.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', async () => {
			navigationModule.closeNavigationDrawer()
			state.view = button.dataset.view
			if (CASE_LIST_VIEWS.includes(state.view)) { state.caseSearch.kind = caseKindForView(state.view); await Promise.all([loadCaseSearch(true), context.loadOrderTypes()]) }
			if (recordLabels[state.view]) await loadRecordType(state.view)
			if (state.view === 'task') await loadRecordType('schedule').catch(() => {}) // 0.92.0: Ressourcen des Termins bei Aufgaben mit Terminbezug
			if (state.view === 'document') await loadAllCaseFiles()
			if (state.view === 'inbox') await loadPaperlessInbox()
			if (state.view === 'accounting') await loadAccounting().catch((error) => notifyError(error.message))
			if (state.view === 'customizing' && state.customizingTab === 'processes') await loadProcessAdmin().catch((error) => notifyError(error.message)); if (state.view === 'master-data') await loadMasterDataTab(state.masterDataTab).catch((error) => notifyError(error.message))
			if (state.view === 'administration') { applyCatalog(await api(articleUrl())); state.branches = await api(branchUrl()); if (['branches', 'setup'].includes(state.administrationTab)) await loadBranchLogos(); if (state.administrationTab === 'system') await loadSystemCheck(); if (state.administrationTab === 'cockpit') await loadOperationsCockpit(); if (state.administrationTab === 'backup') await loadBackups(); if (state.administrationTab === 'paperless') await loadPaperlessConfiguration() }
			render()
		}))
		const openCase = context.openCaseById = async (caseId, sideOrderId = 0) => { state.currentCase = await api(`${urls.cases}/${caseId}`); state.currentCaseId = Number(caseId); state.caseCompleteness = await api(`${apiBase}/cases/${caseId}/completeness`); await loadSideOrders(state.currentCase.id); state.activeSideOrderId = Number(sideOrderId); await Promise.all([loadCaseServices(), loadProcess(caseId), context.loadCaseKindData(caseId)]); state.sideOrderView = sideOrderId ? 'header' : 'list'; state.assistantSidebar.caseId = Number(caseId); globalThis.localStorage?.setItem('bestatter-assistant-case-id', String(state.assistantSidebar.caseId)); state.view = 'case-detail'; state.caseTab = sideOrderId ? 'side-orders' : 'overview'; render() }
		root.querySelectorAll('tr[data-case-id]').forEach((row) => {
			const open = async () => openCase(row.dataset.caseId).catch((error) => caseDeletion.openFailed(row.dataset.caseId, error))
			row.addEventListener('click', open)
			row.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open() } })
		})
		root.querySelectorAll('[data-expand-case]').forEach((button)=>button.addEventListener('click',(event)=>{event.stopPropagation();const id=Number(button.dataset.expandCase);state.expandedCaseIds[id]=!state.expandedCaseIds[id];render()}))
		root.querySelectorAll('[data-open-side-order]').forEach((button)=>button.addEventListener('click',async(event)=>{event.stopPropagation();await openCase(button.dataset.sideOrderCase,button.dataset.openSideOrder).catch((error)=>caseDeletion.openFailed(button.dataset.sideOrderCase,error))}))
		root.querySelectorAll('[data-case-tab]').forEach((button) => button.addEventListener('click', async () => {
			// 0.79.3: Neuer, noch nicht gespeicherter Fall – nur Stammdaten (kein Aufruf mit „undefined“ als Fallnummer).
			if (button.disabled || (isUnsavedCase(state) && !UNSAVED_CASE_TABS.includes(button.dataset.caseTab))) return
			state.activeSideOrderId = 0
			state.sideOrderView = 'list'
			state.caseTab = button.dataset.caseTab
			if (['overview', 'side-orders'].includes(state.caseTab)) await Promise.all([api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false }).then((result) => { state.caseCompleteness = result }), loadSideOrders(state.currentCase.id)])
			if (['overview', 'task'].includes(state.caseTab)) await loadProcess(state.currentCase.id)
			if (['task', 'schedule', 'document', 'history'].includes(state.caseTab)) await loadRecordType(state.caseTab === 'history' ? 'activity' : state.caseTab, state.currentCase.id)
			if (state.caseTab === 'document') await Promise.all([
				loadCaseFiles(state.currentCase.id),
				api(`${apiBase}/cases/${state.currentCase.id}/business-mail/availability`).then((result) => { state.businessMailAvailability = result }),
				api(`${apiBase}/cases/${state.currentCase.id}/business-mail`, { feedback: false }).then((result) => { state.businessMailHistory = result; state.businessMailCaseId = Number(state.currentCase.id) }).catch(() => { state.businessMailHistory = []; state.businessMailCaseId = Number(state.currentCase.id) }),
			])
			if (state.caseTab === 'contact') await Promise.all([loadRecordType('contact'), loadRecordType('case_contact', state.currentCase.id)])
			if (state.caseTab === 'deregistration') await Promise.all([loadRecordType('contact'), loadRecordType('document', state.currentCase.id), loadCaseFiles(state.currentCase.id), api(deregistrationUrl(state.currentCase.id)).then((items) => { state.records.deregistration = items }), api(deregistrationTemplateUrl()).then((items) => { state.deregistrationTemplates = items }), api(`${apiBase}/cases/${state.currentCase.id}/business-mail/availability`).then((result) => { state.businessMailAvailability = result }), api(`${apiBase}/cases/${state.currentCase.id}/deregistrations/mail`, { feedback: false }).then((items) => { state.deregistrationMailHistory = items; state.deregistrationMailCaseId = Number(state.currentCase.id) }).catch(() => { state.deregistrationMailHistory = []; state.deregistrationMailCaseId = Number(state.currentCase.id) })])
			if (['order', 'services', 'finances'].includes(state.caseTab)) await loadCommercial()
			if (['overview', 'precare', 'funding'].includes(state.caseTab)) await context.loadCaseKindData(state.currentCase.id)
			render()
		}))
		root.querySelectorAll('[data-burial-defer]').forEach((button) => button.addEventListener('click', async () => {
			const id = Number(button.dataset.burialDefer || 0)
			const master = state.currentCase?.masterData || {}
			const deferred = [...new Set([...(Array.isArray(master.burial_deferred_rule_ids) ? master.burial_deferred_rule_ids : []), id])]
			try {
				state.currentCase = await runExclusive(() => api(`${urls.cases}/${state.currentCase.id}/master-data`, { method:'PUT', body:new URLSearchParams({ masterData: JSON.stringify({...master, burial_deferred_rule_ids:deferred}), expectedUpdatedAt: state.currentCase.updatedAt || '' }) }))
				render()
			} catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('[data-burial-find-article]').forEach((button) => button.addEventListener('click', async () => {
			const article = state.articles.find((entry) => Number(entry.id) === Number(button.dataset.burialFindArticle))
			if (!article) return
			state.caseTab = 'services'; await loadCommercial(); state.serviceCatalogOpen = true; state.serviceQuery = article.articleNumber; render()
		}))
		bindSideOrders()
		root.querySelectorAll('[data-master-tab]').forEach((button) => button.addEventListener('click', () => { state.masterTab = button.dataset.masterTab; render() }))
		root.querySelectorAll('[data-customizing-tab]').forEach((button) => button.addEventListener('click', async () => {
			state.customizingTab = button.dataset.customizingTab
			if (state.customizingTab === 'processes') await loadProcessAdmin()
			if (state.customizingTab === 'labels') await loadLabels().catch((error) => notifyError(error.message))
			if (state.customizingTab === 'document-kinds') { await loadDocumentKinds().catch((error) => notifyError(error.message)); if (state.documentKinds?.canEdit) await context.paperlessTypes() }
			if (state.customizingTab === 'scheduling') [state.schedulingAdmin, state.scheduling] = await Promise.all([api(`${schedulingUrl()}?all=1`), api(schedulingUrl())])
			if (state.customizingTab === 'surcharges') state.surchargeRules = await api(`${apiBase}/customizing/surcharges`)
			if (state.customizingTab === 'burial-rules') state.burialVariantRules = await api(`${apiBase}/customizing/burial-rules`)
			if (state.customizingTab === 'documents') { [state.documentTemplates, state.documentTemplateOptions] = await Promise.all([api(documentTemplateUrl()), api(documentTemplateOptionsUrl())]); state.documentTemplateFiles = null; state.documentTemplateEditing = null }
			if (state.customizingTab === 'deregistration') { [state.deregistrationTemplates] = await Promise.all([api(deregistrationTemplateUrl()), loadRecordType('contact')]) }
			render()
		}))
		bindCaseSearch()
		document.getElementById('new-case')?.addEventListener('click', () => context.openCaseCreate('STERBEFALL').catch((error) => notifyError(error.message))) // 0.92.13: Anlage-Dialog (Dokument, Vorlage); „Leere Erfassungsmaske“ = showNewCase()
		document.getElementById('delete-case')?.addEventListener('click', () => caseDeletion.deleteCurrentCase()) // 0.89.7: Aufräumen und Neuaufbau in modules/case-deletion.js
		document.getElementById('export-case')?.addEventListener('click', async () => {
			try { await download(`${apiBase}/cases/${state.currentCase.id}/export.zip`, `Bestatter-Fallexport-${state.currentCase.caseNumber || state.currentCase.id}.zip`) }
			catch (error) { notifyError(error.message) }
		})
		document.getElementById('toggle-retention-hold')?.addEventListener('click', showRetentionHoldDialog)
		document.getElementById('show-completed-tasks')?.addEventListener('change', (event) => { state.showCompletedTasks = event.target.checked; render() })
		document.getElementById('show-completed-schedules')?.addEventListener('change', (event) => { state.showCompletedSchedules = event.target.checked; render() }); root.querySelectorAll('[data-load-record-history]').forEach((button) => button.addEventListener('click', async () => { const type = button.dataset.loadRecordHistory; state.recordHistory[type] = true; if (type === 'task') state.showCompletedTasks = true; else state.showCompletedSchedules = true; await loadRecordType(type); render() })) // 0.92.10
		document.getElementById('show-technical-history')?.addEventListener('change', (event) => { state.showTechnicalHistory = event.target.checked; render() })
		document.getElementById('show-technical-files')?.addEventListener('change', (event) => { state.showTechnicalFiles = event.target.checked; render() })
		root.querySelectorAll('[data-task-filter]').forEach((select) => select.addEventListener('change', () => { state.taskFilters[select.dataset.taskFilter] = select.value; render() }))
		document.getElementById('task-sort')?.addEventListener('change', (event) => { state.taskSort = event.target.value; render() })
		root.querySelectorAll('[data-record-filter]').forEach((select) => select.addEventListener('change', () => {
			const filters = select.dataset.recordFilterType === 'schedule' ? state.scheduleFilters : state.documentFilters
			filters[select.dataset.recordFilter] = select.value
			render()
		}))
		document.querySelector('[data-document-query]')?.addEventListener('input', (event) => {
			state.documentFilters.query = event.target.value
			clearTimeout(event.target._renderTimer)
			event.target._renderTimer = setTimeout(() => { render(); const input = document.querySelector('[data-document-query]'); input?.focus(); input?.setSelectionRange(input.value.length, input.value.length) }, 180)
		})
		root.querySelectorAll('[data-record-sort]').forEach((select) => select.addEventListener('change', () => {
			if (select.dataset.recordSort === 'schedule') state.scheduleSort = select.value
			if (select.dataset.recordSort === 'document') state.documentSort = select.value
			render()
		}))
		document.getElementById('sync-groupware')?.addEventListener('click', (event) => syncGroupware(event.currentTarget.dataset.recordType))
		document.getElementById('new-record')?.addEventListener('click', (event) => showRecordForm(event.currentTarget.dataset.recordType, Number(event.currentTarget.dataset.caseId || 0)))
		root.querySelectorAll('.edit-record,[data-record-id]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); showEditRecord(button.dataset.recordType, Number(button.dataset.recordId)) }))
		root.querySelectorAll('[data-task-complete]').forEach((input) => input.addEventListener('change', async () => {
			const item = (state.records.task || []).find((record) => record.id === Number(input.dataset.taskComplete)); if (!item) return
			const previousStatus = item.status
			const row = input.closest('[data-record-row]')
			input.disabled = true
			item.status = input.checked ? 'ERLEDIGT' : 'OFFEN'
			try {
				await saveRecord(item, 'task')
				if (item.status === 'ERLEDIGT' && !state.showCompletedTasks && state.taskFilters.status !== 'ERLEDIGT') {
					row?.remove()
					if (!root.querySelector('.bp-record-row')) root.querySelector('.bp-record-panel')?.insertAdjacentHTML('beforeend', '<p class="bp-empty">Keine passenden Einträge vorhanden.</p>')
				} else if (row) {
					const badges = row.querySelector('.bp-record-badges')
					if (badges) badges.innerHTML = recordBadges(item, 'task')
					row.querySelector('.bp-record-content small').innerHTML = recordMeta(item, 'task')
					input.disabled = false
				}
			} catch (error) {
				item.status = previousStatus
				input.checked = previousStatus === 'ERLEDIGT'
				input.disabled = false
				notifyError(error.message)
			}
		}))
		bindCaseContacts(); context.bindCaseKinds()
		document.getElementById('new-deregistration')?.addEventListener('click', () => showDeregistrationForm())
		root.querySelectorAll('.edit-deregistration').forEach((button) => button.addEventListener('click', () => showDeregistrationForm((state.records.deregistration || []).find((entry) => entry.id === Number(button.dataset.id)))))
		root.querySelectorAll('.preview-deregistration').forEach((button) => button.addEventListener('click', async () => { const item = (state.records.deregistration || []).find((entry) => entry.id === Number(button.dataset.id)); if(!item)return; const preview=await api(`${deregistrationUrl(state.currentCase.id)}/preview`,{method:'POST',body:new URLSearchParams({deregistration:JSON.stringify(item.data||{})})}); if(preview.previewMode==='LETTER')showLetterPreview(preview);else showTextPreview(item.title,preview.subject,preview.body,preview.missingFields) }))
		root.querySelectorAll('.transition-deregistration').forEach((button) => button.addEventListener('click', async () => { const item=(state.records.deregistration||[]).find((entry)=>entry.id===Number(button.dataset.id)); if(!item)return; try { await showDeregistrationTransitionForm(item,button.dataset.status) } catch(error){ notifyError(error.message) } }))
		root.querySelectorAll('.send-deregistration-mail').forEach((button) => button.addEventListener('click', () => showDeregistrationMailDialog(Number(button.dataset.id))))
		root.querySelectorAll('.create-document').forEach((button)=>button.addEventListener('click',()=>showDocumentDialog(button.dataset.templateKey)))
		root.querySelectorAll('.business-mail-send').forEach((button) => button.addEventListener('click', () => showBusinessMailDialog(Number(button.dataset.recordId))))
		root.querySelector('#paper-contract-external')?.addEventListener('click', () => showPaperContractUpload('EXTERNAL'))
		root.querySelector('#paper-contract-generated')?.addEventListener('click', () => showPaperContractUpload('GENERATED'))
		root.querySelector('#paper-contract-create-final')?.addEventListener('click', () => showDocumentDialog('BESTATTUNGSAUFTRAG'))
		root.querySelectorAll('.review-paper-contract').forEach((button) => button.addEventListener('click', () => showPaperContractReview(button.dataset.recordId)))
		root.querySelectorAll('.open-nextcloud-file').forEach((button)=>button.addEventListener('click',()=>window.open(OC.generateUrl(`/f/${button.dataset.fileId}`),'_blank','noopener')))
		root.querySelectorAll('.print-nextcloud-pdf').forEach((button)=>button.addEventListener('click',()=>printNextcloudPdf(button, notifyWarning)))
		root.querySelectorAll('.mail-nextcloud-file').forEach((button)=>button.addEventListener('click',()=>prepareDocumentMail(button, notifyWarning, notifySuccess)))
		root.querySelectorAll('.bp-document-thumb img').forEach((image) => { const unavailable = () => { image.hidden = true; image.closest('.bp-document-thumb')?.classList.add('preview-unavailable') }; if (image.complete && image.naturalWidth === 0) unavailable(); else image.addEventListener('error', unavailable, { once: true }) })
		root.querySelectorAll('.preview-nextcloud-file').forEach((button)=>button.addEventListener('click',()=>showFilePreview(button.dataset.fileId, button.getAttribute('aria-label') || 'Dokumentvorschau')))
		document.getElementById('upload-case-documents')?.addEventListener('click', () => document.getElementById('case-document-files')?.click())
		// 0.80.0: Dokumentart wählt Ablage und Kategorie vor (beides bleibt änderbar; die Kategorie folgt der Art).
		document.getElementById('case-upload-kind')?.addEventListener('change', (event) => {
			const kind = context.documentKindByKey ? context.documentKindByKey(event.target.value) : null
			const folder = document.getElementById('case-upload-folder'); const type = document.getElementById('case-upload-type'); const hint = document.getElementById('case-upload-kind-hint')
			if (kind) {
				if (kind.folderName && [...folder.options].some((option) => option.value === kind.folderName)) folder.value = kind.folderName
				if ([...type.options].some((option) => option.value === kind.category)) type.value = kind.category
			}
			type.disabled = Boolean(kind)
			if (hint) { hint.hidden = !kind?.hint; hint.textContent = kind?.hint || '' }
		})
		document.getElementById('case-document-files')?.addEventListener('change', async (event) => {
			const files = [...event.target.files]
			if (!files.length) return
			const button = document.getElementById('upload-case-documents'); const status = document.getElementById('case-upload-state')
			button.disabled = true; status.textContent = `${files.length} Datei(en) werden hochgeladen …`; status.dataset.state = 'saving'
			try {
				for (const file of files) await uploadCaseFile(file, document.getElementById('case-upload-folder').value, document.getElementById('case-upload-type').value, document.getElementById('case-upload-kind')?.value || '')
				await Promise.all([loadCaseFiles(state.currentCase.id), loadRecordType('document', state.currentCase.id)])
				render()
			} catch (error) { status.textContent = error.message; status.dataset.state = 'error'; button.disabled = false }
		})
		root.querySelectorAll('[data-administration-tab]').forEach((button) => button.addEventListener('click', async () => { state.administrationTab = button.dataset.administrationTab; if (state.administrationTab === 'branches') await loadBranchLogos(); if (state.administrationTab === 'onboarding') await loadOnboarding(); if (state.administrationTab === 'system') await loadSystemCheck(); if (state.administrationTab === 'cockpit') await loadOperationsCockpit(); if (state.administrationTab === 'backup') await loadBackups(); if (state.administrationTab === 'reports') await loadReportingSummary(); if (state.administrationTab === 'paperless') await loadPaperlessConfiguration(); render() }))
		root.querySelectorAll('.bp-add-contact').forEach((button) => button.addEventListener('click', () => showContactForm(button.dataset.contactCategory, button.dataset.contactTarget)))
		bindMasterForm()
		bindOrderForm()
		caseGuidance.bindCaseGuidance(); documentTemplatesModule.bindDocumentTemplates()
		bindCommercial()
		bindServiceSelection()
		bindOrderFormEntry(); bindOrderFormAdmin(); bindBranchLogos(); bindSetupPackage(); bindAccounting()
		bindArticleAdministration(); bindIncomingInvoices()
		bindAssistantSettings(); context.bindHelpFeedback?.()
		bindSystemCheck(); context.bindAppUpdate?.()
		bindBackupRestore()
		bindOnboarding()
		bindOperationsCockpit()
		bindPaperlessInbox(); bindPaperlessSettings()
		bindReporting()
		bindCustomizing(); bindMasterData()
		bindProcess()
		bindProcessAdmin()
		bindConfigurationAdministration()
		bindAssistant()
		bindHelp()
		root.querySelectorAll('[data-calendar-date]').forEach((button) => button.addEventListener('click', () => { state.dashboardDate = button.dataset.calendarDate; render() }))
	}
	function bindMasterForm() {
		const form = document.getElementById('case-form'); if (!form) return
		const stateLabel = document.getElementById('case-save-state'); let timer = null; const boundCaseId = Number(state.currentCase?.id || 0)
		const namesMissing = (data) => masterNamesMissing(caseKindOf(state.currentCase), data); const nameNotice = (final) => { /* 0.89.7: Hinweis beim Tippen, Fehler erst beim Verlassen des Formulars */ const notice = masterNameNotice(caseKindOf(state.currentCase), state.newCase, final); stateLabel.textContent = notice.text; stateLabel.dataset.state = notice.state }
		const save = coalesce(async (final = false) => { // 0.92.8: Speichervorgänge nacheinander, nie zwei gleichzeitig (save-lock.js)
			clearTimeout(timer); caseGuidance.clearPendingSave('case')
			if (state.createInFlight || !state.currentCase || (boundCaseId && Number(state.currentCase.id) !== boundCaseId)) return // 0.89.7: nie gegen einen gelöschten oder anderen Fall
			const formData = Object.fromEntries(new FormData(form))
			const data = { ...(state.currentCase.masterData || {}), ...formData }
			if (namesMissing(data)) { nameNotice(final === true); return }
			stateLabel.textContent = 'Speichert …'; stateLabel.dataset.state = 'saving'
			state.createInFlight = state.newCase
			try {
				const result = await caseGuidance.trackSave(api(state.newCase ? urls.cases : `${urls.cases}/${state.currentCase.id}/master-data`, { method: state.newCase ? 'POST' : 'PUT', feedback: false, body: new URLSearchParams({ masterData: JSON.stringify(data), firstName: data.first_name, lastName: data.last_name, creationToken: state.caseCreationToken || '', ...(state.newCase ? { labels: JSON.stringify((state.currentCase.labels || []).map((label) => ({ key: label.key, value: label.value || '', ...(label.note ? { note: label.note } : {}) }))) } : { expectedUpdatedAt: state.currentCase.updatedAt || '' }) }) }))
				const created = state.newCase
				if (state.newCase) { state.newCase = false; state.caseCreationToken = null; state.currentCase = await api(`${urls.cases}/${result.id}`); state.cases = await api(urls.cases); unlockCaseTabs() } else { state.currentCase = result; updateCaseHeading() }
				state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false })
				const warnings = Array.isArray(state.currentCase.validationWarnings) ? state.currentCase.validationWarnings : []; stateLabel.textContent = warnings.length ? `Gespeichert – Hinweis: ${warnings.join(' ')}` : 'Gespeichert'; stateLabel.dataset.state = warnings.length ? 'warning' : 'saved'
				// 0.82.1: Nach dem ersten Speichern eines neuen Falls den Kopf (Name, „Falldaten exportieren“, „Legal Hold setzen“, „Fall löschen“) vollständig
				// zeigen – ohne Eingaben, Fokus oder Cursorposition im Formular zu verlieren.
				if (created) { await caseGuidance.afterCaseCreated(); /* 0.88.1: Hinweis auf die entstandenen Aufgaben */ rerenderKeepingCaseForm(stateLabel.textContent, stateLabel.dataset.state) }
			} catch (error) { stateLabel.textContent = error.message; stateLabel.dataset.state = 'error' } finally { state.createInFlight = false }
		})
		form.querySelectorAll('input,select,textarea').forEach((input) => ['input', 'change', 'blur'].forEach((name) => input.addEventListener(name, () => { clearTimeout(timer); timer = setTimeout(save, name === 'blur' ? 150 : 550); caseGuidance.registerPendingSave('case', () => save(true)) })))
		form.addEventListener('focusout', () => setTimeout(() => { if (form.isConnected && !form.contains(document.activeElement) && namesMissing({ ...(state.currentCase?.masterData || {}), ...Object.fromEntries(new FormData(form)) })) nameNotice(true) }, 250))
		form.querySelectorAll('[data-burial-level]').forEach((select) => select.addEventListener('change', async () => {
			const depth = Number(select.dataset.burialLevel || 0)
			const parentCode = depth ? form.querySelector(`[data-burial-level="${depth - 1}"]`)?.value || '' : ''
			form.elements.burial_variant_code.value = select.value || parentCode
			clearTimeout(timer)
			await save()
			render()
		}))
		;['guardianship_status', 'death_time_mode', 'civil_status'].forEach((name) => form.elements[name]?.addEventListener('change', () => {
			state.currentCase.masterData = { ...(state.currentCase.masterData || {}), ...Object.fromEntries(new FormData(form)) }
			clearTimeout(timer)
			timer = setTimeout(async () => { await save(); render() }, 50)
		}))
	}
	function bindOrderForm() {
		const form = document.getElementById('order-form')
		if (!form) return
		const status = document.getElementById('order-save-state')
		let timer = null; const boundCaseId = Number(state.currentCase?.id || 0)
		const save = coalesce(async () => { // 0.92.8: gemeinsame Reihenfolge mit dem Stammdatenformular (save-lock.js)
			clearTimeout(timer); caseGuidance.clearPendingSave('order'); if (!state.currentCase || (boundCaseId && Number(state.currentCase.id) !== boundCaseId)) return
			const data = Object.fromEntries(new FormData(form))
			delete data.order_mode_choice // reine UI-Auswahl; fachlich gilt order_mode
			data.order_mode = form.elements.order_mode.value
			data.invoice_same_as_client = form.elements.invoice_same_as_client?.checked ? 'JA' : 'NEIN'
			if (data.invoice_same_as_client === 'JA') {
				for (const field of ['salutation', 'name', 'first_name', 'relation', 'street', 'postal_city', 'country', 'phone', 'mobile', 'email']) data[`invoice_${field}`] = data[`order_client_${field}`] || ''
			}
			for (const name of ['order_client_email', 'invoice_email']) {
				const input = form.elements[name]
				if (input && input.value && !input.checkValidity()) {
					status.textContent = `Bitte im Feld ${input.closest('label')?.querySelector('span')?.textContent || 'E-Mail'} eine gültige Adresse eingeben.`
					status.dataset.state = 'error'
					return false
				}
			}
			status.textContent = 'Speichert ...'
			status.dataset.state = 'saving'
			try {
				const masterData = { ...(state.currentCase.masterData || {}), ...data }
				state.currentCase = await caseGuidance.trackSave(api(`${urls.cases}/${state.currentCase.id}/master-data`, { method: 'PUT', feedback: false, body: new URLSearchParams({ masterData: JSON.stringify(masterData), firstName: state.currentCase.firstName, lastName: state.currentCase.lastName, expectedUpdatedAt: state.currentCase.updatedAt || '' }) }))
				status.textContent = 'Gespeichert'
				status.dataset.state = 'saved'
				return true
			} catch (error) {
				status.textContent = error.message
				status.dataset.state = 'error'
				return false
			}
		})
		form._saveOrder = save
		form.querySelectorAll('[name="order_mode_choice"]').forEach((modeInput) => modeInput.addEventListener('change', async (event) => {
			const previousMode = form.elements.order_mode.value
			const nextMode = event.target.value
			const frozenQuote = (state.commercial.documents || []).find((item) => item.documentType === 'QUOTE')
			if (nextMode === 'A' && previousMode === 'KVA' && frozenQuote) {
				form.querySelector(`[name="order_mode_choice"][value="${previousMode}"]`).checked = true
				notifyWarning('Der festgeschriebene KVA darf nur über „Einmalig in Auftrag übernehmen“ in einen Auftrag umgewandelt werden.')
				return
			}
			const formData = Object.fromEntries(new FormData(form))
			delete formData.order_mode_choice // nicht als Stammdatum persistieren
			const data = { ...(state.currentCase.masterData || {}), ...formData, order_mode: nextMode }
			if (nextMode === 'A' && previousMode === 'KVA') {
				data.kva_number = data.order_number
				data.kva_date = data.kva_date || new Date().toISOString().slice(0, 10)
				data.order_number = `A-${state.currentCase.caseNumber}`
				data.order_date = new Date().toISOString().slice(0, 10)
			} else if (!data.order_number || data.order_number.startsWith(`${previousMode}-`)) {
				data.order_number = `${nextMode}-${state.currentCase.caseNumber}`
			}
			state.currentCase.masterData = data
			form.elements.order_mode.value = data.order_mode
			await save()
			render()
		}))
		form.elements.invoice_same_as_client?.addEventListener('change', (event) => {
			form.querySelector('.bp-invoice-fields').classList.toggle('bp-hidden', event.target.checked)
			clearTimeout(timer); timer = setTimeout(save, 150)
		})
		form.elements.payment_method?.addEventListener('change', (event) => {
			form.querySelector('#sepa-direct-debit-fields')?.classList.toggle('bp-hidden', event.target.value !== 'SEPA_DIRECT_DEBIT')
			clearTimeout(timer); timer = setTimeout(save, 150)
		})
		form.querySelectorAll('input:not([name="order_mode_choice"]),select:not([name="order_status"]),textarea').forEach((input) => ['input', 'change', 'blur'].forEach((eventName) => input.addEventListener(eventName, () => { clearTimeout(timer); timer = setTimeout(save, eventName === 'blur' ? 150 : 550); caseGuidance.registerPendingSave('order', () => save()) })))
		form.elements.order_status?.addEventListener('change', async (event) => {
			const selected = event.target.value, mode = form.elements.order_mode.value
			const finalizationType = mode === 'KVA' && selected === 'KVA versendet' ? 'QUOTE' : mode === 'A' && selected === 'beauftragt' ? 'ORDER' : ''
			if (finalizationType) {
				event.target.value = state.caseServices?.contractProtection?.effectiveOrderStatus || state.currentCase.masterData?.order_status || 'Entwurf'
				await finalizeCommercialDocument(finalizationType); return
			}
			if (selected === 'storniert') {
				const previous = state.currentCase.masterData?.order_status || 'Entwurf'
				if (!await confirmAction('Auftrag wirklich stornieren? Der Vorgang wird als storniert markiert; für diesen Fall entfällt danach die Vollständigkeitsprüfung in der Übersicht.', { title: 'Auftrag stornieren', confirmLabel: 'Stornieren', danger: true })) {
					event.target.value = previous; return
				}
				clearTimeout(timer)
				if (await save()) { notifySuccess('Auftrag wurde storniert.'); state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false }) }
				render(); return
			}
			clearTimeout(timer); timer = setTimeout(save, 50)
		})
		document.getElementById('close-order-without-invoice')?.addEventListener('click', async () => {
			const reason = (await promptAction('Warum wird dieser Auftrag ohne weitere Rechnungsstellung abgeschlossen? Diese Angabe wird protokolliert.', '', { title: 'Auftrag abschließen', label: 'Begründung', multiline: true })) || ''
			if (!reason) return
			if (!await confirmAction('Auftrag wirklich als erledigt markieren? Der Auftrag bleibt danach dauerhaft abgeschlossen; eine erneute Rechnungsstellung ist nicht mehr vorgesehen.', { title: 'Auftrag abschließen', confirmLabel: 'Abschließen', danger: true })) return
			try {
				state.currentCase = await api(`${apiBase}/cases/${state.currentCase.id}/commercial/close-order`, { method: 'POST', body: new URLSearchParams({ reason, expectedUpdatedAt: state.currentCase.updatedAt || '' }) })
				await loadCaseServices()
				state.caseCompleteness = await api(`${apiBase}/cases/${state.currentCase.id}/completeness`, { feedback: false })
				notifySuccess('Auftrag wurde als erledigt markiert.')
				render()
			} catch (error) { notifyError(error.message) }
		})
		document.getElementById('sign-order')?.addEventListener('click', () => orderSignature.open()) // 0.89.0: Unterschrift am Tablet
		document.getElementById('preview-order-docs').onclick = async (event) => {
			const button = event.currentTarget; button.disabled = true
			try {
				if (!await save()) return
				await saveCaseServices(); await loadRecordType('document', state.currentCase.id)
				await showOrderDocumentPreview()
			} catch (error) { notifyError(error.message) } finally { if (button.isConnected) button.disabled = false }
		}
	}
	function bindCommercial() {
		document.getElementById('back-to-side-orders-finances')?.addEventListener('click', () => { state.activeSideOrderId = 0; state.caseTab = 'side-orders'; state.sideOrderView = 'list'; render() })
		document.getElementById('freeze-quote')?.addEventListener('click', () => finalizeCommercialDocument('QUOTE'))
		document.getElementById('freeze-order')?.addEventListener('click', () => finalizeCommercialDocument('ORDER'))
		root.querySelectorAll('.create-commercial-pdf').forEach((button) => button.addEventListener('click', async () => {
			try {
				button.disabled = true
				await api(`${commercialUrl(state.currentCase.id)}/documents/${button.dataset.documentId}/pdf`, { method: 'POST', feedback: false, loadingLabel: 'PDF wird erzeugt …' })
				await Promise.all([loadCaseFiles(state.currentCase.id), loadRecordType('document', state.currentCase.id), loadCommercial()])
				notifySuccess('Die PDF wurde erzeugt und im Fallordner abgelegt.'); render()
			} catch (error) { button.disabled = false; notifyError(error.message) }
		}))
		root.querySelectorAll('.convert-quote').forEach((button) => button.addEventListener('click', async () => {
			if (!await confirmAction('Diesen festgeschriebenen KVA jetzt einmalig und unverändert in den verbindlichen Auftrag übernehmen? Diese Aktion kann nicht wiederholt werden.', { title: 'KVA in Auftrag übernehmen', confirmLabel: 'Einmalig übernehmen' })) return
			try {
				button.disabled = true
				await api(`${commercialUrl(state.currentCase.id)}/quotes/${button.dataset.quoteId}/order`, { method: 'POST', body: new URLSearchParams({ data: JSON.stringify({ number: `A-${state.currentCase.caseNumber}`, commissioningType: state.currentCase.masterData?.commissioning_type || 'SCHRIFTLICH' }) }) })
				state.currentCase = await api(`${urls.cases}/${state.currentCase.id}`)
				await loadCommercial(); render()
			} catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.save-lifecycle').forEach((button) => button.addEventListener('click', async () => {
			const id = Number(button.dataset.serviceId)
			try {
				await api(`${commercialUrl(state.currentCase.id)}/services/${id}`, { method: 'PUT', body: new URLSearchParams({ data: JSON.stringify({ performedQuantity: root.querySelector(`[data-performed="${id}"]`).value, billability: root.querySelector(`[data-billability="${id}"]`).value, reason: root.querySelector(`[data-service-reason="${id}"]`).value }) }) })
				await loadCommercial(); render()
			} catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.package-complete').forEach((button) => button.addEventListener('click', async () => {
			try {
				await api(`${commercialUrl(state.currentCase.id)}/services/${Number(button.dataset.serviceId)}`, { method: 'PUT', body: new URLSearchParams({ data: JSON.stringify({ performedQuantity: 1 }) }) })
				await loadCommercial(); render()
			} catch (error) { notifyError(error.message) }
		}))
		document.getElementById('run-billing-check')?.addEventListener('click', async () => { const sideOrderQuery = Number(state.activeSideOrderId || 0) > 0 ? `?sideOrderId=${Number(state.activeSideOrderId)}` : ''; state.commercial.billingCheck = await api(`${commercialUrl(state.currentCase.id)}/billing-check${sideOrderQuery}`, { method: 'POST' }); render() })
		root.querySelectorAll('.create-invoice').forEach((invoiceButton) => invoiceButton.addEventListener('click', async () => {
			showInvoiceDraftForm(invoiceButton.dataset.invoiceType || 'PARTIAL')
		})); root.querySelectorAll('.transition-invoice').forEach((button) => button.addEventListener('click', async () => {
			let reason=''; if(button.dataset.status==='STORNIERT'){reason=await promptAction('Der Entwurf wurde noch nicht ausgestellt. Bitte begründen Sie, warum er verworfen wird; die Nummer bleibt als verworfen dokumentiert.', '', { title: 'Entwurf verwerfen', label: 'Begründung', multiline: true })||'';if(!reason)return} if(button.dataset.status==='VERSENDET'&&!await confirmAction('Versand dokumentieren, der außerhalb der App erfolgt ist (z. B. per Post oder aus dem eigenen Mailprogramm)? Beim Versand aus dem Geschäfts-Postfach (Reiter „Dokumente“) setzt die App den Status selbst.', { title: 'Versand dokumentieren', confirmLabel: 'Versand dokumentieren' }))return; if(button.dataset.status==='FREIGEGEBEN'&&!await confirmAction(`${button.dataset.documentKind||'Rechnung'} ${button.dataset.invoiceNumber||''} jetzt endgültig freigeben? Danach ist der Beleg ausgestellt und unveränderlich.${(button.dataset.documentKind||'Rechnung')==='Rechnung'?' Ändern lässt er sich nur noch über Stornorechnung oder Gutschrift.':''}`, { title: `${button.dataset.documentKind||'Rechnung'} freigeben`, confirmLabel: 'Endgültig freigeben' }))return // 0.92.9: Rückfrage vor der unumkehrbaren Freigabe
			try { await api(`${apiBase}/commercial/invoices/${button.dataset.invoiceId}/transition`, { method: 'POST', body: new URLSearchParams({ status: button.dataset.status, reason }) }); await loadCommercial(); render() } catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.create-cancellation').forEach((button) => button.addEventListener('click', async () => {
			const reason = await promptAction(`Stornorechnung zur Rechnung ${button.dataset.invoiceNumber} anlegen? Sie hebt die Rechnung vollständig auf und erhält eine eigene Nummer. Wirksam wird sie mit der Freigabe; dann werden die Positionen wieder abrechenbar.`, '', { title: 'Stornorechnung', label: 'Grund der Stornierung', multiline: true }) || ''
			if (!reason) return
			try { const created = await api(`${apiBase}/commercial/invoices/${button.dataset.invoiceId}/cancellation`, { method: 'POST', feedback: false, body: new URLSearchParams({ reason }) }); notifySuccess(`Stornorechnung ${created.invoiceNumber} wurde als Entwurf angelegt. Bitte prüfen und freigeben.`); await loadCommercial(); render() } catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.create-credit-note').forEach((button) => button.addEventListener('click', () => showCreditNoteForm(button.dataset.invoiceId)))
		root.querySelectorAll('.generate-invoice-document').forEach((button) => button.addEventListener('click', async () => {
			try {
				const invoiceId=button.dataset.invoiceId
				const correction=(state.commercial?.invoices||[]).some((item)=>String(item.id)===String(invoiceId)&&(item.documentKind||'INVOICE')!=='INVOICE')
				const result=await api(`${apiBase}/commercial/invoices/${invoiceId}/document`,{method:'POST',feedback:false,loadingLabel:correction?'Prüfdokument des Korrekturbelegs wird erzeugt …':'Rechnungs-Prüfdokument und Zahlungs-QR werden erzeugt …',body:new URLSearchParams({createPdf:'true'})});await Promise.all([loadCaseFiles(state.currentCase.id),loadRecordType('document',state.currentCase.id),loadCommercial()]) // 0.92.9: Rechnungsstand neu laden – „Freigeben“ wird erst damit aktiv
				if(result.file?.pdfWarning)notifyWarning(result.file.pdfWarning);else {
					const qrState=result.file?.paymentQr?.rendering
					const qrNote=qrState==='SERVER_RENDERED_PNG'?' Der EPC-SEPA-Zahlcode wurde serverseitig erzeugt und in DOCX und PDF eingebettet.':qrState==='SUPPRESSED_FOR_DIRECT_DEBIT'?' Bei SEPA-Lastschrift wird bestimmungsgemäß kein Überweisungs-QR ausgegeben.':qrState==='DISABLED_BY_CONFIGURATION'?' Der Zahlungs-QR ist in den Rechnungseinstellungen oder im Niederlassungsprofil deaktiviert.':' Der Status der Zahlungs-QR-Ausgabe konnte nicht ermittelt werden.'
					const eInvoice=result.file?.eInvoice
					const eNote=!eInvoice?'Das Rechnungs-Prüf-PDF wurde im Fallordner abgelegt.':eInvoice.embedded?(eInvoice.pdfa?`Das Rechnungs-PDF wurde als ZUGFeRD-Rechnung (PDF/A-${eInvoice.pdfa}, eingebettete factur-x.xml${eInvoice.validationStatus==='NORMATIV_VALIDATED'?', normativ geprüft':''}) im Fallordner abgelegt.`:'Das Rechnungs-PDF mit eingebetteter factur-x.xml wurde im Fallordner abgelegt.'):'Rechnungs-PDF und E-Rechnungs-XML wurden getrennt im Fallordner abgelegt.'
					if(eInvoice&&(!eInvoice.embedded||!eInvoice.pdfa||eInvoice.normativeValidation==='INVALID'))notifyWarning(eInvoice.complianceNote)
					notifySuccess(eNote+qrNote)
				}; render()
			} catch (error) { notifyError(error.message) }
		}))
		root.querySelectorAll('.preview-invoice-document').forEach((button) => button.addEventListener('click', async () => {
			button.disabled = true
			try { await showInvoiceDocumentPreview(button.dataset.invoiceId, button.dataset.invoiceNumber || '') }
			catch (error) { notifyError(error.message) }
			finally { if (button.isConnected) button.disabled = false }
		}))
		root.querySelectorAll('.jump-to-service').forEach((button) => button.addEventListener('click', () => {
			const row = document.getElementById(`bp-service-row-${button.dataset.serviceId}`)
			if (!row) return
			row.scrollIntoView({ behavior: 'smooth', block: 'center' })
			row.classList.remove('bp-row-highlight')
			void row.offsetWidth
			row.classList.add('bp-row-highlight')
			row.querySelector('[data-performed]')?.focus({ preventScroll: true })
		}))
	}
	/** 0.79.3: Nach dem ersten Speichern eines neuen Falls die Reiter freigeben, ohne neu zu zeichnen (Eingabefokus bleibt). */
	function unlockCaseTabs() {
		root.querySelectorAll('.bp-case-tabs [data-case-tab].is-locked').forEach((button) => { button.disabled = false; button.removeAttribute('aria-disabled'); button.classList.remove('is-locked'); button.title = `Arbeitsbereich ${button.textContent} öffnen.` })
		root.querySelectorAll('#case-area-select option:disabled').forEach((option) => { option.disabled = false })
		root.querySelector('.bp-case-unsaved-hint')?.remove()
		const eyebrow = root.querySelector('.bp-page-head .bp-eyebrow')
		if (eyebrow && state.currentCase?.caseNumber) eyebrow.textContent = caseEyebrow(state.currentCase)
	}
	// 0.82.1: Name im Seitenkopf nach dem Speichern nachziehen (das Formular wird beim automatischen Speichern nicht neu aufgebaut).
	function updateCaseHeading() {
		const heading = root.querySelector('.bp-view-case-detail .bp-page-head h2')
		if (heading && state.currentCase) heading.textContent = caseDisplayName(state.currentCase)
	}
	function rerenderKeepingCaseForm(saveText = '', saveState = '') {
		const form = document.getElementById('case-form')
		if (!form || state.view !== 'case-detail') { render(); return }
		const active = document.activeElement
		const activeName = active && form.contains(active) ? active.getAttribute('name') || '' : ''
		let selection = null
		try { if (activeName && typeof active.selectionStart === 'number') selection = [active.selectionStart, active.selectionEnd] } catch { /* Feldtyp ohne Auswahl */ }
		const values = new Map()
		form.querySelectorAll('input[name], select[name], textarea[name]').forEach((field) => { if (!['checkbox', 'radio', 'file'].includes(field.type)) values.set(field.name, field.value) })
		const scrollTop = root.querySelector('.bp-content')?.scrollTop || 0
		render()
		const content = root.querySelector('.bp-content'); if (content) content.scrollTop = scrollTop
		const next = document.getElementById('case-form'); if (!next) return
		let changed = null
		next.querySelectorAll('input[name], select[name], textarea[name]').forEach((field) => {
			if (!values.has(field.name) || ['checkbox', 'radio', 'file'].includes(field.type) || field.value === values.get(field.name)) return
			field.value = values.get(field.name); changed = field // während des Speicherns weitergetippt
		})
		const label = document.getElementById('case-save-state')
		if (label && saveText) { label.textContent = saveText; label.dataset.state = saveState }
		if (activeName) {
			const field = next.querySelector(`[name="${CSS.escape(activeName)}"]`)
			field?.focus()
			if (selection) try { field.setSelectionRange(selection[0], selection[1]) } catch { /* Feldtyp ohne Auswahl */ }
		}
		if (changed) changed.dispatchEvent(new Event('change', { bubbles: true }))
	}
	function showNewCase() {
		state.newCase = true; state.currentCaseId = 0; state.caseCreationToken = createToken(); state.view = 'case-detail'; state.caseTab = 'master'; state.masterTab = 'Personendaten'
		state.currentCase = { caseNumber: 'Neuer Fall', firstName: '', lastName: '', masterData: { first_name: '', last_name: '', guardianship_status: 'NEIN', death_time_mode: 'EXAKT', last_residence_country: 'Deutschland', guardian_country: 'Deutschland', order_client_country: 'Deutschland', invoice_country: 'Deutschland', responsible_employee: currentUser(), status: 'NEU' } }
		render()
	}
	async function openDeepLinkedTask() {
		const params = new URLSearchParams(window.location.search)
		const caseId = Number(params.get('caseId') || 0)
		const taskId = Number(params.get('taskId') || 0)
		const taskUid = params.get('taskUid') || ''
		if (!caseId && !taskId && !taskUid) return context.openAppUpdateLink ? context.openAppUpdateLink(params) : false // 0.92.16: Link aus der Benachrichtigung „neue Version“
		try {
			if (caseId) {
				state.currentCase = await api(`${urls.cases}/${caseId}`)
				state.currentCaseId = caseId
				await Promise.all([api(`${apiBase}/cases/${caseId}/completeness`).then((result) => { state.caseCompleteness = result }), loadSideOrders(caseId)])
				state.assistantSidebar.caseId = caseId
				globalThis.localStorage?.setItem('bestatter-assistant-case-id', String(caseId))
				state.view = 'case-detail'; state.caseTab = taskId || taskUid ? 'task' : (params.get('tab') === 'notes' ? 'notes' : 'overview') // 0.91.0: Erwähnung öffnet „Notizen“
				await loadProcess(caseId)
				if (taskId || taskUid) await loadRecordType('task', caseId)
			} else {
				state.view = 'task'
			}
			render()
			const item = (state.records.task || []).find((record) => (taskId > 0 && Number(record.id) === taskId) || (taskUid !== '' && record.data?.nextcloud?.uid === taskUid))
			if (item) showRecordForm('task', item.caseId || caseId, item)
			else if (taskId || taskUid) notifyWarning('Die verlinkte Aufgabe wurde in diesem Fall nicht gefunden. Bitte die Aufgaben aus Nextcloud aktualisieren oder den Eintrag erneut speichern.')
			return true
		} catch (error) {
			notifyError(`Der Aufgabenlink konnte nicht vollständig geöffnet werden: ${error.message}`)
			return false
		}
	}
	Promise.all([api(urls.dashboard), api(`${apiBase}/dashboard/personal-day`), api(`${apiBase}/cases/search?status=ALL&branch=ALL&responsible=ALL&limit=25&offset=0&kind=${state.caseSearch.kind}`), loadRecordType('task'), loadRecordType('schedule'), api(recordUrl('contact')), loadStartupData({ api, apiBase, urls })]) // 0.92.10: Kataloge gebündelt in /api/startup
		.then(async ([dashboard, personalDay, caseResult, , , contacts, start]) => {
			const { team, helpAvailability } = start; state.labels = start.labels; state.documentKinds = start.documentKinds
			state.dashboard = dashboard; state.personalDay = personalDay; state.team = team; state.cases = caseResult.items || []; state.caseSearch = { ...state.caseSearch, ...caseResult }; state.customizing = start.customizing.lists || []; state.burialVariantRules = start.burialRules || []; state.surchargeRules = start.surcharges || []; Object.assign(state.help, { available: Boolean(helpAvailability?.available), chat: Boolean(helpAvailability?.chat) }); state.records.contact = contacts; applyCatalog(start.articles); state.branches = start.branches; state.documentTemplates = start.documentTemplates; state.documentTemplateOptions = start.documentTemplateOptions; state.deregistrationTemplates = start.deregistrationTemplates; state.invoiceSettings = start.invoiceSettings; state.schedulePresets = start.schedulePresets; state.scheduling = start.scheduling; state.assistantConfiguration = start.assistantConfiguration; state.appUpdate = start.appUpdate || null; state.onboarding = team?.isBestatterAdmin ? await api(`${apiBase}/operations/onboarding`, { feedback: false }).catch(() => ({ ready: true, completed: false })) : { ready: true, completed: false } // 0.92.8: Ersteinrichtung nur für Bestatter-Administratoren abfragen (kein 403 und keine Warnung im Nextcloud-Protokoll bei jedem Seitenaufruf)
			initializeAssistantCapture(); await caseGuidance.loadRoleStatus()
			if (!await openDeepLinkedTask()) { await restoreWorkspace({ state, urls, apiBase, api, loadMasterDataTab, loadRecordType, loadCaseFiles, loadAllCaseFiles, loadCommercial, loadSystemCheck, loadOperationsCockpit, loadReportingSummary, loadPaperlessInbox, loadPaperlessConfiguration, schedulingUrl, deregistrationUrl, notifyWarning }); if (state.view === 'case-detail' && state.currentCase) await Promise.all([loadProcess(state.currentCase.id), context.loadCaseKindData(state.currentCase.id)]); if (state.view === 'customizing' && state.customizingTab === 'processes') await loadProcessAdmin().catch(() => {}); render() }
			refreshGroupwareSilently().catch(() => {})
		})
		.catch((error) => { root.innerHTML = `<p class="bp-error">${esc(error.message)}</p>` })
	window.addEventListener('focus', () => { refreshGroupwareSilently().catch(() => {}) })
	window.setInterval(() => { refreshGroupwareSilently().catch(() => {}) }, 60000)
	navigationModule.installMediaListeners(); installTableFieldLabels(root) // 0.92.10: Feldnamen in Tabellen für Screenreader
}())
