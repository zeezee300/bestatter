<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use DateTimeImmutable;
use OCP\IDBConnection;
use OCP\IUserSession;

/**
 * Read-only operational projections used by dashboard, phase gates and assistant.
 * Core workflows do not depend on AI and remain available when no provider exists.
 */
class OperationalService {
	private const PHASES = [
		'INTAKE' => [
			'label' => 'Aufnahme und Stammdaten',
			'navigation' => ['caseTab' => 'master', 'label' => 'Stammdaten ergänzen'],
			'fields' => ['first_name' => 'Vorname', 'last_name' => 'Nachname', 'date_of_death' => 'Sterbedatum', 'place_of_death' => 'Sterbeort', 'responsible_employee' => 'Zuständiger Mitarbeiter', 'branch' => 'Niederlassung'],
		],
		// 0.92.23: Unterlagen je Familienstand (Customizing → Erforderliche Unterlagen)
		'DOCUMENTS' => [
			'label' => 'Unterlagen',
			'navigation' => ['caseTab' => 'document', 'label' => 'Unterlagen ergänzen'],
			'fields' => [],
		],
		'ARRANGEMENT' => [
			'label' => 'Auftrag und Organisation',
			'navigation' => ['caseTab' => 'order', 'label' => 'Auftrag und Leistungen prüfen'],
			'fields' => ['funeral_type' => 'Bestattungsart', 'order_client_name' => 'Auftraggeber', 'cemetery_contact' => 'Friedhof / Beisetzungsort'],
		],
		'CEREMONY' => [
			'label' => 'Trauerfeier und Durchführung',
			'navigation' => ['caseTab' => 'schedule', 'label' => 'Termine und Folgeaktionen prüfen'],
			'fields' => [],
		],
		'BILLING' => [
			'label' => 'Abrechnung',
			'navigation' => ['caseTab' => 'finances', 'label' => 'Abrechnung vorbereiten'],
			'fields' => ['invoice_name' => 'Rechnungsempfänger', 'invoice_street' => 'Rechnungsanschrift', 'invoice_postal_city' => 'PLZ / Ort des Rechnungsempfängers'],
		],
	];

	/**
	 * 0.89.7: Prüfpunkte für Aufträge ohne Sterbefall und Vorsorgen. Aufträge: Kunde, Leistungen, Auftrag und Abrechnung
	 * (keine Trauerfeier-Phase); Vorsorgen: Person mit Geburtsdatum, Wünsche und Vorsorgevertrag (keine Abrechnungsphase).
	 */
	private const KIND_PHASES = [
		CaseKinds::ORDER => [
			'INTAKE' => ['label' => 'Aufnahme', 'navigation' => ['caseTab' => 'master', 'label' => 'Stammdaten ergänzen'],
				'fields' => ['last_name' => 'Kunde bzw. Name', 'responsible_employee' => 'Zuständiger Mitarbeiter', 'branch' => 'Niederlassung']],
			'ARRANGEMENT' => ['label' => 'Auftrag', 'navigation' => ['caseTab' => 'order', 'label' => 'Auftrag und Leistungen prüfen'],
				'fields' => ['order_client_name' => 'Auftraggeber']],
			'BILLING' => self::PHASES['BILLING'],
		],
		CaseKinds::PRECARE => [
			'INTAKE' => ['label' => 'Erstgespräch', 'navigation' => ['caseTab' => 'master', 'label' => 'Stammdaten ergänzen'],
				'fields' => ['first_name' => 'Vorname', 'last_name' => 'Nachname', 'date_of_birth' => 'Geburtsdatum', 'responsible_employee' => 'Zuständiger Mitarbeiter', 'branch' => 'Niederlassung']],
			'ARRANGEMENT' => ['label' => 'Wünsche und Vertrag', 'navigation' => ['caseTab' => 'master', 'label' => 'Wünsche und Vorsorgevertrag prüfen'],
				'fields' => ['funeral_type' => 'Bestattungsart (Wunsch)', 'order_client_name' => 'Vertragspartner/in']],
		],
	];

	public function __construct(
		private IDBConnection $db,
		private IUserSession $userSession,
		private CaseService $cases,
		private ?RequiredDocumentService $requiredDocuments = null,
	) {
	}

	public function personalDay(string $date = ''): array {
		$day = $this->validDate($date);
		$uid = $this->userSession->getUser()?->getUID() ?? '';
		if ($uid === '') {
			throw new \RuntimeException('Kein Nextcloud-Benutzer angemeldet.');
		}
		$records = $this->recordsForUser($uid);
		$tasks = array_values(array_filter($records, static fn (array $row): bool => $row['type'] === 'task' && $row['status'] !== 'ERLEDIGT'));
		$schedules = array_values(array_filter($records, static fn (array $row): bool => $row['type'] === 'schedule' && $row['status'] !== 'ERLEDIGT'));
		$onDay = static fn (array $row): bool => substr((string)$row['date'], 0, 10) === $day;
		$overdue = static fn (array $row): bool => ($recordDay = substr((string)$row['date'], 0, 10)) !== '' && $recordDay < $day;
		$myCases = $this->cases->searchCases('', 'OPEN', 'ALL', $uid, 100, 0);

		return [
			'date' => $day,
			'userUid' => $uid,
			'openCases' => $myCases['items'],
			'tasksToday' => array_values(array_filter($tasks, $onDay)),
			'overdueTasks' => array_values(array_filter($tasks, $overdue)),
			'schedulesToday' => array_values(array_filter($schedules, $onDay)),
			'nextTasks' => array_slice($tasks, 0, 20),
			'counts' => [
				'openCases' => (int)$myCases['total'],
				'tasksToday' => count(array_filter($tasks, $onDay)),
				'overdueTasks' => count(array_filter($tasks, $overdue)),
				'schedulesToday' => count(array_filter($schedules, $onDay)),
			],
		];
	}

	public function completeness(int $caseId, string $phase = 'ALL'): array {
		$case = $this->cases->getCase($caseId);
		$data = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		$data += [
			'first_name' => $case['firstName'] ?? '', 'last_name' => $case['lastName'] ?? '',
			'date_of_death' => $case['dateOfDeath'] ?? '', 'funeral_type' => $case['funeralType'] ?? '',
			'branch' => $case['branch'] ?? '', 'responsible_employee' => $case['responsibleEmployee'] ?? '',
		];
		// 0.89.7: Firmenkunden – der Firmenname zählt als Auftraggeber bzw. Rechnungsempfänger.
		if (trim((string)($data['order_client_name'] ?? '')) === '' && trim((string)($data['order_client_company'] ?? '')) !== '') {
			$data['order_client_name'] = (string)$data['order_client_company'];
		}
		if (trim((string)($data['invoice_name'] ?? '')) === '' && trim((string)($data['invoice_company'] ?? $data['order_client_company'] ?? '')) !== '') {
			$data['invoice_name'] = (string)($data['invoice_company'] ?? $data['order_client_company']);
		}
		$definitions = self::KIND_PHASES[(string)($case['caseKind'] ?? CaseKinds::DEATH)] ?? self::PHASES;
		$phase = strtoupper(trim($phase));
		if ($phase !== 'ALL' && !isset($definitions[$phase])) {
			throw new \InvalidArgumentException('Die gewählte Prozessphase ist ungültig.');
		}
		if ($this->isCancelled($case, $data)) {
			// Ein stornierter Auftrag/Fall wird bewusst nicht gegen die vier Prozessphasen geprüft:
			// Keine Leistungen, keinen Termin oder kein festgeschriebenes Auftragsdokument zu haben
			// ist für einen stornierten Vorgang der Normalfall, kein offener Punkt. Ohne diesen
			// Ausstieg zeigte die Übersicht hier einen irreführend niedrigen Prozentsatz mit
			// "offenen" Punkten, die für einen stornierten Vorgang gar nicht mehr relevant sind.
			return [
				'caseId' => $caseId, 'caseNumber' => $case['caseNumber'], 'phase' => $phase,
				'cancelled' => true, 'closedWithoutInvoice' => false, 'complete' => 0, 'required' => 0, 'percentage' => null,
				'ready' => true, 'phases' => [], 'nextActions' => [],
			];
		}
		if ($this->isClosedWithoutInvoice($data)) {
			// Befund #14: Ein bereits beauftragter Hauptauftrag kann nicht storniert werden, aber
			// über CommercialService::closeOrderWithoutInvoice() manuell als "ohne weitere
			// Rechnungsstellung erledigt" markiert werden (order_closed_at), damit er nicht als
			// dauerhafter Geisterauftrag mit "offenen" Abrechnungspunkten hängen bleibt. Dieselbe
			// Begründung wie beim Storno oben gilt hier: fehlende BILLING-Prüfpunkte ohne Rechnung
			// sind für einen bewusst so abgeschlossenen Auftrag kein offener Punkt mehr.
			return [
				'caseId' => $caseId, 'caseNumber' => $case['caseNumber'], 'phase' => $phase,
				'cancelled' => false, 'closedWithoutInvoice' => true, 'complete' => 0, 'required' => 0, 'percentage' => null,
				'ready' => true, 'phases' => [], 'nextActions' => [],
			];
		}
		$documents = null;
		if ($this->requiredDocuments !== null && (string)($case['caseKind'] ?? CaseKinds::DEATH) === CaseKinds::DEATH) {
			try {
				$documents = $this->requiredDocuments->evaluateCase($case);
			} catch (\Throwable) {
				$documents = null;
			}
		}
		if ($documents === null) {
			unset($definitions['DOCUMENTS']);
			if ($phase === 'DOCUMENTS') {
				throw new \InvalidArgumentException('Die gewählte Prozessphase ist ungültig.');
			}
		}
		$phases = $phase === 'ALL' ? array_keys($definitions) : [$phase];
		$result = [];
		foreach ($phases as $key) {
			$result[$key] = $key === 'DOCUMENTS' && $documents !== null
				? $this->documentsPhase($documents, $definitions[$key])
				: $this->phaseResult($caseId, $key, $data, $definitions[$key], (string)($case['caseKind'] ?? CaseKinds::DEATH));
		}
		$required = array_sum(array_column($result, 'required'));
		$complete = array_sum(array_column($result, 'complete'));
		$nextActions = [];
		foreach ($result as $phaseResult) {
			if (!$phaseResult['ready']) {
				$nextActions[] = [
					'phase' => $phaseResult['key'], 'label' => $phaseResult['navigation']['label'],
					'caseTab' => $phaseResult['navigation']['caseTab'],
					'missing' => array_values(array_map(static fn (array $check): string => $check['label'], array_filter($phaseResult['checks'], static fn (array $check): bool => !$check['complete']))),
				];
			}
		}
		return [
			'caseId' => $caseId, 'caseNumber' => $case['caseNumber'], 'phase' => $phase,
			'cancelled' => false, 'closedWithoutInvoice' => false, 'complete' => $complete, 'required' => $required,
			'percentage' => $required > 0 ? (int)round(($complete / $required) * 100) : 100,
			'ready' => $complete === $required, 'phases' => array_values($result), 'nextActions' => $nextActions,
			'requiredDocuments' => $documents,
		];
	}

	/** 0.92.23: Phase „Unterlagen“ – je Unterlage ein Prüfpunkt; mit „Unterlagen vollständig“ ein erledigter Punkt. */
	private function documentsPhase(array $documents, array $definition): array {
		$checks = [];
		if ($documents['complete'] ?? false) {
			$checks[] = ['key' => 'documents_complete', 'label' => 'Unterlagen als vollständig gekennzeichnet', 'complete' => true, 'kind' => 'DOCUMENTS'];
		} else {
			$checks[] = ['key' => 'civil_status', 'label' => 'Familienstand angegeben', 'complete' => (bool)($documents['civilStatusKnown'] ?? false), 'kind' => 'FIELD'];
			foreach ($documents['items'] ?? [] as $item) {
				$checks[] = ['key' => 'document:' . $item['key'], 'label' => $item['name'] . ($item['requirement'] === 'OPTIONAL' ? ' (falls vorhanden – geklärt?)' : ''), 'complete' => (bool)$item['done'], 'kind' => 'DOCUMENT'];
			}
		}
		$complete = count(array_filter($checks, static fn (array $check): bool => $check['complete']));
		return [
			'key' => 'DOCUMENTS', 'label' => $definition['label'], 'complete' => $complete,
			'required' => count($checks), 'ready' => $complete === count($checks),
			'percentage' => (int)round(($complete / max(1, count($checks))) * 100),
			'checks' => $checks, 'navigation' => $definition['navigation'],
		];
	}

	/**
	 * Ein Auftrag/Fall gilt als storniert, wenn entweder der Fall selbst (bestatter_cases.status)
	 * auf STORNIERT steht, oder der Auftragsstatus in den Stammdaten (order_status) auf
	 * "storniert" gesetzt wurde. Beide Wege existieren unabhängig voneinander (der Fallstatus wird
	 * u.a. von der Workflow-Automatisierung gesetzt, order_status manuell im Auftragsformular),
	 * daher werden beide geprüft.
	 */
	private function isCancelled(array $case, array $data): bool {
		$orderStatus = mb_strtolower(trim((string)($data['order_status'] ?? '')));
		$caseStatus = strtoupper(trim((string)($case['status'] ?? '')));
		return $orderStatus === 'storniert' || $caseStatus === 'STORNIERT';
	}

	/**
	 * Ein Auftrag gilt als "ohne weitere Rechnungsstellung abgeschlossen", wenn er manuell über
	 * CommercialService::closeOrderWithoutInvoice() als erledigt markiert wurde (siehe
	 * masterData.order_closed_at, CommercialStateService::state()). Bewusst kein Stornierungs-
	 * Ersatz: Der Auftrag bleibt fachlich bestehen, es wird nur festgehalten, dass keine weitere
	 * Rechnungsstellung mehr folgt (Befund #14).
	 */
	private function isClosedWithoutInvoice(array $data): bool {
		return trim((string)($data['order_closed_at'] ?? '')) !== '';
	}

	private function phaseResult(int $caseId, string $phase, array $data, array $definition, string $kind = CaseKinds::DEATH): array {
		$checks = [];
		foreach ($definition['fields'] as $field => $label) {
			$value = trim((string)($data[$field] ?? ''));
			$checks[] = ['key' => $field, 'label' => $label, 'complete' => $value !== '', 'kind' => 'FIELD'];
		}
		if ($phase === 'ARRANGEMENT') {
			$checks[] = $this->countCheck($caseId, 'services', $kind === CaseKinds::PRECARE ? 'Mindestens eine vereinbarte Leistung' : 'Mindestens eine beauftragte Leistung', 'bestatter_case_services');
			if ($kind === CaseKinds::PRECARE) {
				$checks[] = $this->commercialCheck($caseId, 'ORDER', 'Vorsorgevertrag festgeschrieben');
			}
		}
		if ($phase === 'CEREMONY') {
			$checks[] = $this->recordCheck($caseId, 'schedule', 'Mindestens ein externer Termin');
		}
		if ($phase === 'BILLING') {
			$checks[] = $this->countCheck($caseId, 'services', 'Abrechenbare Leistungen vorhanden', 'bestatter_case_services');
			$checks[] = $this->commercialCheck($caseId, 'ORDER', 'Festgeschriebener Auftrag fehlt');
			$sideOrderCheck = $this->sideOrderCheck($caseId);
			if ($sideOrderCheck !== null) {
				$checks[] = $sideOrderCheck;
			}
		}
		$complete = count(array_filter($checks, static fn (array $check): bool => $check['complete']));
		return [
			'key' => $phase, 'label' => $definition['label'], 'complete' => $complete,
			'required' => count($checks), 'ready' => $complete === count($checks),
			'percentage' => $checks === [] ? 100 : (int)round(($complete / count($checks)) * 100),
			'checks' => $checks, 'navigation' => $definition['navigation'],
		];
	}

	/**
	 * Befund #11 (Review 0.65.1): Mehrfachzuweisungen im JSON-Payload wurden bisher über
	 * `LIKE '%"uid"%'` gefunden - fachlich richtig, aber nicht indexierbar (Vollscan über
	 * bestatter_records bei jedem Aufruf). Seit Migration Version4200 hält die indexierte
	 * Tabelle bestatter_record_assignees (von RecordService::create()/update() synchron
	 * gepflegt) dieselbe Information vor; der Join ersetzt die Textsuche.
	 */
	private function recordsForUser(string $uid): array {
		$query = $this->db->getQueryBuilder();
		$rows = $query->select('r.id', 'r.case_id', 'r.record_type', 'r.title', 'r.record_date', 'r.status', 'r.assignee_uid', 'r.payload')
			->selectAlias('c.case_number', 'case_number')->selectAlias('c.first_name', 'case_first_name')->selectAlias('c.last_name', 'case_last_name')
			->from('bestatter_records', 'r')->leftJoin('r', 'bestatter_cases', 'c', $query->expr()->eq('c.id', 'r.case_id'))
			->leftJoin('r', 'bestatter_record_assignees', 'ra', $query->expr()->andX(
				$query->expr()->eq('ra.record_id', 'r.id'),
				$query->expr()->eq('ra.uid', $query->createNamedParameter($uid)),
			))
			->where($query->expr()->orX(
				$query->expr()->eq('r.record_type', $query->createNamedParameter('task')),
				$query->expr()->eq('r.record_type', $query->createNamedParameter('schedule')),
			))
			->andWhere($query->expr()->orX(
				$query->expr()->eq('r.assignee_uid', $query->createNamedParameter($uid)),
				$query->expr()->eq('r.owner_uid', $query->createNamedParameter($uid)),
				$query->expr()->isNotNull('ra.record_id'),
			))->orderBy('r.record_date', 'ASC')->setMaxResults(250)->executeQuery()->fetchAllAssociative();
		return array_map(static function (array $row): array {
			return [
				'id' => (int)$row['id'], 'caseId' => (int)($row['case_id'] ?? 0), 'caseNumber' => (string)($row['case_number'] ?? ''),
				'caseName' => trim((string)($row['case_first_name'] ?? '') . ' ' . (string)($row['case_last_name'] ?? '')),
				'type' => (string)$row['record_type'], 'title' => (string)$row['title'], 'date' => (string)$row['record_date'],
				'status' => (string)$row['status'], 'assigneeUid' => (string)($row['assignee_uid'] ?? ''),
			];
		}, $rows);
	}

	private function countCheck(int $caseId, string $key, string $label, string $table): array {
		$query = $this->db->getQueryBuilder();
		$count = (int)$query->select($query->func()->count('*', 'count'))->from($table)
			->where($query->expr()->eq('case_id', $query->createNamedParameter($caseId)))->executeQuery()->fetchOne();
		return ['key' => $key, 'label' => $label, 'complete' => $count > 0, 'kind' => 'RECORD', 'count' => $count];
	}

	private function recordCheck(int $caseId, string $type, string $label): array {
		$query = $this->db->getQueryBuilder();
		$count = (int)$query->select($query->func()->count('*', 'count'))->from('bestatter_records')
			->where($query->expr()->eq('case_id', $query->createNamedParameter($caseId)))
			->andWhere($query->expr()->eq('record_type', $query->createNamedParameter($type)))
			->andWhere($query->expr()->like('payload', $query->createNamedParameter('%"scheduleKind":"EXTERNAL_APPOINTMENT"%')))
			->executeQuery()->fetchOne();
		return ['key' => $type, 'label' => $label, 'complete' => $count > 0, 'kind' => 'RECORD', 'count' => $count];
	}

	private function commercialCheck(int $caseId, string $type, string $label): array {
		$query = $this->db->getQueryBuilder();
		$count = (int)$query->select($query->func()->count('*', 'count'))->from('bestatter_commercial_docs')
			->where($query->expr()->eq('case_id', $query->createNamedParameter($caseId)))
			->andWhere($query->expr()->eq('document_type', $query->createNamedParameter($type)))->executeQuery()->fetchOne();
		return ['key' => strtolower($type), 'label' => $label, 'complete' => $count > 0, 'kind' => 'COMMERCIAL', 'count' => $count];
	}

	private function sideOrderCheck(int $caseId): ?array {
		$query = $this->db->getQueryBuilder();
		$rows = $query->select('side_order_number', 'status')->from('bestatter_side_orders')
			->where($query->expr()->eq('case_id', $query->createNamedParameter($caseId)))->executeQuery()->fetchAllAssociative();
		if ($rows === []) {
			return null;
		}
		$open = array_values(array_filter($rows, static fn (array $row): bool => in_array((string)$row['status'], ['ENTWURF', 'BEAUFTRAGT'], true)));
		return ['key' => 'side_orders', 'label' => $open === [] ? 'Alle Nebenaufträge erledigt' : count($open) . ' Nebenauftrag/Nebenaufträge noch offen', 'complete' => $open === [], 'kind' => 'SIDE_ORDER', 'count' => count($rows)];
	}

	private function validDate(string $date): string {
		$date = trim($date);
		if ($date === '') {
			return LocalTime::today();
		}
		$parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
		if ($parsed === false || $parsed->format('Y-m-d') !== $date) {
			throw new \InvalidArgumentException('Das Datum muss im Format JJJJ-MM-TT angegeben werden.');
		}
		return $date;
	}
}
