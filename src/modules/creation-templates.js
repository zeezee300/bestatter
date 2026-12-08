import { handbookMoreLink } from './handbook.js'
// 0.92.13: Customizing → Anlagevorlagen. Eine Vorlage legt fest, womit ein neuer Sterbefall, Auftrag oder eine Vorsorge startet:
// Bestattungsvariante, Trauerfeier, bei Aufträgen die Auftragsart, dazu Leistungen bzw. Pakete aus dem Leistungskatalog und
// auf Wunsch die typischen Fremdkosten. Gewählt wird sie im Anlage-Dialog (modules/case-create.js). Speichern nur die
// Bestatter-Administration; der Server prüft das und die Verweise.

export function createCreationTemplatesModule(ctx) {
	const { root, apiBase, state } = ctx
	const api = (...args) => ctx.api(...args)
	const esc = (...args) => ctx.esc(...args)
	const render = (...args) => ctx.render(...args)
	const url = () => `${apiBase}/creation-templates`

	async function load() {
		try { state.creationTemplateSettings = await api(url(), { feedback: false, loadingLabel: false }) } catch (error) { state.creationTemplateSettings = { templates: [], error: error.message } }
		return state.creationTemplateSettings
	}

	const options = (entries, selected) => entries.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`).join('')

	function articleRow(entry, settings, disabled) {
		const known = (settings.articles || []).some((article) => article.articleNumber === entry.article)
		const list = (settings.articles || []).filter((article) => article.active || article.articleNumber === entry.article).map((article) => [article.articleNumber, `${article.articleNumber} · ${article.shortName}${article.articleType === 'PAKET' ? ' (Paket)' : ''}${article.active ? '' : ' – inaktiv'}`])
		if (entry.article && !known) list.unshift([entry.article, `${entry.article} – nicht im Leistungskatalog`])
		return `<tr data-template-article><td><select data-template-article-number aria-label="Artikel" ${disabled}><option value="">Artikel wählen</option>${options(list, entry.article || '')}</select></td><td><input data-template-article-quantity type="text" inputmode="decimal" aria-label="Menge" value="${esc(String(entry.quantity ?? 1).replace('.', ','))}" ${disabled}></td><td>${disabled ? '' : '<button type="button" class="bp-secondary" data-template-article-remove>Entfernen</button>'}</td></tr>`
	}

	function templateRow(template, settings, disabled) {
		const kinds = template.caseKinds || ['STERBEFALL']
		const variants = [['', 'nicht festlegen'], ...(settings.variants || []).map((variant) => [variant.value, variant.label])]
		if (template.burialVariantCode && !(settings.variants || []).some((variant) => variant.value === template.burialVariantCode)) variants.push([template.burialVariantCode, `${template.burialVariantCode} – unbekannt`])
		const types = [['', 'beliebig (im Dialog wählen)'], ...(settings.orderTypes || []).map((type) => [type.key, `${type.label}${type.active ? '' : ' – deaktiviert'}`])]
		const ceremony = Object.entries(settings.ceremonyOptions || { '': 'nicht festlegen', 1: 'mit Trauerfeier', 0: 'ohne Trauerfeier' }).sort(([left], [right]) => ({ '': 0, 1: 1, 0: 2 })[left] - ({ '': 0, 1: 1, 0: 2 })[right])
		const lines = (template.articles || []).map((entry) => articleRow(entry, settings, disabled)).join('')
		return `<article class="bp-order-type bp-creation-template" data-creation-template data-key="${esc(template.key || '')}">
			<div class="bp-form-grid">
				<label><span>Bezeichnung</span><input data-template-field="label" maxlength="80" value="${esc(template.label || '')}" placeholder="z. B. Feuerbestattung mit Urnentrauerfeier" ${disabled} required></label>
				<label><span>Schlüssel</span><input data-template-field="key" maxlength="60" value="${esc(template.key || '')}" ${template.key ? 'readonly' : ''} placeholder="wird aus der Bezeichnung gebildet" ${disabled}></label>
				<label class="bp-span-2"><span>Beschreibung (erscheint im Anlage-Dialog)</span><input data-template-field="description" maxlength="300" value="${esc(template.description || '')}" ${disabled}></label>
				<fieldset class="bp-span-2"><legend>Gilt für</legend><label class="bp-inline-check"><input type="checkbox" data-template-kind value="STERBEFALL" ${kinds.includes('STERBEFALL') ? 'checked' : ''} ${disabled}> Sterbefälle</label> <label class="bp-inline-check"><input type="checkbox" data-template-kind value="AUFTRAG" ${kinds.includes('AUFTRAG') ? 'checked' : ''} ${disabled}> Aufträge ohne Sterbefall</label> <label class="bp-inline-check"><input type="checkbox" data-template-kind value="VORSORGE" ${kinds.includes('VORSORGE') ? 'checked' : ''} ${disabled}> Vorsorgen</label></fieldset>
				<label><span>Bestattungsvariante (bei Vorsorgen: Wunsch)</span><select data-template-field="burialVariantCode" ${disabled}>${options(variants, template.burialVariantCode || '')}</select></label>
				<label><span>Trauerfeier</span><select data-template-field="withCeremony" ${disabled}>${options(ceremony, template.withCeremony ?? '')}</select></label>
				<label data-template-order-type ${kinds.includes('AUFTRAG') ? '' : 'hidden'}><span>Auftragsart (bei Aufträgen)</span><select data-template-field="orderType" ${disabled}>${options(types, template.orderType || '')}</select></label>
				<label class="bp-inline-check"><input type="checkbox" data-template-field="typicalCosts" ${template.typicalCosts ? 'checked' : ''} ${disabled}> Typische Fremdkosten mit übernehmen (nur Sterbefälle)</label>
				<label class="bp-inline-check"><input type="checkbox" data-template-field="active" ${template.active !== false ? 'checked' : ''} ${disabled}> Aktiv</label>
			</div>
			<details ${lines ? 'open' : ''}><summary>Leistungen${(template.articles || []).length ? ` (${template.articles.length})` : ''}</summary><p class="bp-muted">Diese Artikel bzw. Pakete stehen nach dem Anlegen als Positionen im Reiter „Leistungen“ – als Entwurf, Preise aus der Preisliste der Niederlassung. Pakete bringen ihre Stückliste mit.</p>
				<div class="bp-table-scroll"><table class="bp-typical-table"><thead><tr><th>Artikel</th><th>Menge</th><th></th></tr></thead><tbody data-template-articles>${lines || '<tr data-template-articles-empty><td colspan="3" class="bp-empty">Keine Leistungen – die Vorlage setzt dann nur Bestattungsart bzw. Auftragsart.</td></tr>'}</tbody></table></div>
				${disabled ? '' : '<div class="bp-row-actions"><button type="button" class="bp-secondary" data-template-article-add>Leistung hinzufügen</button></div>'}</details>
			<div class="bp-row-actions">${disabled ? '' : '<button type="button" class="bp-secondary" data-template-remove>Vorlage entfernen</button>'}</div>
		</article>`
	}

	function view() {
		const settings = state.creationTemplateSettings
		if (!settings) return '<section class="bp-panel"><p class="bp-muted">Anlagevorlagen werden geladen …</p></section>'
		if (settings.error) return `<section class="bp-panel"><p class="bp-warning">${esc(settings.error)}</p></section>`
		const disabled = settings.canEdit ? '' : 'disabled'
		return `<section class="bp-panel bp-order-types bp-creation-templates" data-creation-templates>
			<div class="bp-panel-head"><div><h3>Anlagevorlagen</h3><p class="bp-muted">Vorlagen für „Neuen Sterbefall anlegen“, „Neuen Auftrag anlegen“ und „Neue Vorsorge anlegen“ – zum Beispiel „Erdbestattung mit Trauerfeier“ oder „Feuerbestattung mit Urnentrauerfeier“. Die Vorlage setzt Bestattungsvariante und Trauerfeier und übernimmt die hinterlegten Leistungen als Entwurf.${handbookMoreLink('customizing-anlagevorlagen', esc)}</p></div></div>
			${settings.canEdit ? '' : '<p class="bp-muted">Nur Bestatter-Administratoren können die Anlagevorlagen ändern.</p>'}
			<div data-creation-template-list>${(settings.templates || []).map((template) => templateRow(template, settings, disabled)).join('') || '<p class="bp-empty" data-creation-templates-empty>Noch keine Anlagevorlagen. Das Standard-Einrichtungspaket bringt Beispiele mit (Administration → Einrichtungspaket).</p>'}</div>
			<p class="bp-card-state" data-creation-templates-state aria-live="polite"></p>
			${settings.canEdit ? '<div class="bp-row-actions"><button type="button" class="bp-secondary" data-template-add>Vorlage hinzufügen</button><button type="button" class="bp-primary" data-templates-save>Speichern</button></div>' : ''}
		</section>`
	}

	function collect(panel) {
		return [...panel.querySelectorAll('[data-creation-template]')].map((row, index) => {
			const value = (name) => row.querySelector(`[data-template-field="${name}"]`)
			return {
				key: value('key').value.trim(), label: value('label').value.trim(), description: value('description').value.trim(),
				caseKinds: [...row.querySelectorAll('[data-template-kind]:checked')].map((input) => input.value),
				burialVariantCode: value('burialVariantCode').value, withCeremony: value('withCeremony').value, orderType: value('orderType').value,
				typicalCosts: value('typicalCosts').checked, active: value('active').checked, sortOrder: (index + 1) * 10,
				articles: [...row.querySelectorAll('[data-template-article]')].map((line) => ({ article: line.querySelector('[data-template-article-number]').value, quantity: line.querySelector('[data-template-article-quantity]').value.trim().replace(',', '.') || '1' })).filter((line) => line.article),
			}
		}).filter((template) => template.key || template.label)
	}

	function bindRow(row) {
		row.querySelectorAll('[data-template-kind]').forEach((box) => box.addEventListener('change', () => { row.querySelector('[data-template-order-type]').hidden = !row.querySelector('[data-template-kind][value="AUFTRAG"]').checked }))
		const bindRemoveLines = () => row.querySelectorAll('[data-template-article-remove]').forEach((button) => { button.onclick = () => button.closest('tr').remove() })
		bindRemoveLines()
		row.querySelector('[data-template-article-add]')?.addEventListener('click', () => {
			row.querySelector('[data-template-articles-empty]')?.remove()
			// Zeile über eine Hilfstabelle einfügen: <tr> außerhalb einer Tabelle zerlegen manche HTML-Parser.
			const helper = document.createElement('table'); helper.innerHTML = `<tbody>${articleRow({ article: '', quantity: 1 }, state.creationTemplateSettings, '')}</tbody>`
			row.querySelector('[data-template-articles]').append(...helper.querySelectorAll('tr'))
			bindRemoveLines()
		})
		row.querySelector('[data-template-remove]')?.addEventListener('click', () => row.remove())
	}

	function bind() {
		if (state.view !== 'customizing' || state.customizingTab !== 'creation-templates') return
		if (!state.creationTemplateSettings) { load().then(() => { if (state.view === 'customizing' && state.customizingTab === 'creation-templates') render() }); return }
		const panel = root.querySelector('[data-creation-templates]')
		if (!panel) return
		const message = panel.querySelector('[data-creation-templates-state]')
		panel.querySelectorAll('[data-creation-template]').forEach(bindRow)
		panel.querySelector('[data-template-add]')?.addEventListener('click', () => {
			panel.querySelector('[data-creation-templates-empty]')?.remove()
			panel.querySelector('[data-creation-template-list]').insertAdjacentHTML('beforeend', templateRow({ key: '', label: '', caseKinds: ['STERBEFALL'], withCeremony: '', articles: [], typicalCosts: true, active: true }, state.creationTemplateSettings, ''))
			const row = [...panel.querySelectorAll('[data-creation-template]')].at(-1)
			bindRow(row); row.querySelector('[data-template-field="label"]')?.focus()
		})
		panel.querySelector('[data-templates-save]')?.addEventListener('click', async () => {
			try {
				state.creationTemplateSettings = await api(url(), { method: 'PUT', feedback: false, body: new URLSearchParams({ settings: JSON.stringify({ templates: collect(panel) }) }) })
				state.creationTemplateSelection = null
				render(); ctx.notifySuccess('Anlagevorlagen gespeichert.')
			} catch (error) { message.textContent = error.message; message.dataset.state = 'error' }
		})
	}

	return { view, bind, load, collect }
}
