<?php

declare(strict_types=1);

namespace OCA\Bestatter\Command;

use OCA\Bestatter\Service\RecordCleanupService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * 0.92.14: Kalender aufräumen von Hand – ohne --execute nur Vorschau. Löscht keine Daten der App: Die Einträge bleiben
 * in der Fallakte, nur die Kalenderobjekte (samt Kopien) werden entfernt. Der Hintergrundjob tut dasselbe täglich.
 */
class CalendarArchive extends Command {
	public function __construct(
		private RecordCleanupService $cleanup,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('bestatter:calendar-archive')
			->setDescription('Nimmt erledigte Termine und Aufgaben abgeschlossener Fälle aus den Nextcloud-Kalendern (Vorschau ohne --execute).')
			->addOption('execute', null, InputOption::VALUE_NONE, 'jetzt ausführen (auch wenn „Kalender aufräumen“ ausgeschaltet ist)')
			->addOption('limit', null, InputOption::VALUE_REQUIRED, 'höchstens so viele Einträge (Standard 500)', '500');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$preview = $this->cleanup->calendarArchivePreview();
		$output->writeln(json_encode(array_diff_key($preview, ['records' => true]) + ['records' => array_slice($preview['records'], 0, 50)], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		if (!$preview['enabled']) {
			$output->writeln('<comment>Hinweis: „Kalender aufräumen“ ist ausgeschaltet; der Hintergrundjob tut nichts.</comment>');
		}
		if (!$input->getOption('execute')) {
			$output->writeln('<comment>Vorschau: ' . $preview['count'] . ' Einträge aus ' . $preview['cases'] . ' Fällen (abgeschlossen bis ' . $preview['cutoff'] . '); nichts verändert.</comment>');
			return self::SUCCESS;
		}
		$limit = max(1, (int)$input->getOption('limit'));
		$result = $this->cleanup->archiveCalendar($limit, '', true);
		$output->writeln(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		return $result['errors'] > 0 ? self::FAILURE : self::SUCCESS;
	}
}
