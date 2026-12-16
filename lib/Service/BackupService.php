<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\DB\QueryBuilder\ICompositeExpression;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\IGroupManager;
use OCP\IUserSession;

/** Konsistenter App-Datensnapshot. Nextcloud-Dateien und Systemkonfiguration sind separat zu sichern. */
class BackupService {
	private const MANAGED_FILE_PATTERN = '/^bestatter-(?:backup|package)-\d{8}-\d{6}(?:-\d+)?\.(?:json|zip)$/';
	private const DEFAULT_DIRECTORY = 'bestatter-backups';
	private const DEFAULT_SNAPSHOT_RETENTION_DAYS = 30;
	private const DEFAULT_PACKAGE_RETENTION_DAYS = 90;
	/** 0.78.0: so viele neueste gültige Pakete bleiben beim Aufräumen immer erhalten, auch nach Fristablauf. */
	private const DEFAULT_KEEP_PACKAGES = 3;
	private const SCHEDULE_KEYS = ['frequency' => 'backup_schedule_frequency', 'hour' => 'backup_schedule_hour', 'weekday' => 'backup_schedule_weekday', 'kind' => 'backup_schedule_kind', 'autoCleanup' => 'backup_schedule_cleanup'];
	/**
	 * 0.92.3: Einstellungen und Stammdaten. Sie entstehen in jeder neuen Installation von selbst (Standardpreisliste,
	 * Wertelisten, Terminarten, Länderprofile, Vorlagen …) oder über Ersteinrichtung und Einrichtungspaket. Sie stehen
	 * einer Wiederherstellung nicht entgegen: Enthält die Sicherung die Tabelle, ersetzt ihr Stand den des Ziels. Vorher
	 * legt die App einen App-Snapshot des Zielstands ab. Früher galten nur Ablaufvorlagen, Auftragsformulare, Marker und
	 * Dokumentarten als „mitgeliefert“ – schon die Standardpreisliste einer frischen Installation sperrte jeden Restore.
	 */
	private const REPLACEABLE_TABLES = [
		'bestatter_choice_lists','bestatter_choice_items',
		'bestatter_article_areas','bestatter_article_groups','bestatter_articles','bestatter_price_lists','bestatter_price_list_items','bestatter_boms','bestatter_bom_items','bestatter_burial_variant_rules','bestatter_surcharge_rules',
		'bestatter_process_templates','bestatter_process_steps',
		'bestatter_branches','bestatter_branch_logos','bestatter_document_templates','bestatter_dereg_templates','bestatter_invoice_settings','bestatter_invoice_sequences',
		'bestatter_assistant_rules','bestatter_schedule_types','bestatter_resources','bestatter_country_profiles',
		'bestatter_order_forms','bestatter_labels','bestatter_label_values','bestatter_document_kinds',
	];
	/** 0.92.5: von Nextcloud verwaltete App-Einstellungen – werden beim Restore nicht übernommen. */
	private const NEXTCLOUD_APP_KEYS = ['installed_version', 'enabled', 'types', 'ocsid', 'levels'];
	/** 0.92.3: verständliche Namen der Falldaten-Tabellen für die Meldung „Ziel nicht leer“. */
	private const TABLE_LABELS = [
		'bestatter_cases' => 'Fälle, Aufträge und Vorsorgen', 'bestatter_records' => 'Aufgaben, Termine und Fallangaben', 'bestatter_process_runs' => 'Ablaufschritte',
		'bestatter_action_runs' => 'ausgeführte Ablaufaktionen', 'bestatter_mail_outbox' => 'E-Mail-Entwürfe', 'bestatter_dereg_mail_outbox' => 'Abmeldungs-E-Mails',
		'bestatter_case_services' => 'Leistungen in Fällen', 'bestatter_commercial_docs' => 'Kostenvoranschläge und Aufträge', 'bestatter_invoices' => 'Rechnungen',
		'bestatter_invoice_items' => 'Rechnungspositionen', 'bestatter_audit_log' => 'Protokolleinträge zu Fällen', 'bestatter_incoming_invoices' => 'Eingangsrechnungen',
		'bestatter_incoming_items' => 'Positionen von Eingangsrechnungen', 'bestatter_schedule_history' => 'Terminänderungen', 'bestatter_capture_imports' => 'Schnellerfassungen',
		'bestatter_external_documents' => 'Belege aus Paperless', 'bestatter_integration_jobs' => 'Aufträge an Kalender/Paperless', 'bestatter_order_form_entries' => 'ausgefüllte Auftragsformulare',
		'bestatter_side_orders' => 'Nebenaufträge', 'bestatter_record_assignees' => 'Zuständigkeiten', 'bestatter_case_labels' => 'Marker an Fällen',
		'bestatter_precare' => 'Vorsorgeverträge', 'bestatter_precare_funding' => 'Vorsorge-Finanzierungen', 'bestatter_debtors' => 'Debitoren',
		'bestatter_acct_exports' => 'Buchhaltungsexporte', 'bestatter_acct_export_items' => 'exportierte Belege',
	];
	/** 0.92.6: öffentlich – auch die Reparatur der Datei-Verweise (FileReferenceRepairService) geht alle App-Tabellen durch. */
	public const TABLES = [
		'bestatter_choice_lists','bestatter_choice_items',
		'bestatter_article_areas','bestatter_article_groups','bestatter_articles','bestatter_price_lists','bestatter_price_list_items','bestatter_boms','bestatter_bom_items','bestatter_burial_variant_rules','bestatter_surcharge_rules','bestatter_action_runs','bestatter_process_templates','bestatter_process_steps',
		'bestatter_branches','bestatter_branch_logos','bestatter_document_templates','bestatter_dereg_templates','bestatter_invoice_settings','bestatter_invoice_sequences',
		'bestatter_cases','bestatter_records','bestatter_process_runs','bestatter_mail_outbox','bestatter_dereg_mail_outbox','bestatter_case_services','bestatter_commercial_docs','bestatter_invoices','bestatter_invoice_items',
		'bestatter_audit_log','bestatter_assistant_rules','bestatter_incoming_invoices','bestatter_incoming_items',
		'bestatter_schedule_types','bestatter_resources','bestatter_schedule_history','bestatter_country_profiles',
		'bestatter_capture_imports','bestatter_external_documents','bestatter_integration_jobs',
		'bestatter_order_forms','bestatter_order_form_entries',
		// 0.75.1: fehlten bisher – ohne sie verlor ein Restore alle Nebenaufträge und die Sichtbarkeit zugewiesener Aufgaben/Termine.
		'bestatter_side_orders','bestatter_record_assignees',
		// 0.76.0: Marker (Definitionen vor den Zuordnungen, damit ein Restore in Reihenfolge einspielt)
		'bestatter_labels','bestatter_label_values','bestatter_case_labels',
		// 0.80.0: Dokumentarten (mitgelieferte entstehen beim ersten Aufruf; vor einem Restore geleert)
		'bestatter_document_kinds',
		// 0.89.7: Vorsorge (Vertragsstand und Finanzierungen)
		'bestatter_precare','bestatter_precare_funding',
		// 0.90.0: Buchhaltungsexport (Debitoren, Exportprotokoll mit Datei, Exportstatus je Beleg)
		'bestatter_debtors','bestatter_acct_exports','bestatter_acct_export_items',
	];

	public function __construct(
		private IDBConnection $db,
		private IConfig $config,
		private AuditService $audit,
		private IRootFolder $rootFolder,
		private IGroupManager $groups,
		private IUserSession $userSession,
		private InstallationConfigService $installationConfig,
		private CaseStorageService $storage,
	) {
	}

	public function create(?string $target = null): array {
		$target = $target ?: $this->nextManagedPath();
		$tables = [];
		foreach (self::TABLES as $table) {
			$tables[$table] = $this->rows($table);
		}
		$appConfig = [];
		foreach ($this->config->getAppKeys(Application::APP_ID) as $key) {
			$appConfig[$key] = $this->config->getAppValue(Application::APP_ID, $key, '');
		}
		$payload = ['format' => 'bestatter-backup/1','appVersion' => Application::VERSION,'createdAt' => date(DATE_ATOM),'tables' => $tables,'appConfig' => $appConfig];
		$payloadJson = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
		$envelope = ['sha256' => hash('sha256', $payloadJson),'payload' => $payload];
		$json = json_encode($envelope, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . PHP_EOL;
		$directory = dirname($target);
		if (!is_dir($directory) || !is_writable($directory)) {
			throw new \RuntimeException('Das Sicherungsverzeichnis ist nicht beschreibbar: ' . $directory);
		}
		$temp = $target . '.tmp';
		if (file_put_contents($temp, $json, LOCK_EX) === false || !rename($temp, $target)) {
			throw new \RuntimeException('Der App-Datensnapshot konnte nicht geschrieben werden.');
		}
		file_put_contents($target . '.sha256', hash_file('sha256', $target) . '  ' . basename($target) . PHP_EOL, LOCK_EX);
		$this->audit->logSystem('BACKUP', 'CREATED', ['path' => $target,'sha256' => $envelope['sha256'],'tables' => array_map('count', $tables)]);
		return ['path' => $target,'checksumFile' => $target . '.sha256','payloadSha256' => $envelope['sha256'],'tables' => array_map('count', $tables),'scope' => 'App-Datenbank und App-Konfiguration; Dateien, Datenbankserver und Nextcloud-Konfiguration separat sichern'];
	}

	/** Erstellt ein portables Fachpaket aus Datenbanksnapshot und logischen Nextcloud-Dateien. */
	public function createPackage(): array {
		if (!class_exists(\ZipArchive::class)) {
			throw new \RuntimeException('Die PHP-Erweiterung ZipArchive ist für Sicherungspakete erforderlich.');
		}
		$target = $this->nextManagedPath('package', 'zip');
		$snapshotPath = preg_replace('/\.zip$/', '.snapshot.json', $target);
		$snapshot = $this->create($snapshotPath);
		$zip = new \ZipArchive();
		if ($zip->open($target, \ZipArchive::CREATE | \ZipArchive::EXCL) !== true) {
			throw new \RuntimeException('Das Sicherungspaket konnte nicht angelegt werden.');
		}
		$manifest = [
			'format' => 'bestatter-package/1', 'appVersion' => Application::VERSION, 'createdAt' => date(DATE_ATOM),
			'database' => ['path' => 'snapshot.json', 'sha256' => hash_file('sha256', $snapshotPath)],
			'files' => [], 'errors' => [],
		];
		try {
			$zip->addFile($snapshotPath, 'snapshot.json');
			$seenRoots = [];
			foreach ($this->backupRoots() as $root) {
				try {
					$userFolder = $this->rootFolder->getUserFolder($root['uid']);
					$folder = $this->existingPath($userFolder, $root['path']);
					if ($folder === null) {
						continue;
					}
					$rootId = (string)$folder->getId();
					if (isset($seenRoots[$rootId])) {
						continue;
					}
					$seenRoots[$rootId] = true;
					$this->addFolderToPackage($zip, $folder, 'files/' . $this->safeSegment($root['uid']) . '/' . trim($root['path'], '/'), $manifest);
				} catch (\Throwable $error) {
					$manifest['errors'][] = ['root' => $root['uid'] . '/' . $root['path'], 'message' => $error->getMessage()];
				}
			}
			$manifest['status'] = $manifest['errors'] === [] ? 'OK' : 'WARN';
			$manifest['fileCount'] = count($manifest['files']);
			$manifest['totalBytes'] = array_sum(array_column($manifest['files'], 'size'));
			$zip->addFromString('manifest.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . PHP_EOL);
			if (!$zip->close()) {
				throw new \RuntimeException('Das Sicherungspaket konnte nicht abgeschlossen werden.');
			}
		} catch (\Throwable $error) {
			$zip->close();
			@unlink($target);
			throw $error;
		} finally {
			@unlink($snapshotPath);
			@unlink($snapshotPath . '.sha256');
		}
		$checksum = hash_file('sha256', $target);
		file_put_contents($target . '.sha256', $checksum . '  ' . basename($target) . PHP_EOL, LOCK_EX);
		$this->audit->logSystem('BACKUP_PACKAGE', 'CREATED', ['path' => $target, 'sha256' => $checksum, 'status' => $manifest['status'], 'files' => $manifest['fileCount'], 'bytes' => $manifest['totalBytes']]);
		return ['path' => $target, 'checksumFile' => $target . '.sha256', 'sha256' => $checksum, 'status' => $manifest['status'], 'fileCount' => $manifest['fileCount'], 'totalBytes' => $manifest['totalBytes'], 'errors' => $manifest['errors'], 'scope' => 'App-Datenbank, App-Konfiguration, Fallakten, Dokumentvorlagen und Artikelbilder'];
	}

	/** @return array{directory:string,scope:string,targetEmpty:bool,items:list<array<string,mixed>>} */
	public function managedSnapshots(): array {
		$directory = $this->managedDirectory();
		$paths = [];
		foreach ($this->managedDirectories() as $candidate) {
			$paths = [...$paths, ...(glob($candidate . '/bestatter-backup-*.json') ?: []), ...(glob($candidate . '/bestatter-package-*.zip') ?: [])];
		}
		$paths = array_values(array_unique($paths));
		usort($paths, static fn (string $left, string $right): int => (filemtime($right) ?: 0) <=> (filemtime($left) ?: 0));
		$settings = $this->settings();
		$items = [];
		foreach (array_slice($paths, 0, 100) as $path) {
			$name = basename($path);
			if (!$this->isManagedName($name)) {
				continue;
			}
			$isPackage = str_ends_with($name, '.zip');
			$retentionDays = $isPackage ? $settings['packageRetentionDays'] : $settings['snapshotRetentionDays'];
			$ageDays = max(0, (int)floor((time() - (filemtime($path) ?: time())) / 86400));
			$item = [
				'name' => $name,
				'path' => $path,
				'location' => dirname($path) === $directory ? 'ACTIVE' : 'LEGACY',
				'size' => filesize($path) ?: 0,
				'modifiedAt' => date(DATE_ATOM, filemtime($path) ?: time()),
				'checksumFilePresent' => is_file($path . '.sha256'),
				'ageDays' => $ageDays,
				'expired' => $retentionDays > 0 && $ageDays >= $retentionDays,
			];
			try {
				$inspection = str_ends_with($name, '.zip') ? $this->inspectPackage($path, false) : $this->inspect($path, false);
				$item += [
					'valid' => true,
					'kind' => str_ends_with($name, '.zip') ? 'PACKAGE' : 'SNAPSHOT',
					'appVersion' => (string)$inspection['appVersion'],
					'createdAt' => (string)$inspection['createdAt'],
					'payloadSha256' => (string)($inspection['payloadSha256'] ?? $inspection['sha256'] ?? ''),
					'tables' => $inspection['tables'] ?? [],
					'fileCount' => (int)($inspection['fileCount'] ?? 0),
					'totalBytes' => (int)($inspection['totalBytes'] ?? 0),
					'packageStatus' => (string)($inspection['status'] ?? 'OK'),
				];
			} catch (\Throwable $error) {
				$item += ['valid' => false, 'error' => $error->getMessage()];
			}
			$items[] = $item;
		}
		// 0.78.0: Die neuesten gültigen Pakete sind geschützt und zählen nicht als abgelaufen (Liste ist nach Datum absteigend sortiert).
		$keep = $settings['keepPackages'];
		foreach ($items as $index => $item) {
			if (($item['kind'] ?? '') !== 'PACKAGE' || !$item['valid'] || ($item['packageStatus'] ?? 'WARN') !== 'OK' || $keep <= 0) {
				continue;
			}
			$items[$index]['protected'] = true;
			$items[$index]['expired'] = false;
			$keep--;
		}
		return [
			'directory' => $directory,
			'legacyDirectory' => $this->dataDirectory(),
			'settings' => $settings,
			'scope' => 'JSON-Snapshot: App-Datenbank und App-Konfiguration. ZIP-Fachpaket: zusätzlich Fallakten, Dokumentvorlagen und Artikelbilder.',
			'targetEmpty' => $this->targetEmpty(),
			'items' => $items,
			'schedule' => $this->scheduleStatus(),
		];
	}

	public function settings(): array {
		return [
			'directory' => $this->config->getAppValue(Application::APP_ID, 'backup_directory', self::DEFAULT_DIRECTORY),
			'snapshotRetentionDays' => max(0, (int)$this->config->getAppValue(Application::APP_ID, 'backup_snapshot_retention_days', (string)self::DEFAULT_SNAPSHOT_RETENTION_DAYS)),
			'packageRetentionDays' => max(0, (int)$this->config->getAppValue(Application::APP_ID, 'backup_package_retention_days', (string)self::DEFAULT_PACKAGE_RETENTION_DAYS)),
			'keepPackages' => max(1, (int)$this->config->getAppValue(Application::APP_ID, 'backup_keep_packages', (string)self::DEFAULT_KEEP_PACKAGES)),
			'schedule' => $this->schedule(),
		];
	}

	/** @return array{frequency:string,hour:int,weekday:int,kind:string,autoCleanup:bool} */
	public function schedule(): array {
		$stored = [];
		foreach (self::SCHEDULE_KEYS as $key => $configKey) {
			$value = $this->config->getAppValue(Application::APP_ID, $configKey, '');
			if ($value !== '') {
				$stored[$key] = $value;
			}
		}
		try {
			return BackupSchedule::normalize($stored);
		} catch (\InvalidArgumentException) {
			return BackupSchedule::DEFAULTS;
		}
	}

	public function saveSettings(array $input): array {
		// 0.78.0: Fehlende Angaben behalten den gespeicherten Wert (der Zeitplan wird getrennt von der Ablage gespeichert).
		$current = $this->settings();
		$schedule = BackupSchedule::normalize(is_array($input['schedule'] ?? null) ? $input['schedule'] : [], $current['schedule']);
		$directory = trim(str_replace('\\', '/', (string)($input['directory'] ?? $current['directory'])), '/');
		if ($directory === '') {
			throw new \InvalidArgumentException('Der Sicherungsunterordner darf nicht leer sein.');
		}
		foreach (explode('/', $directory) as $segment) {
			if ($segment === '' || $segment === '.' || $segment === '..' || preg_match('/[\x00-\x1F\x7F]/u', $segment)) {
				throw new \InvalidArgumentException('Der Sicherungsunterordner enthält einen ungültigen Pfadbestandteil.');
			}
		}
		$snapshotDays = max(0, min(3650, (int)($input['snapshotRetentionDays'] ?? $current['snapshotRetentionDays'])));
		$packageDays = max(0, min(3650, (int)($input['packageRetentionDays'] ?? $current['packageRetentionDays'])));
		$keepPackages = max(1, min(100, (int)($input['keepPackages'] ?? $current['keepPackages'])));
		$this->config->setAppValue(Application::APP_ID, 'backup_directory', $directory);
		$this->config->setAppValue(Application::APP_ID, 'backup_snapshot_retention_days', (string)$snapshotDays);
		$this->config->setAppValue(Application::APP_ID, 'backup_package_retention_days', (string)$packageDays);
		$this->config->setAppValue(Application::APP_ID, 'backup_keep_packages', (string)$keepPackages);
		foreach (self::SCHEDULE_KEYS as $key => $configKey) {
			$this->config->setAppValue(Application::APP_ID, $configKey, is_bool($schedule[$key]) ? ($schedule[$key] ? '1' : '0') : (string)$schedule[$key]);
		}
		if (BackupSchedule::timingChanged($current['schedule'], $schedule)) {
			$this->config->setAppValue(Application::APP_ID, 'backup_schedule_since', date(DATE_ATOM));
		}
		$this->managedDirectory();
		$this->audit->logSystem('BACKUP_SETTINGS', 'UPDATED', ['directory' => $directory, 'snapshotRetentionDays' => $snapshotDays, 'packageRetentionDays' => $packageDays, 'keepPackages' => $keepPackages, 'schedule' => $schedule]);
		return $this->settings();
	}

	public function deleteManaged(string $name): array {
		$path = $this->managedPath($name);
		if (str_ends_with($name, '.zip')) {
			$validTarget = false;
			try {
				$validTarget = ($this->inspectPackage($path, false)['status'] ?? 'WARN') === 'OK';
			} catch (\Throwable) {
			}
			if ($validTarget && $this->validPackageCount() <= 1) {
				throw new \RuntimeException('Das letzte gültige vollständige Sicherungspaket darf nicht gelöscht werden. Erstellen Sie zuerst ein neues Paket.');
			}
		}
		$size = filesize($path) ?: 0;
		if (!unlink($path)) {
			throw new \RuntimeException('Die Sicherungsdatei konnte nicht gelöscht werden.');
		}
		$checksumDeleted = !is_file($path . '.sha256') || unlink($path . '.sha256');
		$this->audit->logSystem('BACKUP', 'DELETED', ['name' => $name, 'size' => $size, 'checksumDeleted' => $checksumDeleted]);
		return ['deleted' => true, 'name' => $name, 'checksumDeleted' => $checksumDeleted];
	}

	/**
	 * 0.78.0 – Zustand der automatischen Sicherung für Oberfläche und Systemprüfung.
	 * @return array<string,mixed>
	 */
	public function scheduleStatus(?\DateTimeImmutable $now = null): array {
		$now = ($now ?? new \DateTimeImmutable('now'))->setTimezone($this->timezone());
		$schedule = $this->schedule();
		$last = json_decode($this->config->getAppValue(Application::APP_ID, 'backup_schedule_last_result', ''), true);
		$lastSuccess = $this->configTime('backup_schedule_last_success');
		$since = $this->configTime('backup_schedule_since');
		$next = BackupSchedule::nextSlot($schedule, $now);
		$newest = $this->newestBackup();
		return [
			'settings' => $schedule,
			'description' => BackupSchedule::describe($schedule),
			'timezone' => $this->timezone()->getName(),
			'nextRun' => $next?->format(DATE_ATOM),
			'lastResult' => is_array($last) ? $last : null,
			'lastSuccessAt' => $lastSuccess?->format(DATE_ATOM),
			'overdue' => BackupSchedule::overdue($schedule, $now, $lastSuccess, $since),
			'cronMode' => $this->config->getAppValue('core', 'backgroundjobs_mode', 'ajax'),
			'newestBackupAt' => $newest !== null ? date(DATE_ATOM, $newest['mtime']) : null,
			'newestBackupKind' => $newest['kind'] ?? null,
		];
	}

	/**
	 * 0.78.0 – Vom Hintergrundjob aufgerufen: legt die geplante Sicherung an, wenn sie fällig ist (oder mit $force sofort),
	 * und räumt danach abgelaufene Sicherungen auf. Fehler werden als Ergebnis gespeichert, nicht geworfen.
	 * @return array<string,mixed>|null null, wenn nichts fällig war
	 */
	public function runScheduled(bool $force = false, ?\DateTimeImmutable $now = null): ?array {
		$now = ($now ?? new \DateTimeImmutable('now'))->setTimezone($this->timezone());
		$schedule = $this->schedule();
		if (!$force && !BackupSchedule::isDue($schedule, $now, $this->configTime('backup_schedule_last_attempt'), $this->configTime('backup_schedule_since'))) {
			return null;
		}
		// Der Versuch wird vor dem Start vermerkt: Bricht PHP ab (Speicher, Zeitlimit), läuft der Job nicht alle 15 Minuten erneut an.
		$this->config->setAppValue(Application::APP_ID, 'backup_schedule_last_attempt', $now->format(DATE_ATOM));
		$this->storeScheduleResult(['status' => 'RUNNING', 'startedAt' => $now->format(DATE_ATOM), 'kind' => $schedule['kind'], 'manual' => $force]);
		$result = ['status' => 'OK', 'startedAt' => $now->format(DATE_ATOM), 'kind' => $schedule['kind'], 'manual' => $force, 'file' => '', 'message' => '', 'deleted' => [], 'skipped' => []];
		try {
			$this->assertFreeSpace($schedule['kind']);
			$backup = $schedule['kind'] === 'SNAPSHOT' ? $this->create() : $this->createPackage();
			$result['file'] = basename((string)$backup['path']);
			$result['size'] = is_file((string)$backup['path']) ? (filesize((string)$backup['path']) ?: 0) : 0;
			if (($backup['status'] ?? 'OK') === 'WARN') {
				$result['status'] = 'WARN';
				$result['message'] = 'Sicherungspaket unvollständig: ' . count((array)($backup['errors'] ?? [])) . ' Datei(en) oder Ordner konnten nicht gelesen werden.';
			} else {
				$this->config->setAppValue(Application::APP_ID, 'backup_schedule_last_success', (new \DateTimeImmutable('now'))->format(DATE_ATOM));
			}
			if ($schedule['autoCleanup']) {
				$cleanup = $this->deleteExpired();
				$result['deleted'] = array_values(array_map(static fn (array $entry): string => (string)$entry['name'], $cleanup['deleted']));
				$result['skipped'] = $cleanup['skipped'];
			}
		} catch (\Throwable $error) {
			$result['status'] = 'ERROR';
			$result['message'] = $error->getMessage();
		}
		$result['finishedAt'] = (new \DateTimeImmutable('now'))->setTimezone($this->timezone())->format(DATE_ATOM);
		$this->storeScheduleResult($result);
		$this->audit->logSystem('BACKUP_SCHEDULE', $result['status'] === 'ERROR' ? 'FAILED' : 'COMPLETED', ['file' => $result['file'], 'status' => $result['status'], 'message' => $result['message'], 'deleted' => $result['deleted']]);
		return $result;
	}

	public function deleteExpired(): array {
		$deleted = [];
		$skipped = [];
		foreach ($this->managedSnapshots()['items'] as $item) {
			if (!($item['expired'] ?? false)) {
				continue;
			}
			try {
				$deleted[] = $this->deleteManaged((string)$item['name']);
			} catch (\Throwable $error) {
				$skipped[] = ['name' => $item['name'], 'message' => $error->getMessage()];
			}
		}
		return ['deleted' => $deleted, 'skipped' => $skipped, 'remaining' => $this->managedSnapshots()['items']];
	}

	/** @return array<string,mixed> */
	public function inspectManaged(string $name): array {
		$path = $this->managedPath($name);
		$inspection = str_ends_with($name, '.zip') ? $this->inspectPackage($path) : $this->inspect($path);
		unset($inspection['payload']);
		return $inspection;
	}

	/** 0.92.6: Pfad einer Sicherung aus der Sicherungsverwaltung (für den Einzelfall-Restore über die Oberfläche). */
	public function managedFilePath(string $name): string {
		return $this->managedPath($name);
	}

	public function readManaged(string $name): string {
		$path = $this->managedPath($name);
		str_ends_with($name, '.zip') ? $this->inspectPackage($path) : $this->inspect($path);
		$content = file_get_contents($path);
		if ($content === false) {
			throw new \RuntimeException('Die Sicherungsdatei konnte nicht gelesen werden.');
		}
		return $content;
	}

	/** @return array<string,mixed> */
	public function inspectPackage(string $path, bool $includeTargetState = true): array {
		if (!is_file($path) || !is_readable($path)) {
			throw new \InvalidArgumentException('Das Sicherungspaket ist nicht lesbar.');
		}
		$zip = new \ZipArchive();
		if ($zip->open($path) !== true) {
			throw new \InvalidArgumentException('Das Sicherungspaket ist kein lesbares ZIP-Archiv.');
		}
		try {
			$manifestJson = $zip->getFromName('manifest.json');
			$snapshotJson = $zip->getFromName('snapshot.json');
			if ($manifestJson === false || $snapshotJson === false) {
				throw new \InvalidArgumentException('Manifest oder Datenbanksnapshot fehlt im Sicherungspaket.');
			}
			$manifest = json_decode($manifestJson, true, 512, JSON_THROW_ON_ERROR);
			if (($manifest['format'] ?? '') !== 'bestatter-package/1') {
				throw new \InvalidArgumentException('Das Sicherungspaketformat wird nicht unterstützt.');
			}
			if (!hash_equals((string)($manifest['database']['sha256'] ?? ''), hash('sha256', $snapshotJson))) {
				throw new \RuntimeException('Der eingebettete Datenbanksnapshot wurde verändert.');
			}
			foreach ((array)($manifest['files'] ?? []) as $entry) {
				$stream = $zip->getStream((string)$entry['archivePath']);
				if (!is_resource($stream)) {
					throw new \RuntimeException('Eine gesicherte Datei fehlt: ' . (string)$entry['archivePath']);
				}
				$context = hash_init('sha256');
				hash_update_stream($context, $stream);
				fclose($stream);
				if (!hash_equals((string)$entry['sha256'], hash_final($context))) {
					throw new \RuntimeException('Prüfsummenfehler bei ' . (string)$entry['archivePath']);
				}
			}
			$snapshotEnvelope = json_decode($snapshotJson, true, 512, JSON_THROW_ON_ERROR);
			$tables = [];
			foreach ((array)($snapshotEnvelope['payload']['tables'] ?? []) as $table => $rows) {
				$tables[$table] = is_array($rows) ? count($rows) : 0;
			}
			return ['valid' => true, 'format' => $manifest['format'], 'appVersion' => $manifest['appVersion'] ?? '', 'createdAt' => $manifest['createdAt'] ?? '', 'sha256' => hash_file('sha256', $path), 'status' => $manifest['status'] ?? 'OK', 'fileCount' => count((array)($manifest['files'] ?? [])), 'totalBytes' => (int)($manifest['totalBytes'] ?? 0), 'errors' => (array)($manifest['errors'] ?? []), 'tables' => $tables] + $this->targetState($includeTargetState) + ['manifest' => $manifest];
		} finally {
			$zip->close();
		}
	}

	public function inspect(string $path, bool $includeTargetState = true): array {
		if (!is_file($path) || !is_readable($path)) {
			throw new \InvalidArgumentException('Die Sicherungsdatei ist nicht lesbar.');
		}
		$envelope = json_decode((string)file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
		$payload = $envelope['payload'] ?? null;
		if (!is_array($payload) || ($payload['format'] ?? '') !== 'bestatter-backup/1') {
			throw new \InvalidArgumentException('Das Sicherungsformat wird nicht unterstützt.');
		}
		$actual = hash('sha256', json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
		if (!hash_equals((string)($envelope['sha256'] ?? ''), $actual)) {
			throw new \RuntimeException('Die Sicherungsdatei ist beschädigt oder wurde verändert.');
		}
		$counts = [];
		foreach (($payload['tables'] ?? []) as $table => $rows) {
			$counts[$table] = is_array($rows)?count($rows):0;
		}
		return ['valid' => true,'format' => $payload['format'],'appVersion' => $payload['appVersion'] ?? '','createdAt' => $payload['createdAt'] ?? '','payloadSha256' => $actual,'tables' => $counts] + $this->targetState($includeTargetState) + ['payload' => $payload];
	}

	/**
	 * 0.92.6: $fileMaps enthält die neuen Datei-IDs der wiederhergestellten Dateien (aus restorePackage) – je alter ID laut
	 * Manifest, je Pfad und je „Fallnummer|Pfad im Fallordner“.
	 *
	 * @param array{ids?:array<int,int>,paths?:array<string,int>,cases?:array<string,int>} $fileMaps
	 */
	public function restore(string $path, array $fileMaps = []): array {
		$inspection = $this->inspect($path);
		if (!$inspection['targetEmpty']) {
			throw new \RuntimeException($this->conflictMessage($inspection['targetConflicts']));
		}
		$payload = $inspection['payload'];
		$inserted = [];
		// 0.92.3: Einstellungen und Stammdaten des Ziels (Auslieferungsstand, Ersteinrichtung, Einrichtungspaket) und
		// Protokolleinträge ohne Fallbezug werden durch die Sicherung ersetzt – vorher als App-Snapshot abgelegt.
		$replace = array_values(array_filter([...self::REPLACEABLE_TABLES, 'bestatter_audit_log'], static fn (string $table): bool => array_key_exists($table, $payload['tables'] ?? [])));
		$replacedCounts = array_intersect_key($inspection['targetReplaces'], array_flip($replace));
		$preRestoreSnapshot = $replacedCounts === [] ? null : (string)$this->create()['path'];
		$this->db->beginTransaction();
		try {
			foreach ($replace as $table) {
				$d = $this->db->getQueryBuilder();
				$d->delete($table);
				if ($table === 'bestatter_audit_log') {
					// Protokoll zu Fällen gibt es im Ziel nicht (sonst wäre es oben abgebrochen); nur Einträge ohne Fallbezug.
					$d->where($this->withoutCase($d));
				}
				$d->executeStatement();
			}
			$caseNumbers = [];
			foreach ((array)($payload['tables']['bestatter_cases'] ?? []) as $case) {
				if (is_array($case)) {
					$caseNumbers[(int)($case['id'] ?? 0)] = (string)($case['case_number'] ?? '');
				}
			}
			$referencesUpdated = 0;
			foreach (self::TABLES as $table) {
				$rows = $payload['tables'][$table] ?? [];
				$inserted[$table] = 0;
				foreach ($rows as $row) {
					// 0.92.6: Datei-Verweise auf die neu angelegten Dateien umschreiben. Das Protokoll bleibt, wie es war.
					if ($fileMaps !== [] && $table !== 'bestatter_audit_log' && is_array($row)) {
						$row = FileReferences::rewriteRow($row, $this->fileResolver($fileMaps, $caseNumbers[(int)($row['case_id'] ?? 0)] ?? ''), $referencesUpdated);
					}
					$q = $this->db->getQueryBuilder();
					$values = [];
					foreach ($row as $column => $value) {
						$values[$column] = $q->createNamedParameter($value);
					}$q->insert($table)->values($values)->executeStatement();
					$inserted[$table]++;
				}
			}
			foreach (($payload['appConfig'] ?? []) as $key => $value) {
				// 0.92.5: Schlüssel, die Nextcloud selbst verwaltet (installierte Version, aktiv, App-Typen), bleiben am Ziel.
				// Sonst meldet Nextcloud nach dem Restore „requires upgrade“ (installed_version der Sicherung < Code).
				if (in_array((string)$key, self::NEXTCLOUD_APP_KEYS, true)) {
					continue;
				}
				$this->config->setAppValue(Application::APP_ID, (string)$key, (string)$value);
			}
			// 0.92.17: Sicherungen aus der Zeit vor dem Betriebsmodus stammen aus dem Produktivbetrieb – sonst würden
			// nach einem Restore in eine neu aufgebaute Installation (Testbetrieb) echte E-Mails umgeleitet.
			if (!array_key_exists(OperatingModeService::CONFIG_KEY, (array)($payload['appConfig'] ?? []))) {
				$this->config->setAppValue(Application::APP_ID, OperatingModeService::CONFIG_KEY, OperatingModeService::PRODUCTION);
			}
			$this->db->commit();
		} catch (\Throwable $error) {
			$this->db->rollBack();
			throw new \RuntimeException('Restore wurde vollständig zurückgerollt: ' . $error->getMessage(), 0, $error);
		}
		$this->audit->logSystem('RESTORE', 'COMPLETED', ['source' => $path,'sha256' => $inspection['payloadSha256'],'inserted' => $inserted,'replaced' => $replacedCounts,'preRestoreSnapshot' => $preRestoreSnapshot,'appVersionOfBackup' => (string)($payload['appVersion'] ?? ''),'fileReferencesUpdated' => $referencesUpdated]);
		return ['restored' => true,'source' => $path,'inserted' => $inserted,'replaced' => $replacedCounts,'preRestoreSnapshot' => $preRestoreSnapshot,'fileReferencesUpdated' => $referencesUpdated,'verification' => 'Anschließend occ maintenance:repair und bestatter:acceptance-check ausführen.'];
	}

	/**
	 * 0.92.6: Neue Datei-ID zu einem Verweis: über die alte ID laut Manifest (Pakete ab 0.92.6), sonst über den Pfad –
	 * vollständig oder, bei Zeilen eines Falls, relativ zu dessen Fallordner.
	 * @param array{ids?:array<int,int>,paths?:array<string,int>,cases?:array<string,int>} $maps
	 * @return callable(int, ?string): ?int
	 */
	private function fileResolver(array $maps, string $caseNumber): callable {
		return static function (int $old, ?string $path) use ($maps, $caseNumber): ?int {
			if (isset($maps['ids'][$old])) {
				return $maps['ids'][$old];
			}
			if ($path === null) {
				return null;
			}
			$path = FileReferences::normalizePath($path);
			return $maps['paths'][$path] ?? ($caseNumber !== '' ? ($maps['cases'][$caseNumber . '|' . $path] ?? null) : null);
		};
	}

	/**
	 * 0.92.6: Fallnummer und Pfad im Fallordner zu einer Datei des Pakets (…/<Jahr>/<Fallnummer>/<Rest>).
	 * @param array<string,true> $caseNumbers
	 * @return array{0:string,1:string}|null
	 */
	private function caseFileKey(string $relative, array $caseNumbers): ?array {
		$segments = explode('/', FileReferences::normalizePath($relative));
		for ($i = 1; $i < count($segments) - 1; $i++) {
			if (isset($caseNumbers[$segments[$i]]) && preg_match('/^\d{4}$/', $segments[$i - 1]) === 1) {
				return [$segments[$i], implode('/', array_slice($segments, $i + 1))];
			}
		}
		return null;
	}

	/** Restauriert ein geprüftes Fachpaket ausschließlich in leere App-Tabellen und ohne Dateikollisionen. */
	public function restorePackage(string $path): array {
		$inspection = $this->inspectPackage($path);
		if (!$inspection['targetEmpty']) {
			throw new \RuntimeException($this->conflictMessage($inspection['targetConflicts']));
		}
		if (($inspection['status'] ?? 'WARN') !== 'OK' || ($inspection['errors'] ?? []) !== []) {
			throw new \RuntimeException('Restore abgebrochen: Das Sicherungspaket wurde nicht vollständig erstellt.');
		}
		$zip = new \ZipArchive();
		if ($zip->open($path) !== true) {
			throw new \RuntimeException('Das Sicherungspaket konnte nicht geöffnet werden.');
		}
		$manifest = $inspection['manifest'];
		$targets = [];
		$identical = 0;
		// 0.92.6: neue Datei-IDs für die Verweise in den Falldaten (siehe restore()).
		$fileMaps = ['ids' => [], 'paths' => [], 'cases' => []];
		$caseNumbers = $this->packageCaseNumbers($zip);
		$remember = function (array $entry, int $newId) use (&$fileMaps, $caseNumbers): void {
			if (is_numeric($entry['fileId'] ?? null)) {
				$fileMaps['ids'][(int)$entry['fileId']] = $newId;
			}
			$relative = FileReferences::normalizePath((string)$entry['relativePath']);
			$fileMaps['paths'][$relative] = $newId;
			$caseKey = $this->caseFileKey($relative, $caseNumbers);
			if ($caseKey !== null && $caseKey[1] !== '') {
				$fileMaps['cases'][$caseKey[0] . '|' . $caseKey[1]] = $newId;
			}
		};
		try {
			foreach ((array)$manifest['files'] as $entry) {
				$uid = $this->safeSegment((string)$entry['ownerUid']);
				$relative = trim((string)$entry['relativePath'], '/');
				$segments = array_values(array_filter(explode('/', $relative), static fn (string $value): bool => $value !== ''));
				foreach ($segments as $segment) {
					$this->safeSegment($segment);
				}
				if ($segments === []) {
					throw new \RuntimeException('Leerer Wiederherstellungspfad im Manifest.');
				}
				$fileName = array_pop($segments);
				$folder = $this->rootFolder->getUserFolder($uid);
				foreach ($segments as $segment) {
					$node = $folder->nodeExists($segment) ? $folder->get($segment) : $folder->newFolder($segment);
					if (!$node instanceof Folder) {
						throw new \RuntimeException('Wiederherstellungspfad kollidiert mit einer Datei: ' . $relative);
					} $folder = $node;
				}
				$replace = null;
				if ($folder->nodeExists($fileName)) {
					// 0.92.3: Gleiche Datei (z. B. mitgelieferte Dokumentvorlage) wird übersprungen; eine abweichende Vorlage
					// oder ein Artikelbild wird beiseitegelegt und durch die gesicherte ersetzt. In Fallakten bleibt es beim Abbruch.
					$existing = $folder->get($fileName);
					if (!$existing instanceof File) {
						throw new \RuntimeException('Restore abgebrochen: Am Ziel liegt ein Ordner statt der Datei: ' . $uid . '/' . $relative);
					}
					if (hash_equals((string)$entry['sha256'], $this->nodeSha256($existing))) {
						$identical++;
						$remember($entry, (int)$existing->getId());
						continue;
					}
					if (!$this->isReplaceableFile($relative)) {
						throw new \RuntimeException('Restore abgebrochen: Zieldatei existiert bereits mit anderem Inhalt: ' . $uid . '/' . $relative);
					}
					$replace = $existing;
				}
				$targets[] = ['folder' => $folder, 'name' => $fileName, 'archivePath' => (string)$entry['archivePath'], 'replace' => $replace, 'entry' => $entry];
			}
			$created = [];
			$movedAside = [];
			try {
				foreach ($targets as $target) {
					$content = $zip->getFromName($target['archivePath']);
					if ($content === false) {
						throw new \RuntimeException('Datei fehlt im Paket: ' . $target['archivePath']);
					}
					if ($target['replace'] instanceof File) {
						$aside = $this->asideName($target['folder'], $target['name']);
						$movedAside[] = ['node' => $target['replace']->move($target['folder']->getPath() . '/' . $aside), 'path' => $target['folder']->getPath() . '/' . $target['name'], 'aside' => $aside];
					}
					$file = $target['folder']->newFile($target['name']);
					$file->putContent($content);
					$created[] = $file;
					$remember($target['entry'], (int)$file->getId());
				}
				$snapshot = $zip->getFromName('snapshot.json');
				if ($snapshot === false) {
					throw new \RuntimeException('Datenbanksnapshot fehlt im Paket.');
				}
				$temp = tempnam($this->managedDirectory(), 'bestatter-restore-');
				if ($temp === false) {
					throw new \RuntimeException('Temporäre Restore-Datei konnte nicht angelegt werden.');
				}
				try {
					file_put_contents($temp, $snapshot, LOCK_EX);
					$database = $this->restore($temp, $fileMaps);
				} finally {
					@unlink($temp);
				}
			} catch (\Throwable $error) {
				foreach (array_reverse($created) as $file) {
					try {
						$file->delete();
					} catch (\Throwable) {
					}
				}
				foreach (array_reverse($movedAside) as $moved) {
					try {
						$moved['node']->move($moved['path']);
					} catch (\Throwable) {
					}
				} throw $error;
			}
		} finally {
			$zip->close();
		}
		$asideNames = array_map(static fn (array $moved): string => (string)$moved['aside'], $movedAside);
		$this->audit->logSystem('BACKUP_PACKAGE', 'RESTORED', ['source' => $path, 'files' => count($targets), 'identical' => $identical, 'replacedFiles' => $asideNames]);
		return ['restored' => true, 'source' => $path, 'files' => count($targets), 'identicalFilesSkipped' => $identical, 'replacedFilesKeptAs' => $asideNames, 'database' => $database, 'verification' => 'Anschließend occ maintenance:repair und bestatter:acceptance-check ausführen.'];
	}

	/** @return array<string,true> Fallnummern im Datenbanksnapshot des Pakets */
	private function packageCaseNumbers(\ZipArchive $zip): array {
		$snapshot = json_decode((string)$zip->getFromName('snapshot.json'), true);
		$numbers = [];
		foreach ((array)($snapshot['payload']['tables']['bestatter_cases'] ?? []) as $case) {
			if (is_array($case) && trim((string)($case['case_number'] ?? '')) !== '') {
				$numbers[(string)$case['case_number']] = true;
			}
		}
		return $numbers;
	}

	/** 0.92.3: Dokumentvorlagen und Artikelbilder dürfen am Ziel schon liegen; die gesicherte Fassung ersetzt sie. */
	private function isReplaceableFile(string $relative): bool {
		foreach ([$this->installationConfig->templatesPath(), $this->installationConfig->articleImagesPath()] as $base) {
			$base = trim($base, '/');
			if ($base !== '' && str_starts_with($relative, $base . '/')) {
				return true;
			}
		}
		return false;
	}

	private function nodeSha256(File $file): string {
		$stream = $file->fopen('r');
		if (!is_resource($stream)) {
			return hash('sha256', (string)$file->getContent());
		}
		$context = hash_init('sha256');
		hash_update_stream($context, $stream);
		fclose($stream);
		return hash_final($context);
	}

	private function asideName(Folder $folder, string $name): string {
		$dot = strrpos($name, '.');
		$base = $dot === false || $dot === 0 ? $name : substr($name, 0, $dot);
		$extension = $dot === false || $dot === 0 ? '' : substr($name, $dot);
		$candidate = $base . ' (vor Wiederherstellung ' . date('Y-m-d His') . ')' . $extension;
		for ($i = 2; $folder->nodeExists($candidate); $i++) {
			$candidate = $base . ' (vor Wiederherstellung ' . date('Y-m-d His') . ' ' . $i . ')' . $extension;
		}
		return $candidate;
	}

	private function rows(string $table): array {
		$q = $this->db->getQueryBuilder();
		return $q->select('*')->from($table)->orderBy('id', 'ASC')->executeQuery()->fetchAllAssociative();
	}
	private function targetEmpty(): bool {
		return $this->targetConflicts() === [];
	}

	/**
	 * 0.92.3: Was eine Wiederherstellung sperrt – Falldaten und Protokoll zu Fällen – mit Anzahl.
	 *
	 * @return array<string,int>
	 */
	private function targetConflicts(): array {
		$conflicts = [];
		foreach (array_diff(self::TABLES, self::REPLACEABLE_TABLES) as $table) {
			$q = $this->db->getQueryBuilder();
			$q->select($q->func()->count('id', 'count'))->from($table);
			if ($table === 'bestatter_audit_log') {
				// 0.92.4: Systemeinträge (AuditService::logSystem) tragen case_id 0, nicht NULL.
				$q->where($q->expr()->gt('case_id', $q->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
			}
			$count = (int)$q->executeQuery()->fetchOne();
			if ($count > 0) {
				$conflicts[$table] = $count;
			}
		}
		return $conflicts;
	}

	/**
	 * 0.92.3: Was eine Wiederherstellung am Ziel ersetzt – Einstellungen, Stammdaten, Protokoll ohne Fallbezug.
	 *
	 * @return array<string,int>
	 */
	private function targetReplaceable(): array {
		$counts = [];
		foreach ([...self::REPLACEABLE_TABLES, 'bestatter_audit_log'] as $table) {
			$q = $this->db->getQueryBuilder();
			$q->select($q->func()->count('id', 'count'))->from($table);
			if ($table === 'bestatter_audit_log') {
				$q->where($this->withoutCase($q));
			}
			$count = (int)$q->executeQuery()->fetchOne();
			if ($count > 0) {
				$counts[$table] = $count;
			}
		}
		return $counts;
	}

	/** 0.92.4: Protokolleinträge ohne Fallbezug – case_id 0 (Systemeinträge) oder leer. */
	private function withoutCase(IQueryBuilder $q): ICompositeExpression {
		return $q->expr()->orX($q->expr()->isNull('case_id'), $q->expr()->eq('case_id', $q->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
	}

	/** @return array<string,mixed> */
	private function targetState(bool $include): array {
		if (!$include) {
			return ['targetEmpty' => null];
		}
		$conflicts = $this->targetConflicts();
		return ['targetEmpty' => $conflicts === [], 'targetConflicts' => $conflicts, 'targetReplaces' => $this->targetReplaceable()];
	}

	/** @param array<string,int> $conflicts */
	private function conflictMessage(array $conflicts): string {
		$parts = [];
		foreach ($conflicts as $table => $count) {
			$parts[] = $count . ' ' . (self::TABLE_LABELS[$table] ?? $table);
		}
		return 'Restore abgebrochen: Das Ziel enthält bereits Falldaten (' . implode(', ', $parts) . '). Eine Sicherung wird nur in eine Installation ohne Fälle, Aufgaben, Rechnungen und Protokoll zu Fällen eingespielt. '
			. 'Einstellungen, Stammdaten und ein eingespieltes Einrichtungspaket stören nicht – sie werden durch den Stand der Sicherung ersetzt.';
	}

	private function dataDirectory(): string {
		return rtrim((string)$this->config->getSystemValue('datadirectory', sys_get_temp_dir()), '/\\');
	}
	private function managedDirectory(): string {
		$relative = trim(str_replace('\\', '/', $this->settings()['directory']), '/');
		$directory = $this->dataDirectory() . '/' . $relative;
		if (!is_dir($directory) && !mkdir($directory, 0770, true) && !is_dir($directory)) {
			throw new \RuntimeException('Das Sicherungsverzeichnis konnte nicht angelegt werden: ' . $directory);
		}
		$resolvedData = realpath($this->dataDirectory());
		$resolvedDirectory = realpath($directory);
		if ($resolvedData === false || $resolvedDirectory === false || !str_starts_with($resolvedDirectory . DIRECTORY_SEPARATOR, $resolvedData . DIRECTORY_SEPARATOR)) {
			throw new \RuntimeException('Der Sicherungsordner muss innerhalb des Nextcloud-Datenverzeichnisses liegen.');
		}
		if (!is_writable($directory)) {
			throw new \RuntimeException('Das Sicherungsverzeichnis ist nicht beschreibbar: ' . $directory);
		}
		return $resolvedDirectory;
	}
	private function managedDirectories(): array {
		return array_values(array_unique([$this->managedDirectory(), $this->dataDirectory()]));
	}
	private function nextManagedPath(string $kind = 'backup', string $extension = 'json'): string {
		$base = $this->managedDirectory() . '/bestatter-' . $kind . '-' . date('Ymd-His');
		$path = $base . '.' . $extension;
		$suffix = 1;
		while (file_exists($path)) {
			$path = $base . '-' . $suffix . '.' . $extension;
			$suffix++;
		}
		return $path;
	}
	private function isManagedName(string $name): bool {
		return preg_match(self::MANAGED_FILE_PATTERN, $name) === 1;
	}
	private function managedPath(string $name): string {
		if (!$this->isManagedName($name)) {
			throw new \InvalidArgumentException('Ungültiger Sicherungsdateiname.');
		}
		foreach ($this->managedDirectories() as $directory) {
			$path = $directory . '/' . $name;
			if (is_file($path)) {
				return $path;
			}
		}
		throw new \InvalidArgumentException('Die Sicherungsdatei wurde nicht gefunden.');
	}
	private function validPackageCount(): int {
		$count = 0;
		foreach ($this->managedDirectories() as $directory) {
			foreach (glob($directory . '/bestatter-package-*.zip') ?: [] as $path) {
				try {
					if (($this->inspectPackage($path, false)['status'] ?? 'WARN') === 'OK') {
						$count++;
					}
				} catch (\Throwable) {
				}
			}
		}
		return $count;
	}
	/** Zeitzone für den Zeitplan: Nextcloud-Einstellung „default_timezone“, sonst Europe/Berlin. */
	private function timezone(): \DateTimeZone {
		try {
			return new \DateTimeZone((string)$this->config->getSystemValue('default_timezone', 'Europe/Berlin') ?: 'Europe/Berlin');
		} catch (\Throwable) {
			return new \DateTimeZone('Europe/Berlin');
		}
	}
	private function configTime(string $key): ?\DateTimeImmutable {
		$value = $this->config->getAppValue(Application::APP_ID, $key, '');
		if ($value === '') {
			return null;
		}
		try {
			return new \DateTimeImmutable($value);
		} catch (\Throwable) {
			return null;
		}
	}
	private function storeScheduleResult(array $result): void {
		$this->config->setAppValue(Application::APP_ID, 'backup_schedule_last_result', json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
	}
	/** @return array{path:string,mtime:int,kind:string,size:int}|null neueste Sicherung (ohne Prüfung, nur nach Datum) */
	private function newestBackup(): ?array {
		$newest = null;
		try {
			$directories = $this->managedDirectories();
		} catch (\Throwable) {
			return null;
		}
		foreach ($directories as $directory) {
			foreach ([...(glob($directory . '/bestatter-package-*.zip') ?: []), ...(glob($directory . '/bestatter-backup-*.json') ?: [])] as $path) {
				if (!$this->isManagedName(basename($path))) {
					continue;
				}
				$mtime = filemtime($path) ?: 0;
				if ($newest === null || $mtime > $newest['mtime']) {
					$newest = ['path' => $path, 'mtime' => $mtime, 'kind' => str_ends_with($path, '.zip') ? 'PACKAGE' : 'SNAPSHOT', 'size' => filesize($path) ?: 0];
				}
			}
		}
		return $newest;
	}
	/** Vor einer geplanten Sicherung: genug Platz für eine Sicherung in der Größe der letzten gleicher Art (plus 20 %)? */
	private function assertFreeSpace(string $kind): void {
		$directory = $this->managedDirectory();
		$pattern = $kind === 'SNAPSHOT' ? '/bestatter-backup-*.json' : '/bestatter-package-*.zip';
		$largest = 0;
		foreach (glob($directory . $pattern) ?: [] as $path) {
			$largest = max($largest, (int)(filesize($path) ?: 0));
		}
		$free = @disk_free_space($directory);
		if ($free === false || $largest === 0) {
			return;
		}
		$needed = (int)ceil($largest * 1.2);
		if ($free < $needed) {
			throw new \RuntimeException('Zu wenig freier Speicher im Sicherungsordner: ' . $this->megabytes((int)$free) . ' frei, voraussichtlich ' . $this->megabytes($needed) . ' nötig. Alte Sicherungen löschen oder Speicher erweitern.');
		}
	}
	private function megabytes(int $bytes): string {
		return number_format($bytes / 1048576, 0, ',', '.') . ' MB';
	}
	/** @return list<array{uid:string,path:string}> */
	private function backupRoots(): array {
		// 0.70.0: Bei zentraler Ablage wird nur das Ablagekonto gesichert; persönliche Altbestände sind nach der Migration Kopien.
		if ($this->storage->isCentral()) {
			// 0.89.7: Oberordner aller Vorgangsarten (Fälle, Aufträge, Vorsorgen).
			$paths = [...$this->installationConfig->allCasesPaths(), $this->installationConfig->templatesPath(), $this->installationConfig->articleImagesPath()];
			return array_map(fn (string $path): array => ['uid' => $this->installationConfig->storageAccount(), 'path' => trim($path, '/')], array_values(array_unique($paths)));
		}
		$uids = [];
		foreach (array_unique([...$this->installationConfig->adminGroups(), $this->installationConfig->memberGroup()]) as $groupName) {
			$group = $this->groups->get($groupName);
			if ($group !== null) {
				foreach ($group->getUsers() as $user) {
					$uids[$user->getUID()] = true;
				}
			}
		}
		$currentUid = $this->userSession->getUser()?->getUID();
		if ($currentUid !== null) {
			$uids[$currentUid] = true;
		}
		$paths = [...$this->installationConfig->allCasesPaths(), $this->installationConfig->templatesPath(), $this->installationConfig->storageRoot() . '/' . $this->installationConfig->articleImagesFolder()];
		$result = [];
		foreach (array_keys($uids) as $uid) {
			foreach (array_unique($paths) as $path) {
				$result[] = ['uid' => (string)$uid, 'path' => trim($path, '/')];
			}
		}
		return $result;
	}
	private function existingPath(Folder $base, string $relativePath): ?Folder {
		$folder = $base;
		foreach (explode('/', trim($relativePath, '/')) as $name) {
			if ($name === '' || !$folder->nodeExists($name)) {
				return null;
			} $node = $folder->get($name);
			if (!$node instanceof Folder) {
				return null;
			} $folder = $node;
		} return $folder;
	}
	private function addFolderToPackage(\ZipArchive $zip, Folder $folder, string $archiveRoot, array &$manifest): void {
		$zip->addEmptyDir($archiveRoot);
		foreach ($folder->getDirectoryListing() as $node) {
			$archivePath = trim($archiveRoot . '/' . $this->safeSegment($node->getName()), '/');
			if ($node instanceof Folder) {
				$this->addFolderToPackage($zip, $node, $archivePath, $manifest);
				continue;
			}
			if (!$node instanceof File) {
				continue;
			}
			try {
				$content = $node->getContent();
				if (!$zip->addFromString($archivePath, $content)) {
					throw new \RuntimeException('Datei konnte nicht in das ZIP geschrieben werden.');
				}
				// 0.92.6: fileId – Datei-ID zum Zeitpunkt der Sicherung. Der Einzelfall-Restore schreibt damit die Verweise in den
				// Falldaten auf die neu angelegten Dateien um (CaseRestoreService).
				$manifest['files'][] = ['archivePath' => $archivePath, 'ownerUid' => explode('/', $archivePath, 3)[1] ?? '', 'relativePath' => preg_replace('#^files/[^/]+/#', '', $archivePath), 'size' => strlen($content), 'mtime' => $node->getMTime(), 'mimeType' => $node->getMimeType(), 'sha256' => hash('sha256', $content), 'fileId' => (int)$node->getId()];
			} catch (\Throwable $error) {
				$manifest['errors'][] = ['file' => $archivePath, 'message' => $error->getMessage()];
			}
		}
	}
	private function safeSegment(string $segment): string {
		$segment = str_replace('\\', '_', trim($segment, '/'));
		if ($segment === '' || $segment === '.' || $segment === '..' || str_contains($segment, '/')) {
			throw new \RuntimeException('Unsicherer Dateipfad im Sicherungsumfang.');
		}
		return $segment;
	}
}
