<?php

declare(strict_types=1);

namespace OCA\Bestatter\Migration;

use Closure;
use OCA\Bestatter\Service\ProcessUpdateService;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * 0.92.26 – mitgelieferte Ablaufänderungen (resources/process-updates/) beim Update nachführen.
 * Ändert nur Schrittdefinitionen unveränderter Standardvorlagen; laufende Fälle und Aufgaben bleiben unberührt.
 */
class Version6800Date20261221000000 extends SimpleMigrationStep {
	public function __construct(
		private ProcessUpdateService $updates,
	) {
	}

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		return null;
	}

	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		try {
			$result = $this->updates->run(true);
			if ($result['applied'] > 0 || $result['skipped'] > 0 || $result['current'] > 0) {
				$output->info(sprintf('Bestatter: Standardablauf nachgeführt – %d Änderungsdatei(en) angewendet, %d teilweise/übersprungen, %d schon aktuell.', $result['applied'], $result['skipped'], $result['current']));
			}
			if ($result['errors'] > 0) {
				$output->warning('Bestatter: Mindestens eine Ablaufänderung konnte nicht gelesen oder angewendet werden – siehe Systemprüfung.');
			}
		} catch (\Throwable $error) {
			$output->warning('Bestatter: Standardablauf-Änderungen konnten nicht nachgeführt werden: ' . $error->getMessage());
		}
	}
}
