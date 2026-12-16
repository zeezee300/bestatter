<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\AppUpdateService;
use OCA\Bestatter\Service\ArticleService;
use OCA\Bestatter\Service\AssistantService;
use OCA\Bestatter\Service\BurialVariantRuleService;
use OCA\Bestatter\Service\CaptureImportService;
use OCA\Bestatter\Service\ConfigurationService;
use OCA\Bestatter\Service\CustomizingService;
use OCA\Bestatter\Service\DocumentKindService;
use OCA\Bestatter\Service\HelpAssistantService;
use OCA\Bestatter\Service\LabelService;
use OCA\Bestatter\Service\OperatingModeService;
use OCA\Bestatter\Service\ProcessActionService;
use OCA\Bestatter\Service\SchedulingService;
use OCA\Bestatter\Service\SurchargeRuleService;
use OCA\Bestatter\Service\TeamService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

/**
 * 0.92.10: Stammdaten für den Start der Oberfläche in einer Abfrage.
 *
 * Vorher lud die App beim Öffnen 16 Kataloge einzeln (Artikel, Niederlassungen, Vorlagen, Terminarten …).
 * Jede Abfrage startet Nextcloud vollständig neu; bei wenigen PHP-Prozessen auf dem Server warteten sie
 * aufeinander. Die Teile liefern exakt dasselbe wie die Einzelrouten (gleiche Service-Aufrufe, keine
 * Rollenprüfung – alle Kataloge sind für jedes Mitglied der Bestatter-Gruppe lesbar; die Gruppe prüft die
 * BestatterAccessMiddleware). Scheitert ein Teil, fehlt nur dieser Schlüssel; die Oberfläche lädt ihn dann
 * über die Einzelroute nach und zeigt deren Fehlermeldung wie bisher.
 */
class StartupApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private TeamService $teamService,
		private CustomizingService $customizingService,
		private ArticleService $articles,
		private ConfigurationService $configuration,
		private SurchargeRuleService $surcharges,
		private BurialVariantRuleService $burialRules,
		private ProcessActionService $actions,
		private SchedulingService $scheduling,
		private AssistantService $assistant,
		private CaptureImportService $captureImports,
		private HelpAssistantService $help,
		private LabelService $labels,
		private DocumentKindService $documentKinds,
		private LoggerInterface $logger,
		private ?AppUpdateService $appUpdates = null,
		private ?OperatingModeService $operatingMode = null,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function startup(): DataResponse {
		$parts = [
			'team' => fn () => $this->teamService->overview(),
			'customizing' => function () {
				$this->customizingService->ensureSeedData();
				return $this->customizingService->overview();
			},
			'articles' => fn () => $this->articles->catalog(),
			'branches' => fn () => $this->configuration->branches(),
			'documentTemplates' => fn () => $this->configuration->documents(),
			'documentTemplateOptions' => fn () => $this->configuration->documentTemplateOptions(),
			'deregistrationTemplates' => fn () => $this->configuration->deregistrations(),
			'invoiceSettings' => fn () => $this->configuration->invoiceSettings(),
			'schedulePresets' => fn () => $this->actions->schedulePresets(),
			'scheduling' => fn () => $this->scheduling->catalog(true),
			'assistantConfiguration' => fn () => $this->assistant->configuration() + ['ocr' => $this->captureImports->ocrAvailability()],
			'burialRules' => fn () => $this->burialRules->all(),
			'surcharges' => fn () => $this->surcharges->all(),
			'helpAvailability' => fn () => $this->help->availability(),
			'labels' => fn () => $this->labels->catalog(),
			'documentKinds' => fn () => $this->documentKinds->catalog(),
			// 0.92.16 (OP-084): Hinweis auf neue Versionen nur für die Bestatter-Administration (sonst null).
			'appUpdate' => fn () => $this->appUpdates !== null && $this->teamService->isBestatterAdmin() ? $this->appUpdates->status() : null,
			// 0.92.17: Betriebsmodus (Hinweisleiste „Testbetrieb“, Versanddialoge).
			'operatingMode' => fn () => $this->operatingMode?->status(),
		];
		$result = [];
		foreach ($parts as $key => $load) {
			try {
				$result[$key] = $load();
			} catch (\Throwable $error) {
				// Nur diesen Teil weglassen; die Oberfläche fragt ihn einzeln nach.
				$this->logger->warning('Startdaten der Bestatter-App: Teil konnte nicht geladen werden.', ['part' => $key, 'exception' => $error]);
			}
		}
		return new DataResponse($result);
	}
}
