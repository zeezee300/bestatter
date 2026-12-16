<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.17: Produktivstart – Wechsel vom Testbetrieb in den Produktivbetrieb.
 *
 * Ablauf wie beim Einspielen des Einrichtungspakets: erst Vorschau (preview), dann Ausführung (execute) mit
 * Bestätigungswort. Beim Ausführen:
 * 1. JSON-Sicherung der Bewegungsdaten (wie der Entwicklungsreset) im Nextcloud-Datenverzeichnis,
 * 2. Bewegungsdaten des Testbetriebs entfernen (Fälle, Aufträge, Vorsorgen, Rechnungen, Abmeldungen, Termine und
 *    Aufgaben samt Kalendereinträgen, Fallordner, Postausgang, Protokoll), Nummernkreise beginnen neu,
 * 3. Einstellungen und Stammdaten bleiben (Leistungskatalog, Vorlagen, Abläufe, Customizing, Niederlassungen),
 * 4. Betriebsmodus „production“, erster Eintrag des neuen Protokolls „Produktivstart“.
 * Kontakte in den Nextcloud-Adressbüchern bleiben unverändert – die Vorschau weist darauf hin.
 */
class ProductionStartService {
	public const CONFIRMATION = 'PRODUKTIVBETRIEB-STARTEN';

	public function __construct(
		private OperatingModeService $mode,
		private DevelopmentResetService $reset,
		private AuditService $audit,
		private TeamService $team,
		private BusinessMailService $mail,
		private ?BackupService $backup = null,
		private ?StabilizationService $stabilization = null,
	) {
	}

	/** Vorschau: Voraussetzungen, Hinweise und was entfernt wird. Ändert nichts. */
	public function preview(): array {
		$status = $this->mode->status();
		$blocking = self::blockingReasons($status);
		$checks = [$this->mailCheck(), $this->backupCheck(), $this->usersCheck(), $this->systemCheck()];
		$data = [];
		try {
			$data = $this->reset->preview();
		} catch (\Throwable $error) {
			$checks[] = ['key' => 'data', 'label' => 'Testdaten', 'status' => 'WARN', 'message' => 'Der Umfang der Testdaten konnte nicht ermittelt werden: ' . $error->getMessage(), 'details' => []];
		}
		return [
			'mode' => $status['mode'],
			'locked' => $status['locked'],
			'possible' => $blocking === [],
			'blocking' => $blocking,
			'checks' => $checks,
			'data' => [
				'rows' => array_sum(array_map('intval', (array)($data['tables'] ?? []))),
				'cases' => (int)($data['tables']['bestatter_cases'] ?? 0),
				'invoices' => (int)($data['tables']['bestatter_invoices'] ?? 0),
				'records' => (array)($data['recordTypes'] ?? []),
				'caseFolders' => count((array)($data['caseFolders'] ?? [])),
				'calendarObjects' => (int)($data['remoteCalendarObjects'] ?? 0),
				'preserved' => (array)($data['preserved'] ?? []),
			],
			'contactsHint' => 'Kontakte in den Nextcloud-Adressbüchern bleiben erhalten. Bitte Musterkontakte und Kontakte mit Ihrer eigenen E-Mail-Adresse (Testempfänger) vorher prüfen.',
			'confirmation' => self::CONFIRMATION,
		];
	}

	/** Ausführen. Nur im nicht gesperrten Testbetrieb und mit Bestätigungswort. */
	public function execute(string $confirmation, string $actor = '', ?string $backupPath = null): array {
		$blocking = self::blockingReasons($this->mode->status());
		if ($blocking !== []) {
			throw new \InvalidArgumentException(implode(' ', $blocking));
		}
		if (trim($confirmation) !== self::CONFIRMATION) {
			throw new \InvalidArgumentException('Bitte zur Bestätigung „' . self::CONFIRMATION . '“ eingeben.');
		}
		$result = $this->reset->resetForProductionStart($backupPath);
		$this->mode->setMode(OperatingModeService::PRODUCTION);
		$summary = [
			'actor' => $actor,
			'backupPath' => (string)$result['backupPath'],
			'deletedRows' => array_sum(array_map('intval', (array)$result['deletedRows'])),
			'calendar' => ['deleted' => (int)($result['calendar']['deleted'] ?? 0), 'errors' => count((array)($result['calendar']['errors'] ?? []))],
			'folders' => ['deleted' => count((array)($result['folders']['deleted'] ?? [])), 'errors' => count((array)($result['folders']['errors'] ?? []))],
		];
		try {
			$this->audit->logSystem('OPERATING_MODE', 'PRODUCTION_START', $summary);
		} catch (\Throwable) { /* Der Wechsel ist erfolgt; das Protokoll darf ihn nicht rückgängig machen. */
		}
		return $summary + [
			'mode' => OperatingModeService::PRODUCTION,
			'warnings' => array_values(array_merge(
				array_map(static fn (array $error): string => 'Kalendereintrag: ' . (string)($error['message'] ?? ''), (array)($result['calendar']['errors'] ?? [])),
				array_map(static fn (array $error): string => 'Ordner ' . (string)($error['path'] ?? '') . ': ' . (string)($error['message'] ?? ''), (array)($result['folders']['errors'] ?? [])),
			)),
		];
	}

	/** @return list<string> */
	public static function blockingReasons(array $status): array {
		if ($status['locked'] ?? false) {
			return ['Diese Instanz ist auf den Testbetrieb festgelegt (Testinstanz). Für den Produktivbetrieb wenden Sie sich an Ihren Dienstleister.'];
		}
		if (($status['mode'] ?? '') !== OperatingModeService::TEST) {
			return ['Die Instanz ist bereits im Produktivbetrieb.'];
		}
		return [];
	}

	private function mailCheck(): array {
		try {
			$mail = $this->mail->availability();
		} catch (\Throwable $error) {
			return self::check('mail', 'E-Mail-Versand', 'WARN', 'Konnte nicht geprüft werden: ' . $error->getMessage());
		}
		$configured = (string)($mail['sender'] ?? '') !== '';
		return $configured
			? self::check('mail', 'E-Mail-Versand', 'OK', 'Absender ' . $mail['sender'] . '. Nach dem Produktivstart gehen E-Mails an die eingegebenen Empfänger.')
			: self::check('mail', 'E-Mail-Versand', 'WARN', 'Der Nextcloud-Mailversand ist nicht eingerichtet. Abmeldungen und Dokumente lassen sich dann nur drucken oder manuell versenden.');
	}

	private function backupCheck(): array {
		if ($this->backup === null) {
			return self::check('backup', 'Automatische Datensicherung', 'WARN', 'Konnte nicht geprüft werden.');
		}
		try {
			$status = $this->backup->scheduleStatus();
		} catch (\Throwable $error) {
			return self::check('backup', 'Automatische Datensicherung', 'WARN', 'Konnte nicht geprüft werden: ' . $error->getMessage());
		}
		return ($status['settings']['frequency'] ?? 'OFF') === 'OFF'
			? self::check('backup', 'Automatische Datensicherung', 'WARN', 'Kein Zeitplan eingerichtet. Vor echten Daten unter Administration → „Backup & Restore“ eine regelmäßige Sicherung einrichten.')
			: self::check('backup', 'Automatische Datensicherung', 'OK', 'Zeitplan: ' . (string)($status['description'] ?? ''));
	}

	private function usersCheck(): array {
		try {
			$members = (array)($this->team->overview()['members'] ?? []);
		} catch (\Throwable $error) {
			return self::check('users', 'Benutzer', 'WARN', 'Konnte nicht geprüft werden: ' . $error->getMessage());
		}
		$withoutMail = array_values(array_map(static fn (array $member): string => (string)$member['displayName'], array_filter($members, static fn (array $member): bool => !OperatingModeService::validAddress((string)($member['email'] ?? '')))));
		return $withoutMail === []
			? self::check('users', 'Benutzer', 'OK', count($members) . ' Benutzer mit E-Mail-Adresse.')
			: self::check('users', 'Benutzer', 'WARN', count($withoutMail) . ' von ' . count($members) . ' Benutzer(n) ohne E-Mail-Adresse. Antworten auf versendete E-Mails gehen dann nur an den Systemabsender.', $withoutMail);
	}

	private function systemCheck(): array {
		if ($this->stabilization === null) {
			return self::check('system', 'Systemprüfung', 'WARN', 'Konnte nicht geprüft werden.');
		}
		try {
			$report = $this->stabilization->report();
		} catch (\Throwable $error) {
			return self::check('system', 'Systemprüfung', 'WARN', 'Konnte nicht geprüft werden: ' . $error->getMessage());
		}
		$open = array_values(array_map(static fn (array $check): string => (string)$check['label'] . ($check['status'] === 'ERROR' ? ' (Fehler)' : ' (Hinweis)'), array_filter((array)($report['checks'] ?? []), static fn (array $check): bool => in_array($check['status'] ?? '', ['ERROR', 'WARN'], true) && ($check['key'] ?? '') !== 'operating_mode')));
		$errors = (int)($report['summary']['errors'] ?? 0);
		return $open === []
			? self::check('system', 'Systemprüfung', 'OK', 'Keine offenen Punkte.')
			: self::check('system', 'Systemprüfung', $errors > 0 ? 'ERROR' : 'WARN', 'Offene Punkte der Systemprüfung – vor echten Daten beheben oder bewusst in Kauf nehmen.', $open);
	}

	private static function check(string $key, string $label, string $status, string $message, array $details = []): array {
		return ['key' => $key, 'label' => $label, 'status' => $status, 'message' => $message, 'details' => $details];
	}
}
