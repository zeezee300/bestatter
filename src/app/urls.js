// 0.92.20: Adressen der App-API (aus main.js). Die Grundadressen stehen als data-Attribute am Wurzelelement.
export function createUrls(root) {
	const urls = {
		dashboard: root.dataset.dashboardUrl,
		team: root.dataset.teamUrl,
		cases: root.dataset.casesUrl,
		customizing: root.dataset.customizingUrl,
		schema: root.dataset.caseSchemaUrl,
	}
	const apiBase = urls.cases.replace(/\/cases(?:$|[?].*)/, '')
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
	return {
		appVersion: root.dataset.appVersion || '',
		urls,
		apiBase,
		recordUrl,
		recordItemUrl,
		articleUrl,
		caseServicesUrl,
		sideOrdersUrl,
		commercialUrl,
		schedulePresetsUrl,
		schedulingUrl,
		documentTemplateUrl,
		documentTemplateOptionsUrl,
		deregistrationTemplateUrl,
		deregistrationUrl,
		documentUrl,
		caseFilesUrl,
		allCaseFilesUrl,
		branchUrl,
		invoiceSettingsUrl,
		actionsUrl,
		executeActionUrl,
	}
}
