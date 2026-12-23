<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\IConfig;
use OCP\IDBConnection;

/**
 * 0.93.1 – mitgelieferte Änderungen an Definitionen von Dokumentvorlagen nachführen.
 *
 * Jede JSON-Datei unter resources/template-updates/ beschreibt eine Änderung an genau einer
 * Vorlage: Welcher Stand unverändert vorgefunden werden muss (ifUnchanged) und welcher Stand
 * danach gilt (set). Angewendet wird eine Datei nur einmal und nur, solange die gespeicherte
 * Definition noch dem erwarteten Ausgangsstand entspricht. Abweichende Definitionen bleiben
 * unangetastet; die Systemprüfung weist darauf hin und erlaubt eine ausdrückliche Übernahme.
 */
class TemplateUpdateService {
	public const CONFIG_KEY = 'template_updates_state';
	private const TABLE = 'bestatter_document_templates';
	private const DIRECTORY = __DIR__ . '/../../resources/template-updates';

	public function __construct(
		private IConfig $config,
		private IDBConnection $db,
		private AuditService $audit,
	) {
	}

	/**
	 * Prüft und normalisiert eine Änderungsdatei.
	 *
	 * @return array{templateKey:string,description:string,ifUnchanged:array{required_fields:list<string>},set:array{required_fields:list<string>}}
	 */
	public static function validateDefinition(mixed $data, string $label = 'Änderung'): array {
		if (!is_array($data)) {
			throw new \InvalidArgumentException($label . ': Die Änderungsdatei enthält kein JSON-Objekt.');
		}
		$templateKey = strtoupper(trim((string)($data['templateKey'] ?? '')));
		if ($templateKey === '' || !preg_match('/^[A-Z0-9_-]{1,100}$/', $templateKey)) {
			throw new \InvalidArgumentException($label . ': Der Vorlagenschlüssel fehlt oder ist ungültig.');
		}
		$ifUnchanged = $data['ifUnchanged'] ?? null;
		$set = $data['set'] ?? null;
		if (!is_array($ifUnchanged) || !is_array($set)) {
			throw new \InvalidArgumentException($label . ': ifUnchanged und set müssen Objekte sein.');
		}
		$ifFields = self::validateState($ifUnchanged, $label . ': ifUnchanged');
		$setFields = self::validateState($set, $label . ': set');
		$description = trim((string)($data['description'] ?? ''));
		if ($description === '') {
			$description = self::changeText($ifFields['required_fields'], $setFields['required_fields']);
		}
		return ['templateKey' => $templateKey, 'description' => $description, 'ifUnchanged' => $ifFields, 'set' => $setFields];
	}

	/**
	 * @param array<mixed> $state
	 * @return array{required_fields:list<string>}
	 */
	private static function validateState(array $state, string $label): array {
		foreach (array_keys($state) as $key) {
			if ($key !== 'required_fields') {
				throw new \InvalidArgumentException($label . ': Das Feld „' . $key . '“ wird nicht unterstützt.');
			}
		}
		$fields = $state['required_fields'] ?? null;
		if (!is_array($fields) || !array_is_list($fields)) {
			throw new \InvalidArgumentException($label . ': required_fields fehlt oder ist keine Liste.');
		}
		$result = [];
		foreach ($fields as $field) {
			if (!is_string($field) || !preg_match('/^[a-z0-9_]+$/', $field)) {
				throw new \InvalidArgumentException($label . ': required_fields enthält einen ungültigen Feldnamen.');
			}
			if (in_array($field, $result, true)) {
				throw new \InvalidArgumentException($label . ': required_fields enthält „' . $field . '“ doppelt.');
			}
			$result[] = $field;
		}
		return ['required_fields' => $result];
	}

	/** @param list<string> $before @param list<string> $after */
	private static function changeText(array $before, array $after): string {
		$added = array_values(array_diff($after, $before));
		$removed = array_values(array_diff($before, $after));
		$parts = [];
		if ($added !== []) {
			$parts[] = 'Pflichtangaben ergänzen: ' . implode(', ', $added);
		}
		if ($removed !== []) {
			$parts[] = 'Pflichtangaben entfernen: ' . implode(', ', $removed);
		}
		return $parts === [] ? 'Pflichtangaben aktualisieren' : implode('; ', $parts);
	}

	/**
	 * Vergleicht Pflichtfeldlisten als Mengen; Reihenfolge und doppelte Einträge zählen nicht.
	 *
	 * @param array<mixed> $left
	 * @param array<mixed> $right
	 */
	private static function sameSet(array $left, array $right): bool {
		$normalize = static function (array $list): array {
			$set = [];
			foreach ($list as $value) {
				$value = trim((string)$value);
				if ($value !== '') {
					$set[$value] = true;
				}
			}
			$keys = array_keys($set);
			sort($keys, SORT_STRING);
			return $keys;
		};
		return $normalize($left) === $normalize($right);
	}

	/**
	 * @param array<string,mixed> $template
	 * @return list<string>
	 */
	private static function requiredFields(array $template): array {
		$raw = $template['required_fields'] ?? [];
		if (is_string($raw)) {
			$decoded = json_decode($raw, true);
			$raw = is_array($decoded) ? $decoded : [];
		}
		return array_values(array_filter(
			array_map(static fn (mixed $field): string => is_string($field) ? trim($field) : '', (array)$raw),
			static fn (string $field): bool => $field !== '',
		));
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
	 * Trockenlauf (Standard) oder Anwendung aller noch nicht vermerkten Änderungsdateien.
	 *
	 * @return array{execute:bool,entries:list<array<string,mixed>>,applied:int,current:int,skipped:int,pending:int,errors:int}
	 */
	public function run(bool $execute = false): array {
		$stored = $this->storedResults();
		$definitions = [];
		$entries = [];
		$pending = [];
		$summary = ['execute' => $execute, 'entries' => [], 'applied' => 0, 'current' => 0, 'skipped' => 0, 'pending' => 0, 'errors' => 0];
		foreach ($this->files() as $file) {
			if (isset($stored[$file])) {
				$entries[$file] = ['file' => $file, 'recorded' => true] + (array)$stored[$file];
				continue;
			}
			try {
				$path = self::DIRECTORY . '/' . $file;
				$data = json_decode((string)file_get_contents($path), true, 64, JSON_THROW_ON_ERROR);
				$definitions[$file] = self::validateDefinition($data, $file);
				$pending[] = $file;
			} catch (\Throwable $error) {
				$entry = ['file' => $file, 'status' => 'invalid', 'message' => $error->getMessage(), 'changed' => [], 'already' => [], 'recorded' => false];
				$entries[$file] = $entry;
				if ($execute) {
					$this->remember($file, $entry);
				}
			}
		}
		$templates = [];
		$loadTemplate = function (string $key) use (&$templates): ?array {
			if (!array_key_exists($key, $templates)) {
				$templates[$key] = $this->templateByKey($key);
			}
			return $templates[$key];
		};
		$makeEntry = static function (string $file, array $definition, array $template, string $status, array $changed = [], array $already = []): array {
			return [
				'file' => $file,
				'template' => $definition['templateKey'],
				'templateName' => (string)($template['name'] ?? $definition['templateKey']),
				'change' => $definition['description'],
				'status' => $status,
				'changed' => $changed,
				'already' => $already,
				'recorded' => false,
			];
		};
		// Eine Alternative kann erst durch die Anwendung einer anderen Datei aktuell werden.
		// Deshalb werden noch nicht passende Dateien zurückgestellt und nach jedem Fortschritt
		// erneut gegen den (ggf. nur gedachten) neuen Stand geprüft. Der Trockenlauf projiziert
		// die Änderungen nur im Speicher und schreibt weder Vorlage noch Konfiguration.
		$progress = true;
		while ($pending !== [] && $progress) {
			$progress = false;
			$remaining = [];
			foreach ($pending as $file) {
				$definition = $definitions[$file];
				$template = $loadTemplate($definition['templateKey']);
				if ($template === null) {
					$remaining[] = $file;
					continue;
				}
				if (self::sameSet(self::requiredFields($template), $definition['set']['required_fields'])) {
					$entry = $makeEntry($file, $definition, $template, 'current', [], ['required_fields']);
					if ($execute) {
						$this->remember($file, $entry);
					}
					$entries[$file] = $entry;
					$progress = true;
				} elseif (self::sameSet(self::requiredFields($template), $definition['ifUnchanged']['required_fields'])) {
					$entry = $makeEntry($file, $definition, $template, 'applied', ['required_fields']);
					if ($execute) {
						try {
							$this->persist($definition['templateKey'], $definition['set']['required_fields']);
							$templates[$definition['templateKey']]['required_fields'] = $definition['set']['required_fields'];
						} catch (\Throwable $error) {
							$entry['status'] = 'error';
							$entry['message'] = $error->getMessage();
							$entry['changed'] = [];
							$entries[$file] = $entry;
							continue;
						}
						$this->remember($file, $entry);
					} else {
						$templates[$definition['templateKey']]['required_fields'] = $definition['set']['required_fields'];
					}
					$entries[$file] = $entry;
					$progress = true;
				} else {
					$remaining[] = $file;
				}
			}
			$pending = $remaining;
		}
		foreach ($pending as $file) {
			$definition = $definitions[$file];
			$template = $loadTemplate($definition['templateKey']);
			if ($template === null) {
				$entries[$file] = [
					'file' => $file, 'template' => $definition['templateKey'], 'templateName' => $definition['templateKey'],
					'change' => $definition['description'], 'status' => 'template-missing',
					'message' => 'Die Vorlage wurde nicht gefunden.', 'changed' => [], 'already' => [], 'recorded' => false,
				];
				continue;
			}
			$entry = $makeEntry($file, $definition, $template, 'skipped');
			if ($execute) {
				$this->remember($file, $entry);
			}
			$entries[$file] = $entry;
		}
		$ordered = [];
		foreach ($this->files() as $file) {
			if (isset($entries[$file])) {
				$ordered[] = $entries[$file];
			}
		}
		$summary['entries'] = $ordered;
		foreach ($ordered as $entry) {
			$status = (string)($entry['status'] ?? '');
			if ($status === 'applied') {
				$summary['applied']++;
			} elseif ($status === 'skipped') {
				$summary['skipped']++;
			} elseif ($status === 'current') {
				$summary['current']++;
			} elseif (in_array($status, ['invalid', 'error'], true)) {
				$summary['errors']++;
			} elseif ($status === 'template-missing') {
				$summary['pending']++;
			}
		}
		return $summary;
	}

	/**
	 * Nicht übernommene Änderungen für die Systemprüfung.
	 *
	 * @return list<array<string,mixed>>
	 */
	public function reportedIssues(): array {
		$issues = [];
		$plan = $this->run(false);
		foreach ($plan['entries'] as $entry) {
			$status = (string)($entry['status'] ?? '');
			if (!in_array($status, ['skipped', 'invalid', 'error'], true)) {
				continue;
			}
			$file = (string)($entry['file'] ?? '');
			$templateName = (string)($entry['templateName'] ?? $entry['template'] ?? $file);
			$change = (string)($entry['change'] ?? '');
			if ($status === 'skipped') {
				$message = 'Vorlagendefinition angepasst – ' . $templateName . ': ' . ($change !== '' ? $change : 'Änderung ' . $file) . ' nicht übernommen';
			} elseif ($status === 'invalid') {
				$message = 'Vorlagendefinition angepasst – Änderung ' . $file . ' konnte nicht gelesen werden: ' . (string)($entry['message'] ?? '');
			} else {
				$message = 'Vorlagendefinition angepasst – Änderung ' . $file . ' konnte nicht angewendet werden: ' . (string)($entry['message'] ?? '');
			}
			$issues[] = [
				'file' => $file, 'status' => $status, 'templateKey' => (string)($entry['template'] ?? ''),
				'templateName' => $templateName, 'change' => $change, 'message' => $message,
			];
		}
		return $issues;
	}

	/**
	 * Übernimmt eine zurückgehaltene Änderung auf ausdrückliche Anforderung der Administration.
	 * Andere alternative Änderungsdateien, die danach denselben Zielstand beschreiben, gelten als
	 * bereits aktuell und bleiben nicht als offener Hinweis stehen.
	 *
	 * @return array<string,mixed>
	 */
	public function applyOverride(string $file): array {
		$file = basename(trim($file));
		if ($file === '' || !in_array($file, $this->files(), true)) {
			throw new \InvalidArgumentException('Die Vorlagenänderung wurde nicht gefunden.');
		}
		$data = json_decode((string)file_get_contents(self::DIRECTORY . '/' . $file), true, 64, JSON_THROW_ON_ERROR);
		$definition = self::validateDefinition($data, $file);
		$key = $definition['templateKey'];
		$template = $this->templateByKey($key);
		if ($template === null) {
			throw new \InvalidArgumentException('Die Vorlage „' . $key . '“ wurde nicht gefunden.');
		}
		$templateName = (string)($template['name'] ?? $key);
		$stored = $this->storedResults();
		$recordedStatus = (string)($stored[$file]['status'] ?? '');
		if (in_array($recordedStatus, ['applied', 'current'], true)) {
			$reconciled = $this->reconcileAlternatives($key, $templateName, $definition['set']['required_fields'], $file);
			return [
				'ok' => true, 'file' => $file, 'template' => $key, 'templateName' => $templateName,
				'status' => $recordedStatus, 'already' => true, 'change' => $definition['description'],
				'reconciled' => $reconciled, 'message' => 'Die Vorlagenänderung war bereits übernommen.',
			];
		}
		$isCurrent = self::sameSet(self::requiredFields($template), $definition['set']['required_fields']);
		if (!$isCurrent) {
			$this->persist($key, $definition['set']['required_fields']);
		}
		$entry = [
			'file' => $file, 'template' => $key, 'templateName' => $templateName, 'change' => $definition['description'],
			'status' => $isCurrent ? 'current' : 'applied', 'changed' => $isCurrent ? [] : ['required_fields'],
			'already' => $isCurrent ? ['required_fields'] : [], 'override' => true, 'recorded' => false,
		];
		$this->remember($file, $entry);
		$reconciled = $this->reconcileAlternatives($key, $templateName, $definition['set']['required_fields'], $file);
		return [
			'ok' => true, 'file' => $file, 'template' => $key, 'templateName' => $templateName,
			'status' => $entry['status'], 'already' => $isCurrent, 'change' => $definition['description'],
			'reconciled' => $reconciled,
			'message' => $isCurrent
				? 'Die Vorlagendefinition entspricht bereits der mitgelieferten Fassung.'
				: 'Vorlagendefinition für „' . $templateName . '“ übernommen.',
		];
	}

	/**
	 * Markiert andere Änderungsdateien mit demselben Zielstand als aktuell, sobald der Zielstand
	 * erreicht ist – auch wenn sie zuvor als nicht übernommen vermerkt waren.
	 *
	 * @param list<string> $requiredFields
	 * @return list<string>
	 */
	private function reconcileAlternatives(string $templateKey, string $templateName, array $requiredFields, string $sourceFile): array {
		$reconciled = [];
		foreach ($this->files() as $otherFile) {
			if ($otherFile === $sourceFile) {
				continue;
			}
			try {
				$data = json_decode((string)file_get_contents(self::DIRECTORY . '/' . $otherFile), true, 64, JSON_THROW_ON_ERROR);
				$definition = self::validateDefinition($data, $otherFile);
			} catch (\Throwable) {
				continue;
			}
			if ($definition['templateKey'] !== $templateKey || !self::sameSet($definition['set']['required_fields'], $requiredFields)) {
				continue;
			}
			$stored = $this->storedResults();
			$status = (string)($stored[$otherFile]['status'] ?? '');
			if (in_array($status, ['applied', 'current'], true)) {
				continue;
			}
			$entry = [
				'file' => $otherFile, 'template' => $templateKey, 'templateName' => $templateName,
				'change' => $definition['description'], 'status' => 'current', 'changed' => [],
				'already' => ['required_fields'], 'reconciled' => true, 'recorded' => false,
			];
			$this->remember($otherFile, $entry);
			$reconciled[] = $otherFile;
		}
		return $reconciled;
	}

	/** @return array<string,mixed>|null */
	private function templateByKey(string $templateKey): ?array {
		$query = $this->db->getQueryBuilder();
		$row = $query->select('*')->from(self::TABLE)
			->where($query->expr()->eq('template_key', $query->createNamedParameter($templateKey)))
			->setMaxResults(1)->executeQuery()->fetchAssociative();
		if ($row === false) {
			return null;
		}
		$row['required_fields'] = self::requiredFields($row);
		return $row;
	}

	/** @param list<string> $requiredFields */
	private function persist(string $templateKey, array $requiredFields): void {
		$query = $this->db->getQueryBuilder();
		$affected = $query->update(self::TABLE)
			->set('required_fields', $query->createNamedParameter(json_encode(array_values($requiredFields), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)))
			->set('updated_at', $query->createNamedParameter(date('c')))
			->where($query->expr()->eq('template_key', $query->createNamedParameter($templateKey)))
			->executeStatement();
		if ($affected === 0) {
			throw new \RuntimeException('Dokumentvorlage wurde nicht gefunden.');
		}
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
		$storedEntry = $entry + [
			'file' => $file,
			'at' => date('c'),
			'fileSha256' => is_file(self::DIRECTORY . '/' . $file) ? hash_file('sha256', self::DIRECTORY . '/' . $file) : '',
		];
		$stored[$file] = $storedEntry;
		$this->config->setAppValue(Application::APP_ID, self::CONFIG_KEY, json_encode($stored, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
		$this->audit->logSystem('DOCUMENT_TEMPLATE', 'TEMPLATE_UPDATE', [
			'file' => $file,
			'fileSha256' => (string)$storedEntry['fileSha256'],
			'at' => (string)$storedEntry['at'],
			'template' => (string)($entry['template'] ?? ''),
			'templateName' => (string)($entry['templateName'] ?? ''),
			'status' => (string)($entry['status'] ?? ''),
			'changed' => (array)($entry['changed'] ?? []),
			'already' => (array)($entry['already'] ?? []),
			'override' => (bool)($entry['override'] ?? false),
			'reconciled' => (bool)($entry['reconciled'] ?? false),
		]);
	}
}
