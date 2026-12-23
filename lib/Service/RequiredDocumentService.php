<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\IUserSession;

/**
 * 0.92.23: Erforderliche Unterlagen je Familienstand.
 *
 * - Liste: Customizing → Erforderliche Unterlagen (App-Einstellung, ohne Eintrag die mitgelieferte Liste aus
 *   RequiredDocumentRules::DEFAULT_CATALOG). Pflege nur durch die Bestatter-Administration.
 * - Stand je Fall: masterData.required_documents[KEY] (status, answer, note, requestedFrom, date, changedBy) und das
 *   Kennzeichen „Unterlagen vollständig“ (documents_complete, documents_complete_note/_by/_at). Gespeichert wird über
 *   CaseService::updateMasterData (Konfliktschutz, Protokoll im Fall-Verlauf).
 * - Eingegangene Dokumente mit passender Dokumentart zählen automatisch als „in der Fallakte“.
 */
class RequiredDocumentService {
	public const CONFIG_KEY = 'required_documents_catalog';

	/** @var array{items:list<array>,custom:bool}|null */
	private ?array $catalogCache = null;

	public function __construct(
		private IConfig $config,
		private IDBConnection $db,
		private IUserSession $userSession,
		private CaseService $cases,
		private DocumentKindService $documentKinds,
		private TeamService $team,
		private AuditService $audit,
	) {
	}

	/** @return list<array> */
	public function catalogItems(): array {
		if ($this->catalogCache !== null) {
			return $this->catalogCache['items'];
		}
		$stored = json_decode($this->config->getAppValue(Application::APP_ID, self::CONFIG_KEY, ''), true);
		$items = RequiredDocumentRules::DEFAULT_CATALOG;
		$custom = false;
		if (is_array($stored) && is_array($stored['items'] ?? null)) {
			try {
				$items = RequiredDocumentRules::normalizeCatalog($stored['items']);
				$custom = true;
			} catch (\Throwable) {
				$items = RequiredDocumentRules::DEFAULT_CATALOG;
			}
		}
		$this->catalogCache = ['items' => RequiredDocumentRules::normalizeCatalog($items), 'custom' => $custom];
		return $this->catalogCache['items'];
	}

	/** Liste für Customizing und Oberfläche. */
	public function catalog(): array {
		$items = $this->catalogItems();
		return [
			'items' => $items,
			'custom' => (bool)($this->catalogCache['custom'] ?? false),
			'civilStatuses' => RequiredDocumentRules::CIVIL_STATUSES,
			'requirements' => RequiredDocumentRules::REQUIREMENTS,
			'conditions' => RequiredDocumentRules::CONDITIONS,
			'purposes' => RequiredDocumentRules::PURPOSES,
			'statuses' => RequiredDocumentRules::STATUSES,
			'fieldLabels' => RequiredDocumentRules::FIELD_LABELS,
			'canEdit' => $this->team->isBestatterAdmin(),
		];
	}

	public function saveCatalog(array $items): array {
		$this->team->requireBestatterAdmin();
		$before = $this->catalogItems();
		$normalized = RequiredDocumentRules::normalizeCatalog($items);
		if ($normalized === []) {
			throw new \InvalidArgumentException('Die Liste der erforderlichen Unterlagen darf nicht leer sein; einzelne Unterlagen lassen sich deaktivieren.');
		}
		$this->config->setAppValue(Application::APP_ID, self::CONFIG_KEY, json_encode(['version' => 1, 'items' => $normalized], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		$this->catalogCache = null;
		$this->audit->logSystem('REQUIRED_DOCUMENTS', 'UPDATED', ['before' => count($before), 'after' => count($normalized)]);
		return $this->catalog();
	}

	public function resetCatalog(): array {
		$this->team->requireBestatterAdmin();
		$this->config->deleteAppValue(Application::APP_ID, self::CONFIG_KEY);
		$this->catalogCache = null;
		$this->audit->logSystem('REQUIRED_DOCUMENTS', 'RESET', ['items' => count(RequiredDocumentRules::DEFAULT_CATALOG)]);
		return $this->catalog();
	}

	/** Auswertung für einen Fall; Aufträge ohne Sterbefall und Vorsorgen: applicable = false. */
	public function evaluateCase(array $case): array {
		if ((string)($case['caseKind'] ?? CaseKinds::DEATH) !== CaseKinds::DEATH) {
			return ['applicable' => false, 'items' => [], 'total' => 0, 'done' => 0, 'openRequired' => 0, 'openOptional' => 0, 'openNames' => [], 'openRequiredNames' => [], 'complete' => false, 'ready' => true, 'missingFields' => []];
		}
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		return ['applicable' => true] + RequiredDocumentRules::evaluate($master, $this->receivedKinds((int)$case['id']), $this->catalogItems(), $this->kindNames());
	}

	public function evaluate(int $caseId): array {
		return $this->evaluateCase($this->cases->getCase($caseId));
	}

	/** Stand einer Unterlage im Fall ändern. */
	public function updateItem(int $caseId, string $key, array $input, string $expectedUpdatedAt = ''): array {
		$key = strtoupper(trim($key));
		$item = null;
		foreach ($this->catalogItems() as $candidate) {
			if ($candidate['key'] === $key) {
				$item = $candidate;
			}
		}
		if ($item === null) {
			throw new \InvalidArgumentException('Diese Unterlage steht nicht in der Liste der erforderlichen Unterlagen.');
		}
		$case = $this->cases->getCase($caseId);
		$this->assertDeathCase($case);
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		$stored = is_array($master['required_documents'] ?? null) ? $master['required_documents'] : [];
		$entry = is_array($stored[$key] ?? null) ? $stored[$key] : [];
		$status = strtoupper(trim((string)($input['status'] ?? ($entry['status'] ?? 'OFFEN'))));
		if (!isset(RequiredDocumentRules::STATUSES[$status])) {
			throw new \InvalidArgumentException('Unbekannter Stand der Unterlage.');
		}
		$answer = strtoupper(trim((string)($input['answer'] ?? ($entry['answer'] ?? ''))));
		if (!in_array($answer, ['', 'JA', 'NEIN'], true)) {
			throw new \InvalidArgumentException('Bitte ja, nein oder „noch unklar“ angeben.');
		}
		$note = trim((string)($input['note'] ?? ($entry['note'] ?? '')));
		if (mb_strlen($note) > 500) {
			throw new \InvalidArgumentException('Die Notiz zur Unterlage darf höchstens 500 Zeichen lang sein.');
		}
		if ($status === 'ENTFAELLT' && mb_strlen($note) < 3) {
			if ($item['waiver'] === '') {
				throw new \InvalidArgumentException('Bitte kurz begründen, warum „' . $item['name'] . '“ entfällt.');
			}
			$note = $item['waiver'];
		}
		if ($status === 'NICHT_VORHANDEN') {
			$answer = 'NEIN';
		} elseif ($answer === 'NEIN' && $status === 'OFFEN') {
			$status = 'NICHT_VORHANDEN';
		}
		$requestedFrom = trim((string)($input['requestedFrom'] ?? ($entry['requestedFrom'] ?? '')));
		$next = array_filter([
			'status' => $status, 'answer' => $answer, 'note' => $note,
			'requestedFrom' => $status === 'ANGEFORDERT' ? mb_substr($requestedFrom, 0, 200) : '',
			'date' => (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Berlin')))->format('Y-m-d'),
			'changedBy' => $this->displayName(),
		], static fn (string $value): bool => $value !== '');
		if ($status === 'OFFEN' && $answer === '' && $note === '') {
			unset($stored[$key]);
		} else {
			$stored[$key] = $next;
		}
		$master['required_documents'] = $stored;
		$updated = $this->cases->updateMasterData($caseId, $master, $expectedUpdatedAt !== '' ? $expectedUpdatedAt : null);
		return ['case' => $updated, 'requiredDocuments' => $this->evaluateCase($updated)];
	}

	/** Kennzeichen „Unterlagen vollständig“ setzen oder zurücknehmen; bei offenen Pflichtunterlagen nur mit Begründung. */
	public function setComplete(int $caseId, bool $complete, string $note = '', string $expectedUpdatedAt = ''): array {
		$case = $this->cases->getCase($caseId);
		$this->assertDeathCase($case);
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		$note = trim($note);
		if (mb_strlen($note) > 500) {
			throw new \InvalidArgumentException('Die Begründung darf höchstens 500 Zeichen lang sein.');
		}
		if ($complete) {
			$evaluation = $this->evaluateCase($case);
			if ($evaluation['openRequired'] > 0 && mb_strlen($note) < 5) {
				throw new \InvalidArgumentException('Es fehlen noch Pflichtunterlagen (' . implode(', ', $evaluation['openRequiredNames']) . '). Bitte begründen, warum die Unterlagen trotzdem vollständig sind.');
			}
			$master['documents_complete'] = '1';
			$master['documents_complete_note'] = $note;
			$master['documents_complete_by'] = $this->displayName();
			$master['documents_complete_at'] = (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Berlin')))->format('Y-m-d H:i');
		} else {
			foreach (['documents_complete', 'documents_complete_note', 'documents_complete_by', 'documents_complete_at'] as $field) {
				unset($master[$field]);
			}
		}
		$updated = $this->cases->updateMasterData($caseId, $master, $expectedUpdatedAt !== '' ? $expectedUpdatedAt : null);
		return ['case' => $updated, 'requiredDocuments' => $this->evaluateCase($updated)];
	}

	/** Text für den Platzhalter {{case.documents_missing_list}} bzw. {{case.documents_required_list}}. */
	public function placeholderTexts(array $case): array {
		$evaluation = $this->evaluateCase($case);
		if (!($evaluation['applicable'] ?? false)) {
			return ['documents_missing_list' => '', 'documents_required_list' => ''];
		}
		return [
			'documents_missing_list' => RequiredDocumentRules::missingListText($evaluation),
			'documents_required_list' => RequiredDocumentRules::missingListText($evaluation, true),
		];
	}

	/** @return array<string,string> Dokumentart => frühestes Eingangsdatum (Y-m-d, Europe/Berlin) */
	public function receivedKinds(int $caseId): array {
		$query = $this->db->getQueryBuilder();
		$rows = $query->select('payload', 'created_at')->from('bestatter_records')
			->where($query->expr()->eq('case_id', $query->createNamedParameter($caseId)))
			->andWhere($query->expr()->eq('record_type', $query->createNamedParameter('document')))
			->executeQuery()->fetchAllAssociative();
		$zone = new \DateTimeZone('Europe/Berlin');
		$result = [];
		foreach ($rows as $row) {
			$payload = json_decode((string)$row['payload'], true) ?: [];
			$kind = strtoupper((string)($payload['documentKind'] ?? ''));
			if ($kind === '') {
				continue;
			}
			try {
				$date = (new \DateTimeImmutable((string)$row['created_at'], new \DateTimeZone('UTC')))->setTimezone($zone)->format('Y-m-d');
			} catch (\Throwable) {
				$date = substr((string)$row['created_at'], 0, 10);
			}
			if (!isset($result[$kind]) || $date < $result[$kind]) {
				$result[$kind] = $date;
			}
		}
		return $result;
	}

	/** @return array<string,string> */
	private function kindNames(): array {
		$names = [];
		try {
			foreach ($this->documentKinds->definitions() as $kind) {
				$names[(string)$kind['key']] = (string)$kind['name'];
			}
		} catch (\Throwable) {
		}
		return $names;
	}

	private function assertDeathCase(array $case): void {
		if ((string)($case['caseKind'] ?? CaseKinds::DEATH) !== CaseKinds::DEATH) {
			throw new \InvalidArgumentException('Erforderliche Unterlagen gibt es nur bei Sterbefällen.');
		}
	}

	private function displayName(): string {
		$user = $this->userSession->getUser();
		return $user === null ? '' : ($user->getDisplayName() ?: $user->getUID());
	}
}
