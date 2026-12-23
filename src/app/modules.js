// 0.92.20: Erzeugt die Fachmodule und hängt ihre Funktionen an den gemeinsamen Kontext (aus main.js). Die Reihenfolge bleibt
// wie bisher; Module greifen auf andere Module über den Kontext zu (ctx.x(...)), daher genügt es, dass alles vor der ersten Anzeige da ist.
import { createAccountingModule } from '../modules/accounting.js'
import { createAdministrationModule } from '../modules/administration.js'
import { createAppUpdateModule } from '../modules/app-update.js'
import { createAssistantModule } from '../modules/assistant.js'
import { createCaseDeletion } from '../modules/case-deletion.js'
import { createCaseGuidance } from '../modules/case-guidance.js'
import { createCaseNotesModule } from '../modules/case-notes.js'
import { createCasesModule } from '../modules/cases.js'
import { createCommercialModule } from '../modules/commercial.js'
import { createCustomizingModule } from '../modules/customizing.js'
import { createDocumentKindsModule } from '../modules/document-kinds.js'
import { createDocumentTemplatesModule } from '../modules/document-templates.js'
import { createDocumentsModule } from '../modules/documents.js'
import { createHelpModule } from '../modules/help.js'
import { createLabelsModule } from '../modules/labels.js'
import { createMasterDataModule } from '../modules/master-data.js'
import { createNavigation } from '../modules/navigation.js'
import { createOperatingModeModule } from '../modules/operating-mode.js'
import { createOrderFormModule } from '../modules/order-form.js'
import { createOrderSignature } from '../modules/order-signature.js'
import { createPaperlessModule } from '../modules/paperless.js'
import { createPrecareModule } from '../modules/precare.js'
import { createProcessModule } from '../modules/process.js'
import { createRecordsModule } from '../modules/records.js'
import { createRequiredDocumentsModule } from '../modules/required-documents.js'
import { createSetupPackageModule } from '../modules/setup-package.js'

export function createModules(context) {
	const caseGuidance = createCaseGuidance(context)
	const documentTemplatesModule = createDocumentTemplatesModule(context)
	const orderSignature = createOrderSignature(context)
	Object.assign(context, caseGuidance, documentTemplatesModule)
	const assistantModule = createAssistantModule(context)
	Object.assign(context, assistantModule)
	const helpModule = createHelpModule(context)
	Object.assign(context, helpModule)
	const casesModule = createCasesModule(context)
	Object.assign(context, casesModule)
	const caseDeletion = createCaseDeletion(context, { loadCaseSearch: casesModule.loadCaseSearch, caseGuidance })
	const labelsModule = createLabelsModule(context)
	Object.assign(context, labelsModule)
	const documentKindsModule = createDocumentKindsModule(context)
	Object.assign(context, documentKindsModule)
	const recordsModule = createRecordsModule(context)
	Object.assign(context, recordsModule)
	const commercialModule = createCommercialModule(context)
	Object.assign(context, commercialModule)
	const documentsModule = createDocumentsModule(context)
	Object.assign(context, documentsModule)
	// 0.92.23: Erforderliche Unterlagen je Familienstand, Angaben aus Dokument lesen
	Object.assign(context, createRequiredDocumentsModule(context))
	const orderFormModule = createOrderFormModule(context)
	Object.assign(context, orderFormModule)
	const setupPackageModule = createSetupPackageModule(context)
	Object.assign(context, setupPackageModule)
	const accountingModule = createAccountingModule(context)
	Object.assign(context, accountingModule) // 0.90.0: Buchhaltungsexport (DATEV)
	const administrationModule = createAdministrationModule(context)
	Object.assign(context, administrationModule)
	const customizingModule = createCustomizingModule(context)
	Object.assign(context, customizingModule)
	const masterDataModule = createMasterDataModule(context)
	Object.assign(context, masterDataModule) // 0.92.0: Einstellungen → Stammdaten
	const paperlessModule = createPaperlessModule(context)
	Object.assign(context, paperlessModule)
	// 0.92.17: Betriebsmodus Test/Produktiv; 0.92.16: Meldung neuer Versionen (OP-084); 0.89.7: Vorsorge, Einlösen, Auftrag als Sterbefall weiterführen; 0.91.0: Fallnotizen
	Object.assign(context, createPrecareModule(context), createCaseNotesModule(context), createAppUpdateModule(context), createOperatingModeModule(context))
	const processModule = createProcessModule(context)
	Object.assign(context, processModule, { runProcessStepAction: processModule.runStepAction })
	// 0.82.0 (OP-066): Seitennavigation links
	const navigationModule = createNavigation(context)
	Object.assign(context, navigationModule)
	// Objekte, deren Funktionen nicht einzeln im Kontext liegen, für bind.js, case-form.js, order-form-binding.js und start.js
	Object.assign(context, { caseGuidance, caseDeletion, orderSignature, documentTemplatesModule, navigationModule })
	return context
}
