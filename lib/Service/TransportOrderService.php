<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCP\IURLGenerator;

/**
 * 0.93.0 – Transportauftrag am Termin: PDF erzeugen (Vorlage „Transportauftrag“) und die Rückflüsse je Transportart
 * nachführen – bei der ersten Überführung Überführung von/nach/Status, bei der Urne das Urnenübergabedatum.
 */
class TransportOrderService {
	public function __construct(
		private RecordService $records,
		private CaseService $cases,
		private DocumentService $documents,
		private TeamService $team,
		private GroupwareService $groupware,
		private IURLGenerator $urlGenerator,
	) {
	}

	/**
	 * Nach dem Speichern eines Termins: Stammdaten nachführen (erste Überführung nur in leere Felder bzw. Status vorwärts;
	 * Urne nur das leere Urnenübergabedatum bei erledigtem Termin; Waren nie).
	 * Fehler verhindern das Speichern des Termins nicht; die geänderten Felder werden für den Hinweis zurückgegeben.
	 *
	 * @return array<string,string>
	 */
	public function afterScheduleSaved(array $item): array {
		$caseId = (int)($item['caseId'] ?? 0);
		$data = is_array($item['data'] ?? null) ? $item['data'] : [];
		if ($caseId <= 0 || !is_array($data['transport'] ?? null)) {
			return [];
		}
		try {
			$case = $this->cases->getCase($caseId);
			$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
			$firstTransfer = true;
			if (TransportOrderRules::kindOf($data) === TransportOrderRules::KIND_DECEASED) {
				$first = TransportOrderRules::firstDeceasedTransfer($this->records->list('schedule', $caseId));
				$firstTransfer = $first === null || (int)($first['id'] ?? 0) === (int)($item['id'] ?? 0);
			}
			$changes = TransportOrderRules::masterDataChanges($master, $data, (string)($item['status'] ?? ''), (string)($item['date'] ?? ''), $firstTransfer);
			if ($changes === []) {
				return [];
			}
			$this->cases->updateMasterData($caseId, array_replace($master, $changes));
			return $changes;
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * Transportauftrag als Entwurf (DOCX und PDF) in der Fallakte erzeugen und am Termin vermerken; die Kalenderbeschreibung
	 * bekommt den Link auf das Dokument.
	 *
	 * @return array{file:array,record:array,schedule:array}
	 */
	public function generate(int $recordId): array {
		$schedule = $this->records->get($recordId);
		if (($schedule['type'] ?? '') !== 'schedule') {
			throw new \InvalidArgumentException('Ein Transportauftrag gehört zu einem Termin.');
		}
		$caseId = (int)($schedule['caseId'] ?? 0);
		$data = is_array($schedule['data'] ?? null) ? $schedule['data'] : [];
		if ($caseId <= 0) {
			throw new \InvalidArgumentException('Der Transportauftrag wird in der Fallakte abgelegt. Bitte den Termin einem Fall zuordnen.');
		}
		if (!is_array($data['transport'] ?? null)) {
			throw new \InvalidArgumentException('Dieser Termin hat keinen Transportauftrag. Die Terminart braucht eine Transportart (Customizing → Terminplanung).');
		}
		if (trim((string)($data['location'] ?? '')) === '' || trim((string)($data['transport']['destination'] ?? '')) === '') {
			throw new \InvalidArgumentException('Für den Transportauftrag bitte Abholort und Zielort eintragen und den Termin speichern.');
		}
		$case = $this->cases->getCase($caseId);
		$master = is_array($case['masterData'] ?? null) ? $case['masterData'] : [];
		$names = [];
		foreach ((array)($data['assigneeUids'] ?? []) as $uid) {
			$member = $this->team->member((string)$uid);
			$names[] = (string)($member['displayName'] ?? $uid);
		}
		$placeholders = TransportOrderRules::placeholders($schedule, $master, $names);
		$title = 'Transportauftrag ' . $placeholders['{{transport.kind}}'] . ($placeholders['{{transport.date}}'] !== '' ? ' ' . $placeholders['{{transport.date}}'] . ' ' . str_replace(':', '.', $placeholders['{{transport.time}}']) : '');
		$file = $this->documents->generateTemplate($case, TransportOrderRules::TEMPLATE_KEY, 'ENTWURF', true, true, null, 0, null, null, false, true, $title, $placeholders);
		try {
			// 0.93.3: eigener Dokumenteintrag je Termin (vorher ein gemeinsamer je Fall; sourceScheduleId blieb 0).
			$record = $this->records->saveDocument($caseId, (string)$file['title'], (string)$file['status'], TransportOrderRules::documentPayload($file, $recordId));
		} catch (\Throwable $error) {
			$this->documents->discardGeneratedOutput($file);
			throw $error;
		}
		$fileId = (int)($file['pdf']['fileId'] ?? $file['fileId'] ?? 0);
		$data['transport']['document'] = [
			'fileId' => $fileId, 'pdfFileId' => (int)($file['pdf']['fileId'] ?? 0), 'docxFileId' => (int)($file['fileId'] ?? 0), 'path' => (string)($file['pdf']['path'] ?? $file['path'] ?? ''),
			'fileName' => basename((string)($file['pdf']['fileName'] ?? $file['pdf']['path'] ?? $file['path'] ?? $title . '.pdf')), 'sha256' => (string)($file['pdf']['sha256'] ?? ''),
			'title' => $title, 'createdAt' => date('c'), 'recordId' => (int)($record['id'] ?? 0),
			'url' => $fileId > 0 ? $this->urlGenerator->linkToRouteAbsolute('files.viewcontroller.showFile', ['fileid' => $fileId]) : '',
		];
		$updated = $this->records->update($recordId, (string)$schedule['title'], (string)$schedule['date'], (string)$schedule['status'], json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $caseId);
		try {
			$updated = $this->groupware->update($updated);
		} catch (\Throwable) {
			// Kalender wird beim nächsten Abgleich nachgezogen
		}
		return ['file' => $file, 'record' => $record, 'schedule' => $updated];
	}
}
