<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\DocumentDataService;
use OCA\Bestatter\Service\ProcessService;
use OCA\Bestatter\Service\RequiredDocumentService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;

/**
 * 0.92.23: Erforderliche Unterlagen je Familienstand (Fall und Customizing) sowie Angaben aus Unterlagen lesen.
 * Lesen und Fallpflege für alle Mitglieder; die Liste im Customizing pflegt nur die Bestatter-Administration (im Service geprüft).
 */
class RequiredDocumentApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private RequiredDocumentService $requiredDocuments,
		private DocumentDataService $documentData,
		private ProcessService $process,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function catalog(): DataResponse {
		return new DataResponse($this->requiredDocuments->catalog());
	}

	#[NoAdminRequired]
	public function saveCatalog(string $items = '[]'): DataResponse {
		$decoded = json_decode($items, true, 512, JSON_THROW_ON_ERROR);
		return new DataResponse($this->requiredDocuments->saveCatalog(is_array($decoded) ? $decoded : []));
	}

	#[NoAdminRequired]
	public function resetCatalog(): DataResponse {
		return new DataResponse($this->requiredDocuments->resetCatalog());
	}

	#[NoAdminRequired]
	public function caseDocuments(int $caseId): DataResponse {
		return new DataResponse($this->requiredDocuments->evaluate($caseId));
	}

	#[NoAdminRequired]
	public function updateItem(int $caseId, string $key, string $item = '{}', string $expectedUpdatedAt = ''): DataResponse {
		$decoded = json_decode($item, true, 512, JSON_THROW_ON_ERROR);
		$result = $this->requiredDocuments->updateItem($caseId, $key, is_array($decoded) ? $decoded : [], $expectedUpdatedAt);
		$this->process->reconcileQuietly($caseId);
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	public function setComplete(int $caseId, string $complete = '1', string $note = '', string $expectedUpdatedAt = ''): DataResponse {
		$on = $complete === '1' || $complete === 'true';
		$result = $this->requiredDocuments->setComplete($caseId, $on, $note, $expectedUpdatedAt);
		if (!$on) {
			$result['reopened'] = $this->process->reopenRequiredDocumentRuns($caseId);
		}
		$this->process->reconcileQuietly($caseId);
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	public function readDocument(int $caseId, int $recordId, string $force = '0'): DataResponse {
		return new DataResponse($this->documentData->read($caseId, $recordId, $force === '1'));
	}

	#[NoAdminRequired]
	public function documentReadStatus(int $caseId, int $recordId): DataResponse {
		return new DataResponse($this->documentData->read($caseId, $recordId));
	}

	#[NoAdminRequired]
	public function applyDocumentData(int $caseId, int $recordId, string $values = '{}', string $expectedUpdatedAt = ''): DataResponse {
		$decoded = json_decode($values, true, 512, JSON_THROW_ON_ERROR);
		$result = $this->documentData->apply($caseId, $recordId, is_array($decoded) ? $decoded : [], $expectedUpdatedAt);
		$this->process->reconcileQuietly($caseId);
		return new DataResponse($result);
	}
}
