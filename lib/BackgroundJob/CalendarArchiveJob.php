<?php

declare(strict_types=1);

namespace OCA\Bestatter\BackgroundJob;

use OCA\Bestatter\Service\RecordCleanupService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\TimedJob;
use Psr\Log\LoggerInterface;

/**
 * 0.92.14 – Kalender aufräumen: nimmt einmal täglich erledigte Termine und Aufgaben abgeschlossener Fälle nach der
 * eingestellten Frist (Standard 6 Monate) aus den Nextcloud-Kalendern und Aufgabenlisten. In der Fallakte bleiben sie
 * erhalten; gelöscht wird hier nichts aus der App. Je Lauf höchstens 500 Einträge, der Rest folgt am nächsten Tag.
 */
class CalendarArchiveJob extends TimedJob {
	public function __construct(
		ITimeFactory $time,
		private RecordCleanupService $cleanup,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
		$this->setInterval(24 * 60 * 60);
		$this->setTimeSensitivity(IJob::TIME_INSENSITIVE);
		$this->setAllowParallelRuns(false);
	}

	protected function run($argument): void {
		$result = $this->cleanup->archiveCalendar();
		if ($result['archived'] > 0 || $result['errors'] > 0) {
			$this->logger->info('Kalender aufgeräumt: {archived} Termine/Aufgaben aus {cases} abgeschlossenen Fällen herausgenommen, {errors} mit Fehler, {remaining} folgen.', ['app' => 'bestatter'] + $result);
		}
	}
}
