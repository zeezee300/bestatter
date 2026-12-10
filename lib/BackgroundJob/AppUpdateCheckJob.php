<?php

declare(strict_types=1);

namespace OCA\Bestatter\BackgroundJob;

use OCA\Bestatter\Service\AppUpdateService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\TimedJob;

/**
 * 0.92.16 (OP-084): fragt einmal täglich die signierte Versionsdatei ab und meldet neue Versionen an die
 * Bestatter-Administration. Ausgeschaltet (Systemprüfung → App-Aktualisierung) geschieht nichts. Fehler
 * (z. B. ohne Internetzugang) werden nur vermerkt und in der Systemprüfung angezeigt.
 */
class AppUpdateCheckJob extends TimedJob {
	public function __construct(
		ITimeFactory $time,
		private AppUpdateService $updates,
	) {
		parent::__construct($time);
		$this->setInterval(24 * 60 * 60);
		$this->setTimeSensitivity(IJob::TIME_INSENSITIVE);
		$this->setAllowParallelRuns(false);
	}

	protected function run($argument): void {
		$this->updates->refresh(true);
	}
}
