<?php

declare(strict_types=1);

namespace OCA\Bestatter\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * 0.92.24 – Transportauftrag am Termin: Kennzeichen „transport“ je Terminart.
 *
 * Terminarten mit diesem Kennzeichen (Standard: Überführung) haben im Terminformular einen Abholort und einen Abschnitt
 * „Transportauftrag“ (Zielort, Ansprechpartner, Kilometer …); daraus entsteht das PDF „Transportauftrag“ (auch
 * Übernahmeprotokoll bzw. Lieferschein). Bestehende Installationen: Die Terminart UEBERFUEHRUNG bekommt das Kennzeichen.
 */
class Version6700Date20261220000000 extends SimpleMigrationStep {
	public function __construct(
		private IDBConnection $db,
	) {
	}

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if (!$schema->hasTable('bestatter_schedule_types')) {
			return null;
		}
		$table = $schema->getTable('bestatter_schedule_types');
		if ($table->hasColumn('transport')) {
			return null;
		}
		$table->addColumn('transport', Types::SMALLINT, ['notnull' => false, 'default' => 0]);
		return $schema;
	}

	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		try {
			$update = $this->db->getQueryBuilder();
			$update->update('bestatter_schedule_types')
				->set('transport', $update->createNamedParameter(1))
				->where($update->expr()->eq('type_key', $update->createNamedParameter('UEBERFUEHRUNG')))
				->executeStatement();
		} catch (\Throwable $error) {
			$output->warning('Bestatter: Terminart „Überführung“ nicht als Transport gekennzeichnet: ' . $error->getMessage());
		}
	}
}
