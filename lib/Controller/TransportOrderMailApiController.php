<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\CaseService;
use OCA\Bestatter\Service\TransportOrderMailService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;

/**
 * 0.92.29 – zusätzlicher, ausdrücklich bestätigter Versand des Transportauftrags an eingeteilte
 * Mitarbeitende. Zugriff app-weit über die BestatterAccessMiddleware; Empfänger und Inhalt prüft
 * der Dienst serverseitig gegen den gespeicherten Termin.
 */
class TransportOrderMailApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private CaseService $cases,
		private TransportOrderMailService $mail,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function preview(int $caseId, int $recordId): DataResponse {
		$case = $this->cases->getCase($caseId);
		return new DataResponse($this->mail->preview($case, $recordId));
	}

	#[NoAdminRequired]
	public function send(int $caseId, int $recordId, string $mail = '{}'): DataResponse {
		$case = $this->cases->getCase($caseId);
		$input = json_decode($mail, true, 512, JSON_THROW_ON_ERROR);
		if (!is_array($input)) {
			throw new \InvalidArgumentException('Ungültige Versanddaten.');
		}
		return new DataResponse($this->mail->send($case, $recordId, $input));
	}
}
