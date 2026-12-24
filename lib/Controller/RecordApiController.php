<?php

declare(strict_types=1);

namespace OCA\Bestatter\Controller;

use OCA\Bestatter\Service\AuditService;
use OCA\Bestatter\Service\CaseAssignmentRepairService;
use OCA\Bestatter\Service\ContactService;
use OCA\Bestatter\Service\GroupwareService;
use OCA\Bestatter\Service\ProcessActionService;
use OCA\Bestatter\Service\ProcessService;
use OCA\Bestatter\Service\RecordService;
use OCA\Bestatter\Service\SchedulingService;
use OCA\Bestatter\Service\TeamService;
use OCA\Bestatter\Service\TransportOrderService;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;

class RecordApiController extends ApiController {
	public function __construct(
		string $appName,
		IRequest $request,
		private RecordService $recordService,
		private AuditService $audit,
		private ContactService $contacts,
		private GroupwareService $groupware,
		private ProcessActionService $actions,
		private TeamService $teamService,
		private SchedulingService $scheduling,
		private ProcessService $process,
		private ?TransportOrderService $transport = null,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function records(string $type, int $caseId = 0, string $since = ''): DataResponse {
		if ($type === 'activity' && $caseId > 0) {
			return new DataResponse($this->audit->caseHistory($caseId));
		}
		return new DataResponse($type === 'contact' ? $this->contacts->list() : $this->recordService->list($type, $caseId, null, $since));
	}

	#[NoAdminRequired]
	public function createRecord(string $type, string $title = '', string $date = '', string $status = 'OFFEN', string $data = '{}', int $caseId = 0): DataResponse {
		if ($type === 'activity') {
			throw new \InvalidArgumentException('Der Fall-Verlauf wird automatisch als unveränderbares Protokoll geführt.');
		}
		if ($type === 'document') {
			throw new \InvalidArgumentException('Dokumente werden ausschließlich über die geprüften Fall- und Dokumentprozesse angelegt.');
		}
		if ($type === 'note') {
			throw new \InvalidArgumentException('Notizen werden im Fall unter „Notizen“ angelegt.');
		}
		if ($type === 'schedule') {
			$data = json_encode($this->scheduling->prepare($data, $date, 0, $caseId), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
		}
		$item = match ($type) {
			'task' => $this->groupware->createTask($title, $date, $status, $data, $caseId),
			'schedule' => $this->groupware->createEvent($title, $date, $status, $data, $caseId),
			'contact' => $this->contacts->create($title, $data),
			default => $this->recordService->create($type, $title, $date, $status, $data, $caseId),
		};
		if ($type === 'schedule') {
			$this->scheduling->log($item, 'CREATED', (string)($item['data']['changeReason'] ?? ''));
			$item['history'] = $this->scheduling->history((int)$item['id']);
			$item['transferChanges'] = $this->transport?->afterScheduleSaved($item) ?? []; // 0.92.24
		}
		if (in_array($type, ['task', 'schedule'], true) && (int)($item['caseId'] ?? 0) > 0) {
			$item['process'] = $this->process->reconcileQuietly((int)$item['caseId']);
		}
		return new DataResponse($item, 201);
	}

	#[NoAdminRequired]
	public function updateRecord(int $id, string $title = '', string $date = '', string $status = 'OFFEN', string $data = '{}', int $caseId = 0, bool $detachCase = false): DataResponse {
		$previous = $this->recordService->get($id);
		if (($previous['type'] ?? '') === 'document') {
			throw new \InvalidArgumentException('Dokumente werden ausschließlich über die geprüften Fall- und Dokumentprozesse bearbeitet.');
		}
		if (($previous['type'] ?? '') === 'note') {
			throw new \InvalidArgumentException('Notizen werden im Fall unter „Notizen“ bearbeitet.');
		}
		// 0.93.5: Ein fehlender Fall in der Anfrage löst den Eintrag nicht mehr vom Fall; das geht nur ausdrücklich.
		if ($caseId <= 0 && (int)($previous['caseId'] ?? 0) > 0) {
			if ($detachCase) {
				$payload = json_decode($data, true);
				if (is_array($payload)) {
					$data = json_encode(CaseAssignmentRepairService::withoutCase($payload), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
				}
			} else {
				$caseId = (int)$previous['caseId'];
			}
		}
		if (($previous['type'] ?? '') === 'schedule') {
			$prepared = $this->scheduling->prepare($data, $date, $id, $caseId);
			$this->scheduling->requireChangeReason($previous, $title, $date, $status, $prepared);
			$data = json_encode($prepared, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
		}
		$updated = $this->recordService->update($id, $title, $date, $status, $data, $caseId);
		if (in_array($updated['type'], ['task', 'schedule'], true)) {
			$updated = $this->groupware->update($updated);
		}
		if ($updated['type'] === 'schedule') {
			$this->scheduling->log($updated, $status === 'ABGESAGT' ? 'CANCELLED' : ($status === 'ERLEDIGT' ? 'COMPLETED' : 'UPDATED'), (string)($updated['data']['changeReason'] ?? ''), $previous);
			$updated['history'] = $this->scheduling->history($id);
			$updated['reactivatedActions'] = $this->actions->invalidateScheduleDependents($previous, $updated);
			$updated['transferChanges'] = $this->transport?->afterScheduleSaved($updated) ?? []; // 0.92.24
		}
		if (in_array($updated['type'], ['task', 'schedule'], true) && (int)($updated['caseId'] ?? 0) > 0) {
			$updated['process'] = $this->process->reconcileQuietly((int)$updated['caseId']);
		}
		return new DataResponse($updated);
	}

	/** 0.92.24: Transportauftrag (PDF) zum Termin erzeugen und in der Fallakte ablegen. */
	#[NoAdminRequired]
	public function generateTransportOrder(int $id): DataResponse {
		if ($this->transport === null) {
			throw new \RuntimeException('Der Transportauftrag ist in dieser Installation nicht verfügbar.');
		}
		return new DataResponse($this->transport->generate($id), 201);
	}

	#[NoAdminRequired]
	public function deleteRecord(int $id): DataResponse {
		if (($this->recordService->get($id)['type'] ?? '') === 'note') {
			throw new \InvalidArgumentException('Notizen werden im Fall unter „Notizen“ gelöscht.');
		}
		$this->recordService->delete($id);
		return new DataResponse([], 204);
	}

	#[NoAdminRequired]
	public function syncGroupware(string $type = 'task'): DataResponse {
		return new DataResponse($this->groupware->synchronize($type));
	}

	#[NoAdminRequired]
	public function schedulePresets(): DataResponse {
		return new DataResponse($this->actions->schedulePresets());
	}

	/** 0.90.3: all=1 liefert Bestatter-Administratoren (Customizing) auch deaktivierte Terminarten und Ressourcen. */
	#[NoAdminRequired]
	public function schedulingCatalog(string $all = ''): DataResponse {
		$includeInactive = in_array($all, ['1', 'true'], true) && $this->teamService->isBestatterAdmin();
		return new DataResponse($this->scheduling->catalog(!$includeInactive));
	}

	/** 0.90.3: Matrix „Ressourcen je Terminart“ (zulässig/vorbelegt) speichern. */
	#[NoAdminRequired]
	public function saveScheduleAssignments(string $data = '{}'): DataResponse {
		$this->teamService->requireBestatterAdmin();
		$input = json_decode($data, true, 512, JSON_THROW_ON_ERROR);
		return new DataResponse($this->scheduling->saveAssignments(is_array($input) ? (array)($input['assignments'] ?? []) : []));
	}

	#[NoAdminRequired]
	public function saveScheduleType(int $id = 0, string $data = '{}'): DataResponse {
		$this->teamService->requireBestatterAdmin();
		return new DataResponse($this->scheduling->saveType(json_decode($data, true, 512, JSON_THROW_ON_ERROR), $id));
	}

	#[NoAdminRequired]
	public function saveScheduleResource(int $id = 0, string $data = '{}'): DataResponse {
		$this->teamService->requireBestatterAdmin();
		return new DataResponse($this->scheduling->saveResource(json_decode($data, true, 512, JSON_THROW_ON_ERROR), $id));
	}

	/**
	 * 0.90.5: Verfügbarkeit der gewählten Personen und Ressourcen am Tag des Termins (Terminformular). $uids und $resources
	 * sind kommagetrennt; $exclude ist der gerade bearbeitete Termin.
	 */
	#[NoAdminRequired]
	public function scheduleAvailability(string $date = '', int $durationMinutes = 60, int $bufferBeforeMinutes = 0, int $bufferAfterMinutes = 0, string $uids = '', string $resources = '', int $exclude = 0): DataResponse {
		$split = static fn (string $value): array => array_values(array_filter(array_map('trim', explode(',', $value)), static fn (string $entry): bool => $entry !== ''));
		return new DataResponse($this->scheduling->availability($date, ['durationMinutes' => $durationMinutes, 'bufferBeforeMinutes' => $bufferBeforeMinutes, 'bufferAfterMinutes' => $bufferAfterMinutes], $split($uids), $split($resources), $exclude));
	}

	/** 0.90.5: Arbeitszeit für die Terminplanung speichern (Customizing → Terminplanung). */
	#[NoAdminRequired]
	public function saveSchedulingWorkingHours(string $data = '{}'): DataResponse {
		$this->teamService->requireBestatterAdmin();
		$input = json_decode($data, true, 512, JSON_THROW_ON_ERROR);
		return new DataResponse($this->scheduling->saveWorkingHours(is_array($input) ? $input : []));
	}

	#[NoAdminRequired]
	public function scheduleHistory(int $id): DataResponse {
		return new DataResponse($this->scheduling->history($id));
	}

	#[NoAdminRequired]
	public function availableActions(int $recordId): DataResponse {
		return new DataResponse($this->actions->available($recordId));
	}

	#[NoAdminRequired]
	public function executeAction(int $recordId, string $actionKey, string $input = '{}'): DataResponse {
		$result = $this->actions->execute($recordId, $actionKey, $input);
		// Die Aktion ist bereits ausgeführt: Ein Fehler beim Ablaufabgleich darf sie nicht als gescheitert melden.
		try {
			$caseId = (int)($result['case']['id'] ?? $result['result']['case']['id'] ?? 0) ?: (int)($this->recordService->get($recordId)['caseId'] ?? 0);
			if ($caseId > 0) {
				$result['process'] = $this->process->reconcileQuietly($caseId);
			}
		} catch (\Throwable) {
		}
		return new DataResponse($result, 201);
	}
}
