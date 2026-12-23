<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\TeamService;
use OCA\Bestatter\Service\TemplateUpdateService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;

/**
 * 0.93.1 – mitgelieferte Änderungen an Dokumentvorlagendefinitionen: Vorschau und ausdrückliche
 * Übernahme durch die Bestatter-Administration (Systemprüfung).
 */
class TemplateUpdateApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private TeamService $team,
		private TemplateUpdateService $updates,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function status(): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->updates->run(false));
	}

	#[NoAdminRequired]
	public function apply(string $file): DataResponse {
		$this->team->requireBestatterAdmin();
		return new DataResponse($this->updates->applyOverride($file));
	}
}
