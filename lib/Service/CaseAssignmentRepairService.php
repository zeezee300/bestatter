<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * 0.93.5 – Aufgaben und Termine wieder ihrem Fall zuordnen.
 *
 * Bis 0.93.4 konnte das Bearbeiten aus „Aufgaben“, „Termine“ oder dem Dashboard den Fallbezug entfernen, wenn der Fall
 * dort nicht zur Auswahl stand. Die Fallnummer blieb im Eintrag gespeichert; darüber wird er wieder zugeordnet.
 */
class CaseAssignmentRepairService {
	public const CONFIRMATION = 'BESTATTER-FALLBEZUG';
	private const TYPES = ['task', 'schedule'];

	public function __construct(
		private IDBConnection $db,
		private AuditService $audit,
	) {
	}

	/** @return list<array{id:int,type:string,title:string,date:string,status:string,caseId:int,caseNumber:string}> */
	public function find(): array {
		$query = $this->db->getQueryBuilder();
		$rows = $query->select('id', 'record_type', 'title', 'record_date', 'status', 'payload')
			->from('bestatter_records')
			->where($query->expr()->isNull('case_id'))
			->andWhere($query->expr()->in('record_type', $query->createNamedParameter(self::TYPES, IQueryBuilder::PARAM_STR_ARRAY)))
			->orderBy('id', 'ASC')
			->executeQuery()->fetchAllAssociative();
		$candidates = [];
		foreach ($rows as $row) {
			$number = self::storedCaseNumber((string)($row['payload'] ?? ''));
			if ($number !== '') {
				$candidates[] = ['row' => $row, 'number' => $number];
			}
		}
		$caseIds = $this->caseIds(array_values(array_unique(array_column($candidates, 'number'))));
		$result = [];
		foreach ($candidates as $candidate) {
			$caseId = $caseIds[$candidate['number']] ?? 0;
			if ($caseId <= 0) {
				continue; // Fall gelöscht: nichts zuzuordnen
			}
			$row = $candidate['row'];
			$result[] = ['id' => (int)$row['id'], 'type' => (string)$row['record_type'], 'title' => (string)$row['title'], 'date' => (string)($row['record_date'] ?? ''), 'status' => (string)$row['status'], 'caseId' => $caseId, 'caseNumber' => $candidate['number']];
		}
		return $result;
	}

	/**
	 * @param list<int> $onlyIds leer = alle gefundenen Einträge
	 * @return array{items:list<array{id:int,type:string,title:string,date:string,status:string,caseId:int,caseNumber:string}>,repaired:int}
	 */
	public function run(bool $execute = false, array $onlyIds = []): array {
		$items = array_values(array_filter($this->find(), static fn (array $item): bool => $onlyIds === [] || in_array($item['id'], $onlyIds, true)));
		$repaired = 0;
		foreach ($execute ? $items : [] as $item) {
			$query = $this->db->getQueryBuilder();
			$changed = $query->update('bestatter_records')
				->set('case_id', $query->createNamedParameter($item['caseId'], IQueryBuilder::PARAM_INT))
				->set('updated_at', $query->createNamedParameter(date('c')))
				->where($query->expr()->eq('id', $query->createNamedParameter($item['id'], IQueryBuilder::PARAM_INT)))
				->andWhere($query->expr()->isNull('case_id'))
				->executeStatement();
			if ($changed > 0) {
				$repaired++;
				$this->audit->log($item['caseId'], $item['type'], $item['id'], 'UPDATED', ['title' => $item['title'], 'caseId' => null], ['title' => $item['title'], 'caseId' => $item['caseId']]);
			}
		}
		return ['items' => $items, 'repaired' => $repaired];
	}

	/** Entfernt die Fallangaben aus einem bewusst gelösten Eintrag, damit er nicht als verloren gilt. */
	public static function withoutCase(array $data): array {
		unset($data['caseNumber'], $data['casePersonName'], $data['workflowUrl']);
		return $data;
	}

	public static function storedCaseNumber(string $payload): string {
		$data = json_decode($payload, true);
		$number = is_array($data) ? ($data['caseNumber'] ?? '') : '';
		return is_scalar($number) ? trim((string)$number) : '';
	}

	/** @param list<string> $numbers @return array<string,int> */
	private function caseIds(array $numbers): array {
		$result = [];
		foreach (array_chunk($numbers, 500) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$rows = $query->select('id', 'case_number')->from('bestatter_cases')
				->where($query->expr()->in('case_number', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
				->executeQuery()->fetchAllAssociative();
			foreach ($rows as $row) {
				$result[(string)$row['case_number']] = (int)$row['id'];
			}
		}
		return $result;
	}
}
