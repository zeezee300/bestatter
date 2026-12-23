<?php

declare(strict_types=1);

namespace OCA\Bestatter\Migration;

use Closure;
use OCA\Bestatter\Service\TemplateUpdateService;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * 0.93.1 – mitgelieferte Änderungen an Dokumentvorlagendefinitionen (resources/template-updates/)
 * beim Update nachführen. Passt nur unveränderte Ausgangsdefinitionen an; abweichende bleiben stehen.
 */
class Version7100Date20261224000000 extends SimpleMigrationStep {
	public function __construct(
		private TemplateUpdateService $updates,
	) {
	}

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		return null;
	}

	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		try {
			$result = $this->updates->run(true);
			if ($result['applied'] > 0 || $result['skipped'] > 0 || $result['current'] > 0) {
				$output->info(sprintf('Bestatter: Dokumentvorlagendefinitionen nachgeführt – %d Änderungsdatei(en) angewendet, %d übersprungen, %d schon aktuell.', $result['applied'], $result['skipped'], $result['current']));
			}
			if ($result['errors'] > 0) {
				$output->warning('Bestatter: Mindestens eine Vorlagenänderung konnte nicht gelesen oder angewendet werden – siehe Systemprüfung.');
			}
		} catch (\Throwable $error) {
			$output->warning('Bestatter: Vorlagenänderungen konnten nicht nachgeführt werden: ' . $error->getMessage());
		}
	}
}
