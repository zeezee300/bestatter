// Einstieg der Bestatter-App. 0.92.20: nur noch Aufbau und Start – Zustand, Adressen, API, Zeichnen, Ereignisse und
// Fachmodule liegen in src/app/ und src/modules/. Alle Teile teilen sich ein Kontextobjekt; Funktionen anderer Teile
// werden erst beim Aufruf aus dem Kontext gelesen, daher spielt die Reihenfolge des Zusammenbaus keine Rolle.
import { createUi } from './modules/ui.js'
import { createDialogManager } from './modules/dialog.js' // 0.92.27: gemeinsamer Dialograhmen
import { readWorkspace } from './modules/workspace.js'
import { createUrls } from './app/urls.js'
import { createInitialState } from './app/state.js'
import { fixedOptions, labels, listMap, mainNavigation, recordLabels, sections } from './app/definitions.js'
import { createRecordHelpers } from './app/record-helpers.js'
import { createApi } from './app/api.js'
import { createRenderer } from './app/render.js'
import { createRecordSync } from './app/record-sync.js'
import { createBinder } from './app/bind.js'
import { createCaseForm } from './app/case-form.js'
import { createOrderFormBinding } from './app/order-form-binding.js'
import { createCommercialBinding } from './app/commercial-binding.js'
import { createStart } from './app/start.js'
import { createModules } from './app/modules.js'

;(function () {
	'use strict'
	const root = document.getElementById('bestatter-app')
	if (!root) return
	const state = createInitialState(readWorkspace())
	const esc = (value) =>
		String(value ?? '').replace(
			/[&<>"']/g,
			(char) =>
				({
					'&': '&amp;',
					'<': '&lt;',
					'>': '&gt;',
					'"': '&quot;',
					"'": '&#039;',
				})[char],
		)
	const ui = createUi(root, esc)
	// 0.92.27: Der Rahmen beobachtet alle Fenster (auch Rückfragen der ui.js) und liefert die gemeinsamen Schließregeln.
	const dialogs = createDialogManager({
		esc,
		view: window,
		confirmDiscard: (question) => ui.confirmAction({
			title: question, message: 'Nicht gespeicherte Eingaben gehen verloren.',
			confirmLabel: 'Verwerfen', cancelLabel: 'Weiter bearbeiten', danger: true,
		}),
	})
	const { notifySuccess, notifyError, notifyWarning, beginLoading, confirmAction, promptAction, enhanceAccessibility } = ui
	const context = {
		root,
		state,
		esc,
		ui,
		dialogs,
		notifySuccess,
		notifyError,
		notifyWarning,
		beginLoading,
		confirmAction,
		promptAction,
		enhanceAccessibility,
		mainNavigation,
		recordLabels,
		sections,
		labels,
		listMap,
		fixedOptions,
		...createUrls(root),
		...createRecordHelpers(state),
	}
	Object.assign(context, createApi(context))
	Object.assign(context, createRenderer(context), createRecordSync(context), createBinder(context))
	Object.assign(context, createCaseForm(context), createOrderFormBinding(context), createCommercialBinding(context), createStart(context))
	createModules(context)
	context.start()
})()
