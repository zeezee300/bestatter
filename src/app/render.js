// 0.92.20: Zeichnen der Oberfläche (aus main.js ausgelagert): Seitentitel, Neuaufbau, Scrollposition je Ansicht.
import { CASE_KIND_LABELS, CASE_LIST_VIEWS, caseKindOf } from '../modules/case-kinds.js'
import { keepScroll } from '../modules/scroll-keep.js'
import { rememberWorkspace } from '../modules/workspace.js'
import { showOutdatedBanner } from '../modules/version-guard.js'

export function createRenderer(context) {
	function title() {
		const { mainNavigation, state } = context
		if (state.view === 'case-detail') return caseKindOf(state.currentCase) === 'STERBEFALL' ? 'Fallakte' : CASE_KIND_LABELS[caseKindOf(state.currentCase)]
		return mainNavigation.find((item) => item[0] === state.view)?.[1] || 'Bestatter'
	}
	let renderedLocationKey = ''
	const scrollPositions = new Map()
	function renderLocationKey() {
		const { state } = context
		const parts = [state.view]
		if (state.view === 'case-detail')
			parts.push(
				String(state.currentCase?.id || 0),
				state.caseTab || '',
				state.masterTab || '',
				String(state.activeSideOrderId || 0),
				state.sideOrderView || '',
			)
		if (state.view === 'customizing') parts.push(state.customizingTab || '')
		if (state.view === 'master-data') parts.push(state.masterDataTab || '')
		if (state.view === 'administration') parts.push(state.administrationTab || '')
		return parts.join(':')
	}
	function render() {
		const {
			accountingView,
			administration,
			assistantSidebarView,
			bind,
			caseDetail,
			caseList,
			customizing,
			dashboardView,
			enhanceAccessibility,
			esc,
			guidedCaptureView,
			helpView,
			masterDataView,
			navigationModule,
			paperlessInboxView,
			recordLabels,
			recordsView,
			redirectToMasterData,
			root,
			state,
		} = context
		// 0.79.3: „Neuer Fall“ endet, sobald ein Fall mit Fallnummer angezeigt wird. Vorher blieb die Markierung stehen, wenn man
		// „Neuen Sterbefall anlegen“ ohne Eingabe verließ und einen bestehenden Fall öffnete – dessen Stammdaten wurden dann als neuer Fall gespeichert.
		if (state.newCase && Number(state.currentCase?.id || 0)) {
			state.newCase = false
			state.caseCreationToken = null
		}
		const nextLocationKey = renderLocationKey()
		const currentContent = root.querySelector('.bp-content')
		if (renderedLocationKey && currentContent)
			scrollPositions.set(renderedLocationKey, { top: currentContent.scrollTop || 0, left: currentContent.scrollLeft || 0 })
		const scrollPosition = scrollPositions.get(nextLocationKey) || null,
			restoreScroll = keepScroll(root) // 0.92.18: Bereiche mit data-keep-scroll (z. B. Liste der Wertelisten) behalten ihre Position
		let content = dashboardView()
		if (state.view === 'capture') content = guidedCaptureView()
		else if (CASE_LIST_VIEWS.includes(state.view)) content = caseList()
		else if (state.view === 'case-detail') content = caseDetail()
		else if (state.view === 'inbox') content = paperlessInboxView()
		else if (recordLabels[state.view]) content = recordsView(state.view)
		else if ((redirectToMasterData() || state.view === 'master-data') && state.team?.isBestatterAdmin)
			content = masterDataView() // 0.92.0: alte Orte (Wertelisten, Marker, Niederlassungen, Leistungen) → Stammdaten
		else if (state.view === 'customizing') content = customizing()
		else if (state.view === 'administration') content = administration()
		else if (state.view === 'accounting' && state.team?.canUseAccounting) content = accountingView()
		const setupNotice = Boolean(state.team.isBestatterAdmin && state.onboarding?.ready === false),
			testBanner = context.testModeBanner?.() || '' // 0.92.17: Hinweisleiste Testbetrieb
		const setupHint = setupNotice
			? '<aside class="bp-warning"><b>Einrichtungshinweis:</b> Mindestens eine Bereitschaftsprüfung ist noch offen. ' +
				'Der laufende Fachbetrieb bleibt zugänglich; Details stehen unter Administration → Ersteinrichtung. ' +
				'<button type="button" class="bp-link-button" data-help-open="h-ersteinrichtung-durchfuehren">Was bedeutet das?</button></aside>'
			: ''
		const notices = setupNotice || testBanner ? `<div class="bp-main-notices">${testBanner}${setupHint}</div>` : ''
		const main =
			`<main class="bp-main${setupNotice || testBanner ? ' bp-main-with-notice' : ''}">${navigationModule.mobileBarView(title())}${notices}` +
			`<h1 class="hidden-visually">${esc(title())}</h1>` +
			`<section class="bp-content"><div class="bp-workspace bp-view-${esc(state.view)}">${content}</div></section></main>`
		root.innerHTML = `<div class="${navigationModule.shellClass()}">${navigationModule.navigationView()}${main}</div>${assistantSidebarView()}${helpView()}`
		// 0.92.21: Hinweis „Neue Version installiert“ bleibt über jeden Neuaufbau hinweg sichtbar
		if (state.outdatedVersion) showOutdatedBanner(root, state.outdatedVersion.server, state.outdatedVersion.page, { esc })
		renderedLocationKey = nextLocationKey
		rememberWorkspace(state)
		bind()
		enhanceAccessibility(root)
		restoreScroll(scrollPosition) // 0.92.18: sofort, ohne kurzes Springen an den Anfang
		if (scrollPosition)
			requestAnimationFrame(() => {
				const refreshedContent = root.querySelector('.bp-content')
				if (refreshedContent && renderedLocationKey === nextLocationKey) refreshedContent.scrollTo(scrollPosition)
			})
	}
	return { title, render }
}
