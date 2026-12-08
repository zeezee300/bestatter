<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;

/**
 * 0.92.14: Erledigte Termine und Aufgaben aufräumen.
 *
 * Stufe 1 – Kalender aufräumen (Hintergrundjob, Standard an): Termine und Aufgaben abgeschlossener oder stornierter
 * Fälle verlassen eine einstellbare Zeit nach dem Fallabschluss (Standard 6 Monate) die Nextcloud-Kalender und
 * Aufgabenlisten, einschließlich der Kopien bei weiteren Zuständigen. In der Fallakte bleiben sie unverändert; der
 * Eintrag trägt dann das Kennzeichen data.calendarArchive. Nur abgeschlossene Einträge (Aufgabe erledigt, Termin
 * bestätigt, abgesagt, erledigt oder dokumentiert), deren Datum nicht in der Zukunft liegt.
 *
 * Stufe 2 – Löschen (nur occ bestatter:retention mit Bestätigung, bei eingeschalteter Aufbewahrungsrichtlinie):
 * - Termine und Aufgaben abgeschlossener Fälle nach einer eigenen Frist (Standard 0 = aus, sie gehen mit dem Fall);
 *   ausgenommen Fälle mit Legal Hold und Vorsorgen;
 * - erledigte Einträge ohne Fallbezug nach einer Frist (Standard 1 Jahr nach Datum bzw. letzter Änderung).
 * Gelöscht wird in der App und in den Kalendern (ohne Kalender-Papierkorb); die Protokollinhalte der gelöschten
 * Einträge werden geleert, die Zeilen der Hash-Kette bleiben stehen.
 */
class RecordCleanupService {
	public const DEFAULT_CALENDAR_MONTHS = 6;
	public const DEFAULT_CASELESS_YEARS = 1;
	public const CLOSED_CASE_STATUSES = ['ABGESCHLOSSEN', 'STORNIERT'];
	public const RECORD_TYPES = ['task', 'schedule'];
	/** Kennzeichen im Datensatz (payload): aus den Kalendern genommen, in der Fallakte erhalten. */
	public const MARKER = 'calendarArchive';
	private const BATCH = 500;

	public function __construct(
		private IDBConnection $db,
		private IConfig $config,
		private AuditService $audit,
		private AppCalendarObjects $calendar,
	) {
	}

	/** @return array{calendarArchiveEnabled:bool,calendarArchiveMonths:int,recordRetentionYears:int,caselessRecordYears:int,lastCalendarArchive:?array} */
	public function settings(): array {
		$last = json_decode($this->value('calendar_archive_last_result', ''), true);
		return [
			'calendarArchiveEnabled' => $this->flag('calendar_archive_enabled', true),
			'calendarArchiveMonths' => self::bounded((int)$this->value('calendar_archive_months', (string)self::DEFAULT_CALENDAR_MONTHS), 1, 60, self::DEFAULT_CALENDAR_MONTHS),
			'recordRetentionYears' => self::bounded((int)$this->value('record_retention_years', '0'), 0, 30, 0),
			'caselessRecordYears' => self::bounded((int)$this->value('caseless_record_years', (string)self::DEFAULT_CASELESS_YEARS), 0, 10, self::DEFAULT_CASELESS_YEARS),
			'lastCalendarArchive' => is_array($last) ? $last : null,
		];
	}

	/** Fehlende Angaben behalten ihren Wert. */
	public function save(array $input): array {
		$current = $this->settings();
		$enabled = array_key_exists('calendarArchiveEnabled', $input) ? !empty($input['calendarArchiveEnabled']) : $current['calendarArchiveEnabled'];
		$months = (int)($input['calendarArchiveMonths'] ?? $current['calendarArchiveMonths']);
		$recordYears = (int)($input['recordRetentionYears'] ?? $current['recordRetentionYears']);
		$caselessYears = (int)($input['caselessRecordYears'] ?? $current['caselessRecordYears']);
		if ($months < 1 || $months > 60) {
			throw new \InvalidArgumentException('Die Frist für das Aufräumen der Kalender muss zwischen 1 und 60 Monaten liegen.');
		}
		if ($recordYears < 0 || $recordYears > 30) {
			throw new \InvalidArgumentException('Die Frist für Termine und Aufgaben abgeschlossener Fälle muss zwischen 0 (mit dem Fall) und 30 Jahren liegen.');
		}
		if ($caselessYears < 0 || $caselessYears > 10) {
			throw new \InvalidArgumentException('Die Frist für erledigte Einträge ohne Fallbezug muss zwischen 0 (nie löschen) und 10 Jahren liegen.');
		}
		$this->config->setAppValue(Application::APP_ID, 'calendar_archive_enabled', $enabled ? 'yes' : 'no');
		$this->config->setAppValue(Application::APP_ID, 'calendar_archive_months', (string)$months);
		$this->config->setAppValue(Application::APP_ID, 'record_retention_years', (string)$recordYears);
		$this->config->setAppValue(Application::APP_ID, 'caseless_record_years', (string)$caselessYears);
		$saved = $this->settings();
		if (array_diff_assoc(array_diff_key($saved, ['lastCalendarArchive' => true]), array_diff_key($current, ['lastCalendarArchive' => true])) !== []) {
			$this->audit->logSystem('RECORD_CLEANUP', 'UPDATED', array_diff_key($saved, ['lastCalendarArchive' => true]));
		}
		return $saved;
	}

	// ---------------------------------------------------------------- Stufe 1: Kalender aufräumen

	/** Vorschau: welche Einträge der nächste Lauf aus den Kalendern nimmt (ändert nichts). */
	public function calendarArchivePreview(string $today = ''): array {
		$settings = $this->settings();
		$today = self::day($today);
		$cutoff = self::shift($today, '-' . $settings['calendarArchiveMonths'] . ' months');
		[$records, $skippedOpen] = $this->archiveCandidates($cutoff, $today, PHP_INT_MAX, false);
		return [
			'enabled' => $settings['calendarArchiveEnabled'],
			'months' => $settings['calendarArchiveMonths'],
			'cutoff' => $cutoff,
			'count' => count($records),
			'cases' => count(array_unique(array_column($records, 'caseId'))),
			'skippedOpen' => $skippedOpen,
			'lastRun' => $settings['lastCalendarArchive'],
			'records' => array_slice($records, 0, self::BATCH),
		];
	}

	/**
	 * Nimmt fällige Einträge aus den Kalendern (je Lauf höchstens $limit). Der Eintrag wird zuerst gekennzeichnet,
	 * dann werden Original und Kopien in den Kalendern endgültig gelöscht; das Löschereignis von Nextcloud gilt dann
	 * nicht als „in Nextcloud gelöscht“. Scheitert das Löschen eines Kalenderobjekts, wird die Kennzeichnung
	 * zurückgenommen – der nächste Lauf versucht es erneut (bereits gelöschte Objekte zählen dann als erledigt).
	 * @param bool $force true = auch bei ausgeschaltetem Aufräumen (occ-Befehl mit --execute)
	 */
	public function archiveCalendar(int $limit = self::BATCH, string $today = '', bool $force = false): array {
		$settings = $this->settings();
		$today = self::day($today);
		$result = ['runAt' => date('c'), 'enabled' => $settings['calendarArchiveEnabled'], 'months' => $settings['calendarArchiveMonths'], 'archived' => 0, 'cases' => 0, 'objectsDeleted' => 0, 'objectsMissing' => 0, 'errors' => 0, 'remaining' => 0];
		if (!$settings['calendarArchiveEnabled'] && !$force) {
			return $result;
		}
		$cutoff = self::shift($today, '-' . $settings['calendarArchiveMonths'] . ' months');
		[$records] = $this->archiveCandidates($cutoff, $today, PHP_INT_MAX, true);
		$result['remaining'] = max(0, count($records) - max(1, $limit));
		$perCase = [];
		foreach (array_slice($records, 0, max(1, $limit)) as $record) {
			$payload = json_decode((string)($record['payload'] ?? ''), true);
			$payload = is_array($payload) ? $payload : [];
			$targets = $this->calendar->targetsForRecordIds([$record['id']]);
			$this->storePayload($record['id'], self::archivePayload($payload, date('c'), count($targets)));
			$deleted = $this->calendar->delete($targets);
			if ($deleted['errors'] !== []) {
				$this->storePayload($record['id'], $payload);
				$result['errors']++;
				$result['objectsDeleted'] += $deleted['deleted'];
				continue;
			}
			$result['archived']++;
			$result['objectsDeleted'] += $deleted['deleted'];
			$result['objectsMissing'] += $deleted['missing'];
			$perCase[$record['caseId']] ??= ['records' => 0, 'objects' => 0];
			$perCase[$record['caseId']]['records']++;
			$perCase[$record['caseId']]['objects'] += $deleted['deleted'];
		}
		foreach ($perCase as $caseId => $counts) {
			$this->audit->log((int)$caseId, 'CASE', (int)$caseId, 'CALENDAR_ARCHIVED', null, $counts + ['months' => $settings['calendarArchiveMonths']]);
		}
		$result['cases'] = count($perCase);
		$this->config->setAppValue(Application::APP_ID, 'calendar_archive_last_result', json_encode($result, JSON_THROW_ON_ERROR));
		return $result;
	}

	/**
	 * Daten eines Eintrags nach dem Herausnehmen aus den Kalendern: Kennung (UID) und Eigentümer bleiben, damit ein
	 * wieder geöffneter Fall den Eintrag erneut schreiben kann; Kalender, Adresse, Abgleichstände, Fehler und Kopien entfallen.
	 */
	public static function archivePayload(array $payload, string $archivedAt, int $objects): array {
		$nextcloud = is_array($payload['nextcloud'] ?? null) ? $payload['nextcloud'] : [];
		$kept = array_intersect_key($nextcloud, array_flip(['uid', 'type', 'ownerUid', 'remoteDeletedAt', 'statusBeforeRemoteDeletion']));
		$payload['nextcloud'] = array_filter($kept, static fn (mixed $value): bool => $value !== null && $value !== '') + ['stored' => false];
		// Schlüssel bleibt (leer): die Bereinigung „Verlorene App-Daten“ (GroupwareRepairService) hielte ihn sonst für verloren.
		$payload['nextcloudCopies'] = [];
		$payload[self::MARKER] = ['archivedAt' => $archivedAt, 'objects' => $objects];
		return $payload;
	}

	public static function isArchived(array $payload): bool {
		return is_array($payload[self::MARKER] ?? null);
	}

	/** Abgeschlossener Eintrag im Sinne der Listen (RecordService::CLOSED_STATUSES). */
	public static function isClosedRecord(string $type, string $status): bool {
		return in_array(strtoupper(trim($status)), RecordService::CLOSED_STATUSES[$type] ?? [], true);
	}

	/** Bezugstag eines abgeschlossenen Falls: „Abgeschlossen am“ aus den Stammdaten, sonst die letzte Änderung. */
	public static function caseClosedDate(array $case): string {
		$master = json_decode((string)($case['master_data'] ?? ''), true);
		$closed = is_array($master) ? self::dateKey((string)($master['closed_at'] ?? '')) : '';
		return $closed !== '' ? $closed : self::dateKey((string)($case['updated_at'] ?? ''));
	}

	/**
	 * @param bool $withPayload Rohdaten nur für den Lauf laden (die Vorschau braucht sie nicht)
	 * @return array{0: list<array{id:int,caseId:int,caseNumber:string,type:string,date:string,status:string,payload?:string}>, 1: int}
	 */
	private function archiveCandidates(string $cutoff, string $today, int $limit, bool $withPayload): array {
		$records = [];
		$skippedOpen = 0;
		$cases = $this->closedCasesBefore($cutoff, false);
		foreach (array_chunk(array_keys($cases), self::BATCH) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('id', 'case_id', 'record_type', 'record_date', 'status')->from('bestatter_records')
				->where($query->expr()->in('case_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($query->expr()->in('record_type', $query->createNamedParameter(self::RECORD_TYPES, IQueryBuilder::PARAM_STR_ARRAY)))
				->andWhere($query->expr()->isNotNull('nextcloud_uid'))
				->andWhere($query->expr()->notLike('payload', $query->createNamedParameter('%"' . self::MARKER . '"%')))
				->orderBy('id', 'ASC');
			if ($withPayload) {
				$query->addSelect('payload');
			}
			$rows = $query->executeQuery()->fetchAllAssociative();
			foreach ($rows as $row) {
				$type = (string)$row['record_type'];
				$date = self::dateKey((string)($row['record_date'] ?? ''));
				if (!self::isClosedRecord($type, (string)$row['status']) || ($date !== '' && $date >= $today)) {
					$skippedOpen++;
					continue;
				}
				$caseId = (int)$row['case_id'];
				$records[] = ['id' => (int)$row['id'], 'caseId' => $caseId, 'caseNumber' => $cases[$caseId]['caseNumber'], 'type' => $type, 'date' => $date, 'status' => (string)$row['status']] + ($withPayload ? ['payload' => (string)$row['payload']] : []);
				if (count($records) >= $limit) {
					return [$records, $skippedOpen];
				}
			}
		}
		return [$records, $skippedOpen];
	}

	/** Setzt die Daten eines Eintrags und die daraus abgeleiteten Abgleichspalten, ohne Protokolleintrag je Eintrag. */
	private function storePayload(int $id, array $payload): void {
		$sync = RecordService::syncColumns($payload);
		$query = $this->db->getQueryBuilder();
		$query->update('bestatter_records')
			->set('payload', $query->createNamedParameter(json_encode($payload, JSON_THROW_ON_ERROR)))
			->set('nextcloud_uid', $query->createNamedParameter($sync['uid']))
			->set('nextcloud_calendar_key', $query->createNamedParameter($sync['calendarKey']))
			->set('nextcloud_uri', $query->createNamedParameter($sync['uri']))
			->set('nextcloud_etag', $query->createNamedParameter($sync['etag']))
			->set('nextcloud_last_modified', $query->createNamedParameter($sync['lastModified']))
			->set('nextcloud_sync_hash', $query->createNamedParameter($sync['syncHash']))
			->where($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	// ---------------------------------------------------------------- Stufe 2: Löschen

	/** Vorschau der zu löschenden Termine und Aufgaben (ändert nichts). */
	public function deletionPreview(string $today = ''): array {
		$settings = $this->settings();
		$today = self::day($today);
		$cases = $this->dueCaseRecords($settings['recordRetentionYears'], $today);
		$caseless = $this->dueCaselessRecords($settings['caselessRecordYears'], $today);
		$caseRecords = array_sum(array_column($cases, 'records'));
		return [
			'recordRetentionYears' => $settings['recordRetentionYears'],
			'caselessRecordYears' => $settings['caselessRecordYears'],
			'caseCutoff' => $settings['recordRetentionYears'] > 0 ? self::shift($today, '-' . $settings['recordRetentionYears'] . ' years') : null,
			'caselessCutoff' => $settings['caselessRecordYears'] > 0 ? self::shift($today, '-' . $settings['caselessRecordYears'] . ' years') : null,
			'cases' => array_values(array_map(static fn (array $case): array => array_diff_key($case, ['ids' => true]), $cases)),
			'caseRecordCount' => $caseRecords,
			'caselessCount' => count($caseless),
			'caseless' => array_slice($caseless, 0, self::BATCH),
			'count' => $caseRecords + count($caseless),
		];
	}

	/**
	 * Löscht die fälligen Termine und Aufgaben endgültig (App und Kalender). Aufruf nur über
	 * RetentionPolicyService::executeRecords() (eingeschaltete Richtlinie, bestätigter occ-Befehl).
	 */
	public function deleteDue(string $today = ''): array {
		$settings = $this->settings();
		$today = self::day($today);
		$result = ['cases' => 0, 'caseRecordsDeleted' => 0, 'caselessDeleted' => 0, 'calendar' => ['planned' => 0, 'deleted' => 0, 'missing' => 0, 'errors' => 0]];
		foreach ($this->dueCaseRecords($settings['recordRetentionYears'], $today) as $case) {
			$calendar = $this->deleteRecords($case['ids']);
			$this->addCalendar($result, $calendar);
			$this->audit->log($case['id'], 'CASE', $case['id'], 'RECORDS_RETENTION_DELETED', null, ['records' => count($case['ids']), 'years' => $settings['recordRetentionYears'], 'calendarDeleted' => $calendar['deleted']]);
			$result['cases']++;
			$result['caseRecordsDeleted'] += count($case['ids']);
		}
		$caseless = array_column($this->dueCaselessRecords($settings['caselessRecordYears'], $today), 'id');
		foreach (array_chunk($caseless, self::BATCH) as $chunk) {
			$this->addCalendar($result, $this->deleteRecords($chunk));
			$result['caselessDeleted'] += count($chunk);
		}
		if ($result['caseRecordsDeleted'] > 0 || $result['caselessDeleted'] > 0) {
			$this->audit->logSystem('RECORD_RETENTION', 'DELETED', $result + ['recordRetentionYears' => $settings['recordRetentionYears'], 'caselessRecordYears' => $settings['caselessRecordYears']]);
		}
		return $result;
	}

	/** @return array<int, array{id:int,caseNumber:string,closedAt:string,records:int,ids:list<int>}> */
	private function dueCaseRecords(int $years, string $today): array {
		if ($years <= 0) {
			return [];
		}
		$cases = $this->closedCasesBefore(self::shift($today, '-' . $years . ' years'), true);
		$due = [];
		foreach (array_chunk(array_keys($cases), self::BATCH) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$rows = $query->select('id', 'case_id')->from('bestatter_records')
				->where($query->expr()->in('case_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($query->expr()->in('record_type', $query->createNamedParameter(self::RECORD_TYPES, IQueryBuilder::PARAM_STR_ARRAY)))
				->orderBy('id', 'ASC')
				->executeQuery()->fetchAllAssociative();
			foreach ($rows as $row) {
				$caseId = (int)$row['case_id'];
				$due[$caseId] ??= $cases[$caseId] + ['records' => 0, 'ids' => []];
				$due[$caseId]['records']++;
				$due[$caseId]['ids'][] = (int)$row['id'];
			}
		}
		return $due;
	}

	/** @return list<array{id:int,type:string,title:string,date:string,status:string,ownerUid:string}> */
	private function dueCaselessRecords(int $years, string $today): array {
		if ($years <= 0) {
			return [];
		}
		$cutoff = self::shift($today, '-' . $years . ' years');
		$statuses = array_values(array_unique(array_merge(...array_values(RecordService::CLOSED_STATUSES))));
		$due = [];
		$lastId = 0;
		do {
			$query = $this->db->getQueryBuilder();
			$rows = $query->select('id', 'record_type', 'title', 'record_date', 'status', 'owner_uid', 'updated_at')->from('bestatter_records')
				->where($query->expr()->isNull('case_id'))
				->andWhere($query->expr()->in('record_type', $query->createNamedParameter(self::RECORD_TYPES, IQueryBuilder::PARAM_STR_ARRAY)))
				->andWhere($query->expr()->in('status', $query->createNamedParameter($statuses, IQueryBuilder::PARAM_STR_ARRAY)))
				->andWhere($query->expr()->gt('id', $query->createNamedParameter($lastId, IQueryBuilder::PARAM_INT)))
				->orderBy('id', 'ASC')
				->setMaxResults(self::BATCH)
				->executeQuery()->fetchAllAssociative();
			foreach ($rows as $row) {
				$lastId = (int)$row['id'];
				$type = (string)$row['record_type'];
				// Datum des Eintrags (Fälligkeit bzw. Beginn); ohne Datum die letzte Änderung.
				$date = self::dateKey((string)($row['record_date'] ?? ''));
				$reference = $date !== '' ? $date : self::dateKey((string)($row['updated_at'] ?? ''));
				if (!self::isClosedRecord($type, (string)$row['status']) || $reference === '' || $reference > $cutoff) {
					continue;
				}
				$due[] = ['id' => (int)$row['id'], 'type' => $type, 'title' => (string)$row['title'], 'date' => $reference, 'status' => (string)$row['status'], 'ownerUid' => (string)$row['owner_uid']];
			}
		} while (count($rows) === self::BATCH);
		return $due;
	}

	/**
	 * Abgeschlossene/stornierte Fälle, deren Bezugstag am oder vor dem Stichtag liegt.
	 * @param bool $forDeletion zusätzlich ohne Legal Hold, nicht anonymisiert und keine Vorsorge
	 * @return array<int, array{id:int,caseNumber:string,closedAt:string}>
	 */
	private function closedCasesBefore(string $cutoff, bool $forDeletion): array {
		$cases = [];
		$lastId = 0;
		do {
			$query = $this->db->getQueryBuilder();
			$query->select('id', 'case_number', 'updated_at', 'master_data', 'case_kind')->from('bestatter_cases')
				->where($query->expr()->in('status', $query->createNamedParameter(self::CLOSED_CASE_STATUSES, IQueryBuilder::PARAM_STR_ARRAY)))
				->andWhere($query->expr()->gt('id', $query->createNamedParameter($lastId, IQueryBuilder::PARAM_INT)))
				->orderBy('id', 'ASC')
				->setMaxResults(self::BATCH);
			if ($forDeletion) {
				$query->andWhere($query->expr()->eq('retention_hold', $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
					->andWhere($query->expr()->isNull('anonymized_at'));
			}
			$rows = $query->executeQuery()->fetchAllAssociative();
			foreach ($rows as $row) {
				$lastId = (int)$row['id'];
				if ($forDeletion && (string)($row['case_kind'] ?? '') === CaseKinds::PRECARE) {
					continue;
				}
				$closedAt = self::caseClosedDate($row);
				if ($closedAt !== '' && $closedAt <= $cutoff) {
					$cases[(int)$row['id']] = ['id' => (int)$row['id'], 'caseNumber' => (string)$row['case_number'], 'closedAt' => $closedAt];
				}
			}
		} while (count($rows) === self::BATCH);
		return $cases;
	}

	/**
	 * Löscht Einträge samt Begleitdaten in einer Transaktion und danach ihre Kalenderobjekte. Protokollinhalte der
	 * Einträge werden geleert (Einträge ohne Fallbezug protokolliert die App ohnehin nicht).
	 * @param list<int> $ids
	 * @return array{planned:int,deleted:int,missing:int,errors:list<array{uri:string,message:string}>}
	 */
	private function deleteRecords(array $ids): array {
		if ($ids === []) {
			return ['planned' => 0, 'deleted' => 0, 'missing' => 0, 'errors' => []];
		}
		$targets = $this->calendar->targetsForRecordIds($ids);
		$this->db->beginTransaction();
		try {
			foreach ([['bestatter_action_runs', 'source_record_id'], ['bestatter_schedule_history', 'record_id'], ['bestatter_record_assignees', 'record_id'], ['bestatter_records', 'id']] as [$table, $column]) {
				$query = $this->db->getQueryBuilder();
				$query->delete($table)->where($query->expr()->in($column, $query->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)));
				if ($table === 'bestatter_records') {
					$query->andWhere($query->expr()->in('record_type', $query->createNamedParameter(self::RECORD_TYPES, IQueryBuilder::PARAM_STR_ARRAY)));
				}
				$query->executeStatement();
			}
			$this->audit->redactObjects(array_map('strtoupper', self::RECORD_TYPES), $ids);
			$this->db->commit();
		} catch (\Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
		return $this->calendar->delete($targets);
	}

	private function addCalendar(array &$result, array $calendar): void {
		foreach (['planned', 'deleted', 'missing'] as $key) {
			$result['calendar'][$key] += (int)$calendar[$key];
		}
		$result['calendar']['errors'] += count($calendar['errors']);
	}

	// ---------------------------------------------------------------- Hilfen

	public static function dateKey(string $value): string {
		return preg_match('/^\d{4}-\d{2}-\d{2}/', trim($value)) === 1 ? substr(trim($value), 0, 10) : '';
	}

	private static function day(string $today): string {
		return self::dateKey($today) !== '' ? self::dateKey($today) : date('Y-m-d');
	}

	private static function shift(string $day, string $modifier): string {
		return (new \DateTimeImmutable($day))->modify($modifier)->format('Y-m-d');
	}

	private static function bounded(int $value, int $min, int $max, int $default): int {
		return $value < $min || $value > $max ? $default : $value;
	}

	private function value(string $key, string $default): string {
		return trim($this->config->getAppValue(Application::APP_ID, $key, $default));
	}

	private function flag(string $key, bool $default): bool {
		return in_array(strtolower($this->value($key, $default ? 'yes' : 'no')), ['1', 'yes', 'true', 'on'], true);
	}
}
