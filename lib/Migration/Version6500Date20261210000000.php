<?php

declare(strict_types=1);

namespace OCA\Bestatter\Migration;

use Closure;
use OCA\Bestatter\AppInfo\Application;
use OCA\Bestatter\Service\OperatingModeService;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * 0.92.17 – Betriebsmodus.
 *
 * Bestehende Installationen arbeiten bisher mit echten Daten und bleiben deshalb im Produktivbetrieb:
 * Beim Update setzt dieser Schritt „operating_mode“ auf „production“, wenn noch kein Wert gespeichert ist.
 * Bei einer Neuinstallation führt Nextcloud nur die Schemaschritte aus (postSchemaChange läuft nicht) –
 * der Wert fehlt dann, und die App startet im Testbetrieb. Läuft der Schritt doch einmal bei einer
 * Neuinstallation (keine installierte Version, keine Fälle), bleibt der Wert ebenfalls leer.
 */
class Version6500Date20261210000000 extends SimpleMigrationStep {
	public function __construct(
		private IConfig $config,
		private IDBConnection $db,
	) {
	}

	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		if ($this->config->getAppValue(Application::APP_ID, OperatingModeService::CONFIG_KEY, '') !== '') {
			return;
		}
		if (!$this->existingInstallation()) {
			return;
		}
		$this->config->setAppValue(Application::APP_ID, OperatingModeService::CONFIG_KEY, OperatingModeService::PRODUCTION);
		$output->info('Bestatter: bestehende Installation bleibt im Produktivbetrieb.');
	}

	private function existingInstallation(): bool {
		if ($this->config->getAppValue(Application::APP_ID, 'installed_version', '') !== '') {
			return true;
		}
		try {
			$query = $this->db->getQueryBuilder();
			return (int)$query->select($query->func()->count('*', 'count'))->from('bestatter_cases')->executeQuery()->fetchOne() > 0;
		} catch (\Throwable) {
			return false;
		}
	}
}
