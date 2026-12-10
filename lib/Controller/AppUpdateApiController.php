<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\AppUpdateService;
use OCA\Bestatter\Service\TeamService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;

/** 0.92.16 (OP-084): Stand der Prüfung auf neue Versionen – nur für die Bestatter-Administration. */
class AppUpdateApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private TeamService $team,
		private AppUpdateService $updates,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function status(): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->updates->status());
	}

	#[NoAdminRequired]
	public function check(): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->updates->refresh(true));
	}

	#[NoAdminRequired]
	public function saveSettings(bool $enabled = true): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->updates->setEnabled($enabled));
	}
}
