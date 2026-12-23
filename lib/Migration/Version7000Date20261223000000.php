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
 * 0.93.0 – Transportart je Terminart (VERSTORBENE, URNE, WAREN) statt des bisherigen Ja/Nein-Kennzeichens.
 *
 * Bestehende Terminarten mit transport = 1 werden übernommen: die Überführung ist „Verstorbene“, jeder andere
 * Transport ist „Waren und Ausstattung“. Die Spalte transport bleibt als abgeleitetes, abwärtskompatibles Kennzeichen
 * erhalten und wird beim Speichern einer Terminart mitgeführt.
 */
class Version7000Date20261223000000 extends SimpleMigrationStep {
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
		if ($table->hasColumn('transport_kind')) {
			return null;
		}
		$table->addColumn('transport_kind', Types::STRING, ['notnull' => false, 'length' => 20, 'default' => '']);
		return $schema;
	}

	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		try {
			$query = $this->db->getQueryBuilder();
			$rows = $query->select('id', 'type_key', 'transport')->from('bestatter_schedule_types')->executeQuery()->fetchAllAssociative();
			foreach ($rows as $row) {
				if ((int)($row['transport'] ?? 0) !== 1) {
					continue;
				}
				$kind = strtoupper((string)($row['type_key'] ?? '')) === 'UEBERFUEHRUNG' ? 'VERSTORBENE' : 'WAREN';
				$update = $this->db->getQueryBuilder();
				$update->update('bestatter_schedule_types')
					->set('transport_kind', $update->createNamedParameter($kind))
					->where($update->expr()->eq('id', $update->createNamedParameter((int)$row['id'])))
					->executeStatement();
			}
		} catch (\Throwable $error) {
			$output->warning('Bestatter: Transportarten der Terminplanung konnten nicht übernommen werden: ' . $error->getMessage());
		}
	}
}
