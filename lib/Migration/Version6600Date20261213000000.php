<?php

declare(strict_types=1);

namespace OCA\Bestatter\Migration;

use Closure;
use OCA\Bestatter\Service\CustomizingService;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * 0.92.18 – Werteliste „Feststellung des Todes“.
 *
 * Bis 0.92.17 hieß die Liste zum Feld „Feststellung des Todes“ „Kenntnis des Todeszeitpunkts“ und enthielt
 * EXAKT/ZEITRAUM/UNBEKANNT. Hat eine Installation die Liste nicht selbst gepflegt, ersetzt dieser Schritt sie durch die
 * neue Fassung (wer bzw. wie der Tod festgestellt wurde). Gepflegte Listen bleiben unverändert. Bei einer Neuinstallation
 * legt die Erstausstattung die neue Liste ohnehin an.
 */
class Version6600Date20261213000000 extends SimpleMigrationStep {
	public function __construct(
		private IDBConnection $db,
	) {
	}

	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		try {
			$result = (new CustomizingService($this->db))->migrateDeathDetermination();
		} catch (\Throwable $error) {
			$output->warning('Bestatter: Werteliste „Feststellung des Todes“ nicht aktualisiert: ' . $error->getMessage());
			return;
		}
		if ($result === 'replaced') {
			$output->info('Bestatter: Werteliste „Feststellung des Todes“ auf die neue Fassung umgestellt.');
		} elseif ($result === 'renamed') {
			$output->info('Bestatter: Werteliste „Kenntnis des Todeszeitpunkts“ heißt jetzt „Feststellung des Todes“; die gepflegten Einträge bleiben.');
		}
	}
}
