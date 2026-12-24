// 0.92.20: Kleine Hilfen rund um Einträge und Katalog (aus main.js).
import { knownCases as allKnownCases } from '../modules/known-cases.js'

export function createRecordHelpers(state) {
	const recordCaseNumber = (item) => String(item?.caseNumber || item?.data?.caseNumber || '')
	const recordAssigneeUid = (item) => String(item?.assigneeUid || item?.data?.assigneeUid || '')
	const recordAssigneeName = (item) => String(item?.assigneeName || item?.data?.assigneeName || recordAssigneeUid(item))
	const knownCases = () => allKnownCases(state)
	const recordCase = (item) => {
		const id = Number(item?.caseId || 0)
		if (!id) return null
		return state.cases.find((entry) => Number(entry.id) === id) || (state.caseOptions || []).find((entry) => Number(entry.id) === id) || null
	}
	const recordBranch = (item) => String(recordCase(item)?.branch || recordCase(item)?.masterData?.branch || '')
	const createToken = () =>
		globalThis.crypto?.randomUUID
			? globalThis.crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
	/** Übernimmt die Katalogantwort (Artikel, Warengruppen, Preislisten, Wertelisten) in den Zustand. */
	function applyCatalog(catalog = {}) {
		state.articles = catalog.articles || []
		state.articleGroupRules = catalog.groupRules || []
		state.catalogGroups = catalog.groups || []
		state.catalogAreas = catalog.areas || []
		state.priceLists = catalog.priceLists || state.priceLists || []
		for (const key of [
			'articleTypes',
			'taxClasses',
			'selectionRules',
			'funeralScopes',
			'bomPricing',
			'bomItemTypes',
			'printModes',
			'positionTypes',
			'quantityUnits',
		])
			if (Array.isArray(catalog[key])) state[key] = catalog[key]
		state.allowedVatRates = catalog.allowedVatRates || state.allowedVatRates
		state.countryProfiles = catalog.countryProfiles || state.countryProfiles
	}
	return { recordCaseNumber, recordAssigneeUid, recordAssigneeName, knownCases, recordCase, recordBranch, createToken, applyCatalog }
}
