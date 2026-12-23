<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\IUserSession;
use OCP\TaskProcessing\IManager;
use OCP\TaskProcessing\Task;
use Psr\Log\LoggerInterface;

/**
 * 0.92.23: Angaben aus hochgeladenen Unterlagen lesen und mit den Stammdaten abgleichen.
 *
 * Text in dieser Reihenfolge: Paperless (Dokument aus dem Belegeingang), Textebene der PDF, sonst Nextcloud-
 * Texterkennung (TaskProcessing, nur wenn unter Administration → Assistenz freigegeben; läuft im Hintergrund).
 * Gespeichert werden nur die Vorschläge am Dokumenteintrag (data.extraction), nicht der Text. Übernommen wird nur,
 * was die Person auswählt – über CaseService::updateMasterData (Konfliktschutz, Fall-Verlauf).
 */
class DocumentDataService {
	private const OCR_PREFIX = 'docread:';
	/** Felder, die das Übernehmen ändern darf (Schutz gegen beliebige Stammdaten). */
	private const WRITABLE_FIELDS = [
		'last_name', 'first_name', 'additional_first_names', 'birth_name', 'date_of_birth', 'birth_place', 'nationality',
		'identity_document_type', 'identity_document_number', 'identity_document_issue_date', 'identity_document_issuer',
		'last_residence', 'last_residence_postal_code', 'last_residence_city',
		'birth_register_number', 'birth_register_year', 'birth_registry_office',
		'marriage_date', 'marriage_place', 'partnership_date',
		'spouse_first_name', 'spouse_last_name', 'spouse_date_of_birth', 'spouse_birth_place', 'spouse_date_of_death', 'spouse_death_place',
		'divorce_date', 'health_insurance', 'health_insurance_number', 'social_security_number',
	];

	public function __construct(
		private CaseService $cases,
		private RecordService $records,
		private CaseFileService $caseFiles,
		private IManager $tasks,
		private IUserSession $userSession,
		private LoggerInterface $logger,
		private ?PaperlessService $paperless = null,
	) {
	}

	/** Kann zu diesem Dokument gelesen werden? (Dokumentart mit Ausleseregeln) */
	public static function readable(array $record): bool {
		return ($record['type'] ?? '') === 'document' && DocumentDataExtractor::supports((string)($record['data']['documentKind'] ?? ''));
	}

	/**
	 * Lesen starten bzw. Stand abfragen. $force liest erneut (z. B. nach neuem Scan).
	 * Antwort: status READY | RUNNING | UNAVAILABLE | NO_TEXT | FAILED, suggestions (mit Abgleich), message.
	 */
	public function read(int $caseId, int $recordId, bool $force = false): array {
		[$case, $record] = $this->load($caseId, $recordId);
		$extraction = is_array($record['data']['extraction'] ?? null) ? $record['data']['extraction'] : [];
		$status = (string)($extraction['status'] ?? '');
		if ($status === 'RUNNING' && !$force) {
			$extraction = $this->pollOcr($case, $record, $extraction);
		} elseif ($status === '' || $force) {
			$extraction = $this->start($case, $record);
		}
		return $this->view($case, $record, $extraction);
	}

	/** Ausgewählte Werte übernehmen. @param array<string,string> $values Feld => Wert */
	public function apply(int $caseId, int $recordId, array $values, string $expectedUpdatedAt = ''): array {
		[$case, $record] = $this->load($caseId, $recordId);
		$extraction = is_array($record['data']['extraction'] ?? null) ? $record['data']['extraction'] : [];
		$allowed = [];
		foreach ((array)($extraction['suggestions'] ?? []) as $suggestion) {
			$allowed[(string)$suggestion['field']] = true;
		}
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		$applied = [];
		foreach ($values as $field => $value) {
			$field = (string)$field;
			if (!isset($allowed[$field]) || !in_array($field, self::WRITABLE_FIELDS, true)) {
				throw new \InvalidArgumentException('Das Feld „' . (DocumentDataExtractor::FIELD_LABELS[$field] ?? $field) . '“ kann aus diesem Dokument nicht übernommen werden.');
			}
			$value = trim((string)$value);
			if ($value === '' || mb_strlen($value) > 200) {
				continue;
			}
			if (DocumentDataExtractor::isDateField($field)) {
				$date = DocumentDataExtractor::parseDate($value);
				if ($date === null) {
					throw new \InvalidArgumentException('„' . (DocumentDataExtractor::FIELD_LABELS[$field] ?? $field) . '“: bitte ein Datum wie 12.08.1964 angeben.');
				}
				$value = $date;
			}
			$master[$field] = $value;
			$applied[] = $field;
		}
		if ($applied === []) {
			throw new \InvalidArgumentException('Bitte mindestens eine Angabe zum Übernehmen auswählen.');
		}
		$updated = $this->cases->updateMasterData($caseId, $master, $expectedUpdatedAt !== '' ? $expectedUpdatedAt : null);
		$extraction['appliedAt'] = date('c');
		$extraction['appliedFields'] = array_values(array_unique(array_merge((array)($extraction['appliedFields'] ?? []), $applied)));
		$record = $this->saveExtraction($record, $extraction);
		return ['case' => $updated, 'applied' => $applied] + $this->view($updated, $record, $extraction);
	}

	private function start(array $case, array $record): array {
		$kind = (string)$record['data']['documentKind'];
		$base = ['kind' => $kind, 'readAt' => date('c')];
		// 1. Paperless liefert den erkannten Text mit
		$paperlessId = (string)($record['data']['paperlessDocumentId'] ?? '');
		if ($paperlessId !== '' && $this->paperless !== null) {
			try {
				$text = (string)($this->paperless->documentDetails($paperlessId)['content'] ?? '');
				if (preg_match_all('/\p{L}/u', $text) >= 20) {
					return $this->saveExtraction($record, $this->result($case, $kind, $text, 'Paperless-ngx') + $base)['data']['extraction'];
				}
			} catch (\Throwable $error) {
				$this->logger->info('Paperless-Text für das Dokument nicht verfügbar.', ['recordId' => (int)$record['id'], 'reason' => $error->getMessage()]);
			}
		}
		$fileId = (int)($record['data']['fileId'] ?? 0);
		try {
			$file = $this->caseFiles->file($case, $fileId);
		} catch (\Throwable $error) {
			return $this->saveExtraction($record, $base + ['status' => 'FAILED', 'message' => $error->getMessage(), 'suggestions' => []])['data']['extraction'];
		}
		// 2. Textebene der PDF
		$isPdf = strtolower((string)$file->getMimeType()) === 'application/pdf' || strtolower(pathinfo($file->getName(), PATHINFO_EXTENSION)) === 'pdf';
		if ($isPdf) {
			try {
				$text = Pdf\PdfTextExtractor::extract((string)$file->getContent());
				if (preg_match_all('/\p{L}/u', $text) >= 20) {
					return $this->saveExtraction($record, $this->result($case, $kind, $text, 'Textebene der PDF') + $base)['data']['extraction'];
				}
			} catch (\Throwable) {
			}
		}
		// 3. Nextcloud-Texterkennung im Hintergrund
		$availability = $this->ocrAvailability();
		if (!$availability['available']) {
			return $this->saveExtraction($record, $base + ['status' => 'UNAVAILABLE', 'message' => 'Das Dokument enthält keinen lesbaren Text. ' . $availability['reason'], 'suggestions' => []])['data']['extraction'];
		}
		try {
			$task = new Task(AssistantService::OCR_TASK_TYPE, ['input' => [$fileId]], Application::APP_ID, $this->userSession->getUser()?->getUID(), self::OCR_PREFIX . (int)$record['id']);
			$this->tasks->scheduleTask($task);
			return $this->saveExtraction($record, $base + ['status' => 'RUNNING', 'source' => 'Nextcloud-Texterkennung', 'taskId' => (int)$task->getId(), 'message' => 'Die Texterkennung läuft im Hintergrund.', 'suggestions' => []])['data']['extraction'];
		} catch (\Throwable $error) {
			$this->logger->warning('Texterkennung für ein Dokument konnte nicht gestartet werden.', ['recordId' => (int)$record['id'], 'reason' => $error->getMessage()]);
			return $this->saveExtraction($record, $base + ['status' => 'FAILED', 'message' => 'Die Nextcloud-Texterkennung konnte nicht gestartet werden.', 'suggestions' => []])['data']['extraction'];
		}
	}

	private function pollOcr(array $case, array $record, array $extraction): array {
		$taskId = (int)($extraction['taskId'] ?? 0);
		try {
			$task = $this->tasks->getTask($taskId);
		} catch (\Throwable) {
			return $this->saveExtraction($record, ['status' => 'FAILED', 'message' => 'Der Texterkennungsauftrag wurde nicht gefunden.', 'suggestions' => []] + $extraction)['data']['extraction'];
		}
		if ($task->getCustomId() !== self::OCR_PREFIX . (int)$record['id'] || $task->getAppId() !== Application::APP_ID) {
			return ['status' => 'FAILED', 'message' => 'Der Texterkennungsauftrag gehört nicht zu diesem Dokument.', 'suggestions' => []] + $extraction;
		}
		$status = $task->getStatus();
		if ($status === Task::STATUS_FAILED || $status === Task::STATUS_CANCELLED) {
			return $this->saveExtraction($record, ['status' => 'FAILED', 'message' => $task->getUserFacingErrorMessage() ?: 'Die Texterkennung ist fehlgeschlagen.', 'suggestions' => []] + $extraction)['data']['extraction'];
		}
		if ($status !== Task::STATUS_SUCCESSFUL) {
			return $extraction;
		}
		$output = ($task->getOutput() ?? [])['output'] ?? [];
		$text = trim(implode("\n\n", array_map('strval', is_array($output) ? $output : [$output])));
		try {
			$this->tasks->deleteTask($task); // Aufträge nicht sechs Monate liegen lassen
		} catch (\Throwable) {
		}
		return $this->saveExtraction($record, $this->result($case, (string)$extraction['kind'], $text, 'Nextcloud-Texterkennung') + ['kind' => $extraction['kind'], 'readAt' => date('c')])['data']['extraction'];
	}

	/** Vorschläge aus dem Text (ohne den Text selbst zu speichern). */
	private function result(array $case, string $kind, string $text, string $source): array {
		if (preg_match_all('/\p{L}/u', $text) < 10) {
			return ['status' => 'NO_TEXT', 'source' => $source, 'message' => 'Im Dokument wurde kein verwertbarer Text erkannt (z. B. Handschrift oder schlechter Scan).', 'suggestions' => []];
		}
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		$suggestions = DocumentDataExtractor::extract($kind, $text, $master);
		return [
			'status' => 'READY', 'source' => $source, 'suggestions' => $suggestions,
			'message' => $suggestions === [] ? 'Text erkannt, aber keine Angaben mit eindeutiger Bezeichnung gefunden.' : '',
		];
	}

	/** Antwort mit frischem Abgleich gegen die aktuellen Stammdaten. */
	private function view(array $case, array $record, array $extraction): array {
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		return [
			'recordId' => (int)$record['id'], 'title' => (string)$record['title'],
			'kind' => (string)($record['data']['documentKind'] ?? ''), 'kindLabel' => DocumentDataExtractor::SUPPORTED_KINDS[(string)($record['data']['documentKind'] ?? '')] ?? '',
			'status' => (string)($extraction['status'] ?? ''), 'source' => (string)($extraction['source'] ?? ''), 'message' => (string)($extraction['message'] ?? ''),
			'readAt' => (string)($extraction['readAt'] ?? ''), 'appliedAt' => (string)($extraction['appliedAt'] ?? ''), 'appliedFields' => array_values((array)($extraction['appliedFields'] ?? [])),
			'suggestions' => DocumentDataExtractor::compare((array)($extraction['suggestions'] ?? []), $master),
			'caseUpdatedAt' => (string)($case['updatedAt'] ?? ''),
		];
	}

	/** @return array{0:array,1:array} */
	private function load(int $caseId, int $recordId): array {
		$case = $this->cases->getCase($caseId);
		$record = $this->records->get($recordId);
		if ((int)($record['caseId'] ?? 0) !== $caseId || ($record['type'] ?? '') !== 'document') {
			throw new \InvalidArgumentException('Das Dokument gehört nicht zu diesem Fall.');
		}
		if (!self::readable($record)) {
			throw new \InvalidArgumentException('Für diese Dokumentart gibt es keine Ausleseregeln. Lesbar sind: ' . implode(', ', DocumentDataExtractor::SUPPORTED_KINDS) . '.');
		}
		return [$case, $record];
	}

	private function saveExtraction(array $record, array $extraction): array {
		$data = is_array($record['data'] ?? null) ? $record['data'] : [];
		$data['extraction'] = $extraction;
		try {
			return $this->records->update((int)$record['id'], (string)$record['title'], (string)($record['date'] ?? ''), (string)$record['status'], json_encode($data, JSON_THROW_ON_ERROR), (int)$record['caseId'], (string)($record['ownerUid'] ?? '') ?: null);
		} catch (\Throwable $error) {
			// Ergebnis trotzdem anzeigen (z. B. finales Dokument); nur nicht zwischengespeichert
			$this->logger->info('Ausleseergebnis nicht am Dokument gespeichert.', ['recordId' => (int)$record['id'], 'reason' => $error->getMessage()]);
			$record['data'] = $data;
			return $record;
		}
	}

	/** @return array{available:bool,reason:string} */
	private function ocrAvailability(): array {
		try {
			return \OCP\Server::get(AssistantService::class)->nextcloudOcrAvailability();
		} catch (\Throwable) {
			return ['available' => false, 'reason' => 'Die Nextcloud-Texterkennung ist nicht verfügbar.'];
		}
	}
}
