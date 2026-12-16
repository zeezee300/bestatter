<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\OperatingModeService;
use OCA\Bestatter\Service\ProductionStartService;
use OCA\Bestatter\Service\TeamService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use OCP\IUserSession;

/** 0.92.17: Betriebsmodus (Testbetrieb/Produktivbetrieb). Stand für alle Mitglieder, Umstellung nur für die Bestatter-Administration. */
class OperatingModeApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private TeamService $team,
		private OperatingModeService $mode,
		private ProductionStartService $productionStart,
		private IUserSession $users,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function status(): DataResponse {
		return new DataResponse($this->mode->status());
	}

	#[NoAdminRequired]
	public function productionStartPreview(): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->productionStart->preview());
	}

	#[NoAdminRequired]
	public function productionStart(string $confirmation = ''): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->productionStart->execute($confirmation, $this->users->getUser()?->getUID() ?? ''));
	}

	#[NoAdminRequired]
	public function saveSettings(bool $markDocuments = true): DataResponse {
		$this->team->requireBestatterAdmin();
		$this->mode->setMarkDocuments($markDocuments);
		return new DataResponse($this->mode->status());
	}
}
