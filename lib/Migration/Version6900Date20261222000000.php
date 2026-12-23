<?php

declare(strict_types=1);

namespace OCA\Bestatter\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * 0.92.29 – Voreinstellung je Terminart: Transportauftrag nach dem Erzeugen zusätzlich per E-Mail
 * an die eingeteilten Mitarbeitenden senden. Bestehende Terminarten bleiben standardmäßig aus.
 */
class Version6900Date20261222000000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if (!$schema->hasTable('bestatter_schedule_types')) {
			return null;
		}
		$table = $schema->getTable('bestatter_schedule_types');
		if ($table->hasColumn('transport_mail_after_create')) {
			return null;
		}
		$table->addColumn('transport_mail_after_create', Types::SMALLINT, ['notnull' => false, 'default' => 0]);
		return $schema;
	}
}
