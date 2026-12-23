<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;

/**
 * 0.92.26 – standardisierte Ablaufänderungen nachführen.
 *
 * Jede JSON-Datei unter resources/process-updates/ beschreibt Änderungen an einer mitgelieferten
 * Ablaufvorlage. Angewendet wird nur eine unveränderte Standardvorlage (origin BUNDLED) und je
 * Schritt nur, solange dessen kanonischer SHA-256 noch dem erwarteten Stand entspricht. Die
 * Änderung wird einmal angewendet und danach in der App-Konfiguration vermerkt. Bearbeitete
 * Schritte bleiben unangetastet; die Systemprüfung weist darauf hin.
 */
class ProcessUpdateService {
	public const CONFIG_KEY = 'process_updates_state';
	private const DIRECTORY = __DIR__ . '/../../resources/process-updates';

	public function __construct(
		private IConfig $config,
		private IDBConnection $db,
		private ProcessService $process,
		private AuditService $audit,
		private ?ProcessActionService $actions = null,
	) {
	}

	/** Rekursive Schlüsselsortierung, JSON ohne Leerraum und ohne Unicode-/Slash-Escaping. */
	public static function canonicalJson(mixed $value): string {
		if ($value instanceof \stdClass) {
			$value = get_object_vars($value);
		}
		if (is_array($value)) {
			if (array_is_list($value)) {
				return '[' . implode(',', array_map(self::canonicalJson(...), $value)) . ']';
			}
			$keys = array_keys($value);
			sort($keys, SORT_STRING);
			$parts = [];
			foreach ($keys as $key) {
				$parts[] = json_encode((string)$key, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . ':' . self::canonicalJson($value[$key]);
			}
			return '{' . implode(',', $parts) . '}';
		}
		return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
	}

	public static function stepHash(array $step): string {
		return hash('sha256', self::canonicalJson($step));
	}

	/**
	 * Liest und prüft eine Änderungsdatei.
	 * @return array{template:string,changes:list<array{op:string,stepKey:string,ifUnchanged:?string,step:array}>}
	 */
	public static function validateDefinition(mixed $data, string $label = 'Änderung'): array {
		if (!is_array($data)) {
			throw new \InvalidArgumentException($label . ': Die Änderungsdatei enthält kein JSON-Objekt.');
		}
		$template = strtoupper(trim((string)($data['template'] ?? '')));
		if ($template === '' || !preg_match('/^[A-Z0-9_-]{1,100}$/', $template)) {
			throw new \InvalidArgumentException($label . ': Der Vorlagenschlüssel fehlt oder ist ungültig.');
		}
		$changes = $data['changes'] ?? null;
		if (!is_array($changes) || !array_is_list($changes) || $changes === []) {
			throw new \InvalidArgumentException($label . ': Die Änderungsliste fehlt oder ist leer.');
		}
		$result = [];
		foreach ($changes as $index => $change) {
			if (!is_array($change)) {
				throw new \InvalidArgumentException($label . ': Änderung ' . ($index + 1) . ' ist ungültig.');
			}
			$op = strtolower(trim((string)($change['op'] ?? '')));
			if (!in_array($op, ['update', 'add', 'deactivate'], true)) {
				throw new \InvalidArgumentException($label . ': Unbekannte Aktion „' . $op . '“.');
			}
			$stepKey = strtoupper(trim((string)($change['stepKey'] ?? '')));
			$step = $change['step'] ?? null;
			if ($stepKey === '' || !preg_match('/^[A-Z0-9_-]{1,80}$/', $stepKey) || !is_array($step) || strtoupper(trim((string)($step['key'] ?? ''))) !== $stepKey) {
				throw new \InvalidArgumentException($label . ': Schritt ' . $stepKey . ' ist unvollständig oder passt nicht zum Schlüssel.');
			}
			$expected = $change['ifUnchanged'] ?? null;
			if ($op === 'add') {
				if ($expected !== null && $expected !== '') {
					throw new \InvalidArgumentException($label . ': Beim Anlegen darf ifUnchanged nur null sein.');
				}
				$expected = null;
			} else {
				if (!is_string($expected) || !preg_match('/^[a-f0-9]{64}$/i', $expected)) {
					throw new \InvalidArgumentException($label . ': Für ' . $stepKey . ' fehlt der SHA-256-Ausgangsstand.');
				}
				$expected = strtolower($expected);
			}
			if ($op === 'deactivate' && ($step['active'] ?? true) !== false) {
				throw new \InvalidArgumentException($label . ': Beim Deaktivieren muss der neue Schritt aktiv = false tragen.');
			}
			$result[] = ['op' => $op, 'stepKey' => $stepKey, 'ifUnchanged' => $expected, 'step' => $step];
		}
		return ['template' => $template, 'changes' => $result];
	}

	/**
	 * Wendet die Änderungen auf eine exportierte Vorlage an. Unpassende Einzelschritte bleiben stehen;
	 * alle anderen Änderungen derselben Datei werden angewendet. Keine Schreiboperation.
	 * @param array{steps?:list<array>} $template
	 * @param list<array{op:string,stepKey:string,ifUnchanged:?string,step:array}> $changes
	 * @return array{steps:list<array>,changed:list<array{op:string,stepKey:string}>,already:list<string>,skipped:list<array{stepKey:string,reason:string}>,status:string}
	 */
	public static function applyChanges(array $template, array $changes): array {
		$steps = array_values((array)($template['steps'] ?? []));
		$index = [];
		foreach ($steps as $position => $step) {
			$index[strtoupper((string)($step['key'] ?? ''))] = $position;
		}
		$changed = [];
		$already = [];
		$skipped = [];
		foreach ($changes as $change) {
			$key = $change['stepKey'];
			$op = $change['op'];
			$target = $change['step'];
			if ($op === 'add') {
				if (!isset($index[$key])) {
					$index[$key] = count($steps);
					$steps[] = $target;
					$changed[] = ['op' => 'add', 'stepKey' => $key];
				} elseif (self::stepHash($steps[$index[$key]]) === self::stepHash($target)) {
					$already[] = $key;
				} else {
					$skipped[] = ['stepKey' => $key, 'reason' => 'Der Schlüssel ist bereits vorhanden; der Schritt wurde angepasst.'];
				}
				continue;
			}
			if (!isset($index[$key])) {
				$skipped[] = ['stepKey' => $key, 'reason' => 'Der Schritt fehlt in der Standardvorlage.'];
				continue;
			}
			$current = $steps[$index[$key]];
			$currentHash = self::stepHash($current);
			// Die Reihenfolge wird beim Paketimport neu durchnummeriert; für den Vergleich zählt die
			// inhaltliche Schrittfassung, notfalls mit der Reihenfolge des Zielschritts.
			$adjusted = $current;
			if (array_key_exists('sortOrder', $target)) {
				$adjusted['sortOrder'] = (int)$target['sortOrder'];
			}
			$adjustedHash = self::stepHash($adjusted);
			$targetHash = self::stepHash($target);
			if ($currentHash === $targetHash || $adjustedHash === $targetHash) {
				$already[] = $key;
				continue;
			}
			if ($change['ifUnchanged'] === null || (!hash_equals($change['ifUnchanged'], $currentHash) && !hash_equals($change['ifUnchanged'], $adjustedHash))) {
				$skipped[] = ['stepKey' => $key, 'reason' => 'Der Schritt wurde seit dem Auslieferungsstand angepasst.'];
				continue;
			}
			$steps[$index[$key]] = $target;
			$changed[] = ['op' => $op, 'stepKey' => $key];
		}
		$status = $skipped === [] ? ($changed === [] ? 'current' : 'applied') : ($changed === [] ? 'skipped' : 'partial');
		return ['steps' => $steps, 'changed' => $changed, 'already' => $already, 'skipped' => $skipped, 'status' => $status];
	}

	/** @return list<string> Dateinamen im Ressourcenordner, lexikographisch sortiert. */
	public function files(): array {
		$names = [];
		foreach (glob(self::DIRECTORY . '/*.json') ?: [] as $file) {
			if (is_file($file)) {
				$names[] = basename($file);
			}
		}
		sort($names, SORT_STRING);
		return $names;
	}

	/**
	 * Trockenlauf (Standard) oder Anwendung aller noch nicht bearbeiteten Änderungsdateien.
	 * @return array{execute:bool,entries:list<array<string,mixed>>,applied:int,skipped:int,current:int,pending:int,errors:int}
	 */
	public function run(bool $execute = false): array {
		$originChanges = $execute ? $this->normalizeStandardOrigins() : 0;
		$stored = $this->storedResults();
		$entries = [];
		$summary = ['execute' => $execute, 'entries' => [], 'applied' => 0, 'skipped' => 0, 'current' => 0, 'pending' => 0, 'errors' => 0];
		if ($originChanges > 0) {
			$summary['standardOriginsSet'] = $originChanges;
		}
		foreach ($this->files() as $file) {
			if (isset($stored[$file])) {
				$entries[] = ['file' => $file, 'recorded' => true] + (array)$stored[$file];
				continue;
			}
			$path = self::DIRECTORY . '/' . $file;
			try {
				$data = json_decode((string)file_get_contents($path), true, 64, JSON_THROW_ON_ERROR);
				$definition = self::validateDefinition($data, $file);
			} catch (\Throwable $error) {
				$entry = ['file' => $file, 'status' => 'invalid', 'message' => $error->getMessage(), 'changed' => [], 'already' => [], 'skipped' => [], 'recorded' => false];
				$entries[] = $entry;
				$summary['errors']++;
				if ($execute) {
					$this->remember($file, $entry);
				}
				continue;
			}
			try {
				$template = $this->process->templateExchangeData($definition['template'], true);
			} catch (\Throwable $error) {
				$entries[] = ['file' => $file, 'template' => $definition['template'], 'status' => 'template-missing', 'message' => $error->getMessage(), 'changed' => [], 'already' => [], 'skipped' => [], 'recorded' => false];
				continue;
			}
			if (strtoupper((string)($template['origin'] ?? '')) !== 'BUNDLED') {
				$entries[] = ['file' => $file, 'template' => $definition['template'], 'status' => 'not-standard', 'message' => 'Die Vorlage ist keine mitgelieferte Standardvorlage.', 'changed' => [], 'already' => [], 'skipped' => [], 'recorded' => false];
				continue;
			}
			$plan = self::applyChanges($template, $definition['changes']);
			$entry = ['file' => $file, 'template' => $definition['template'], 'status' => $plan['status'], 'changed' => $plan['changed'], 'already' => $plan['already'], 'skipped' => $plan['skipped'], 'recorded' => false];
			if ($plan['changed'] !== []) {
				if ($execute) {
					try {
						$this->persist($definition['template'], $plan['steps'], $plan['changed']);
						$this->process->resetStepCache();
					} catch (\Throwable $error) {
						$entry['status'] = 'error';
						$entry['message'] = $error->getMessage();
						$entries[] = $entry;
						$summary['errors']++;
						continue;
					}
				}
			}
			if ($execute) {
				$storedEntry = $entry;
				if ($storedEntry['status'] === 'current') {
					$storedEntry['status'] = 'applied';
				}
				if ($storedEntry['status'] === 'skipped' || $storedEntry['status'] === 'partial') {
					$storedEntry['message'] = 'Standardablauf angepasst – Änderung ' . $file . ' nicht übernommen';
				}
				$this->remember($file, $storedEntry);
			}
			$entries[] = $entry;
		}
		foreach ($entries as $entry) {
			$status = (string)($entry['status'] ?? '');
			if ($status === 'applied') {
				$summary['applied']++;
			} elseif ($status === 'partial' || $status === 'skipped') {
				$summary['skipped']++;
			} elseif ($status === 'current') {
				$summary['current']++;
			} elseif (in_array($status, ['invalid', 'error'], true)) {
				$summary['errors']++;
			} elseif (in_array($status, ['template-missing', 'not-standard'], true)) {
				$summary['pending']++;
			}
		}
		$summary['entries'] = $entries;
		return $summary;
	}

	/** @return array<int,array<string,mixed>> */
	public function reportedIssues(): array {
		$issues = [];
		$plan = $this->run(false);
		foreach ($plan['entries'] as $entry) {
			$status = (string)($entry['status'] ?? '');
			if (in_array($status, ['skipped', 'partial', 'invalid', 'error'], true)) {
				$issues[] = ['file' => (string)$entry['file'], 'status' => $status, 'steps' => array_column((array)($entry['skipped'] ?? []), 'stepKey')];
			}
		}
		return $issues;
	}

	/** @return array<string,array<string,mixed>> */
	private function storedResults(): array {
		$raw = (string)$this->config->getAppValue(Application::APP_ID, self::CONFIG_KEY, '{}');
		$decoded = json_decode($raw, true);
		return is_array($decoded) ? $decoded : [];
	}

	/** @param array<string,mixed> $entry */
	private function remember(string $file, array $entry): void {
		$stored = $this->storedResults();
		$stored[$file] = $entry + ['file' => $file, 'at' => date('c'), 'fileSha256' => is_file(self::DIRECTORY . '/' . $file) ? hash_file('sha256', self::DIRECTORY . '/' . $file) : ''];
		$this->config->setAppValue(Application::APP_ID, self::CONFIG_KEY, json_encode($stored, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
		$this->audit->logSystem('PROCESS_TEMPLATE', 'STANDARD_UPDATE', ['file' => $file, 'template' => (string)($entry['template'] ?? ''), 'status' => (string)($entry['status'] ?? ''), 'changed' => array_column((array)($entry['changed'] ?? []), 'stepKey'), 'already' => (array)($entry['already'] ?? []), 'skipped' => (array)($entry['skipped'] ?? []), 'message' => (string)($entry['message'] ?? '')]);
	}

	/**
	 * Frühere Standardpakete legten Ablaufvorlagen als eigene Vorlage (CUSTOM) an. Die reservierte
	 * Standardvorlage wird vor der Nachführung als mitgeliefert (BUNDLED) eingeordnet; Kopien mit
	 * anderem Schlüssel bleiben unberührt.
	 */
	private function normalizeStandardOrigins(): int {
		$update = $this->db->getQueryBuilder();
		return $update->update('bestatter_process_templates')->set('origin', $update->createNamedParameter('BUNDLED'))
			->where($update->expr()->eq('template_key', $update->createNamedParameter('STANDARDABLAUF')))
			->andWhere($update->expr()->neq('origin', $update->createNamedParameter('BUNDLED')))
			->executeStatement();
	}

	/**
	 * @param list<array> $steps vollständige Schrittliste des Plans
	 * @param list<array{op:string,stepKey:string}> $changed
	 */
	private function persist(string $templateKey, array $steps, array $changed): void {
		$query = $this->db->getQueryBuilder();
		$template = $query->select('id')->from('bestatter_process_templates')->where($query->expr()->eq('template_key', $query->createNamedParameter($templateKey)))->executeQuery()->fetchAssociative();
		if ($template === false) {
			throw new \RuntimeException('Ablaufvorlage wurde nicht gefunden.');
		}
		$templateId = (int)$template['id'];
		$byKey = [];
		foreach ($changed as $item) {
			$byKey[$item['stepKey']] = $item['op'];
		}
		$this->db->beginTransaction();
		try {
			foreach ($steps as $raw) {
				$key = strtoupper((string)($raw['key'] ?? ''));
				if (!isset($byKey[$key])) {
					continue;
				}
				$step = ProcessRules::normalizeStep($raw, $this->actions !== null ? fn (array $actions): array => $this->actions->normalizeActions($actions) : null);
				$now = date('c');
				$values = [
					'phase' => $step['phase'], 'title' => $step['title'], 'description' => $step['description'], 'sort_order' => (int)($raw['sortOrder'] ?? 0),
					'trigger_json' => json_encode($step['trigger'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), 'applies_json' => json_encode($step['applies'], JSON_THROW_ON_ERROR),
					'complete_json' => json_encode($step['complete'], JSON_THROW_ON_ERROR), 'actions_json' => json_encode($step['actions'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
					'due_offset_days' => $step['dueOffsetDays'], 'due_reference' => $step['dueReference'], 'role' => $step['role'], 'priority' => $step['priority'], 'updated_at' => $now,
				];
				$find = $this->db->getQueryBuilder();
				$existing = $find->select('id', 'archived')->from('bestatter_process_steps')->where($find->expr()->eq('template_id', $find->createNamedParameter($templateId)))
					->andWhere($find->expr()->eq('step_key', $find->createNamedParameter($key)))->executeQuery()->fetchAssociative();
				$op = $byKey[$key];
				if ($op === 'add' && $existing === false) {
					$this->insertStep($templateId, $key, $step, $values);
					continue;
				}
				if ($existing === false) {
					throw new \RuntimeException('Ablaufschritt ' . $key . ' wurde nicht gefunden.');
				}
				$id = (int)$existing['id'];
				$runQuery = $this->db->getQueryBuilder();
				$runId = $runQuery->select('id')->from('bestatter_process_runs')->where($runQuery->expr()->eq('step_id', $runQuery->createNamedParameter($id)))
					->setMaxResults(1)->executeQuery()->fetchOne();
				$hasRuns = $runId !== false;
				if ($hasRuns) {
					// Laufende Fälle behalten die alte Schrittfassung mit ihrer ID. Die neue Fassung
					// bekommt eine eigene Zeile und gilt durch introduced_at nur für danach angelegte Fälle.
					$archive = $this->db->getQueryBuilder();
					$archive->update('bestatter_process_steps')
						->set('step_key', $archive->createNamedParameter(substr($key, 0, 50) . '__ALT_' . $id))
						->set('active', $archive->createNamedParameter(false, IQueryBuilder::PARAM_BOOL))
						->set('archived', $archive->createNamedParameter(true, IQueryBuilder::PARAM_BOOL))
						->set('sort_order', $archive->createNamedParameter(99999))
						->set('updated_at', $archive->createNamedParameter($now))
						->where($archive->expr()->eq('id', $archive->createNamedParameter($id)))->executeStatement();
					$this->insertStep($templateId, $key, $step, $values);
					continue;
				}
				$update = $this->db->getQueryBuilder();
				$update->update('bestatter_process_steps');
				foreach ($values as $column => $value) {
					$update->set($column, $update->createNamedParameter($value));
				}
				$update->set('active', $update->createNamedParameter($step['active'], IQueryBuilder::PARAM_BOOL))
					->set('required', $update->createNamedParameter($step['required'], IQueryBuilder::PARAM_BOOL));
				if ($op === 'add') {
					$update->set('archived', $update->createNamedParameter(false, IQueryBuilder::PARAM_BOOL));
				}
				if ($op === 'update' || $op === 'add') {
					// Auch ohne bisherige Aufgabe gilt die geänderte Fassung nur für danach angelegte Fälle.
					$update->set('introduced_at', $update->createNamedParameter((new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i:s')));
				}
				$update->where($update->expr()->eq('id', $update->createNamedParameter($id)))->executeStatement();
			}
			$this->db->commit();
		} catch (\Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
	}

	/** @param array{phase:int,title:string,description:string,sort_order:int,trigger_json:string,applies_json:string,complete_json:string,actions_json:string,due_offset_days:int,due_reference:string,role:string,priority:string,updated_at:string} $values */
	private function insertStep(int $templateId, string $key, array $step, array $values): void {
		$insert = $this->db->getQueryBuilder();
		$params = ['template_id' => $insert->createNamedParameter($templateId), 'step_key' => $insert->createNamedParameter($key),
			'active' => $insert->createNamedParameter($step['active'], IQueryBuilder::PARAM_BOOL), 'required' => $insert->createNamedParameter($step['required'], IQueryBuilder::PARAM_BOOL),
			'archived' => $insert->createNamedParameter(false, IQueryBuilder::PARAM_BOOL), 'introduced_at' => $insert->createNamedParameter((new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i:s'))];
		foreach ($values as $column => $value) {
			$params[$column] = $insert->createNamedParameter($value);
		}
		$insert->insert('bestatter_process_steps')->values($params)->executeStatement();
	}
}
