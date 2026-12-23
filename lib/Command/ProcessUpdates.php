<?php

declare(strict_types=1);

namespace OCA\Bestatter\Command;

use OCA\Bestatter\Service\ProcessUpdateService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * 0.92.26 – mitgelieferte Ablaufänderungen nachführen.
 *   occ bestatter:process-updates             Trockenlauf
 *   occ bestatter:process-updates --execute   Änderungen anwenden und vermerken
 */
class ProcessUpdates extends Command {
	public function __construct(
		private ProcessUpdateService $updates,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('bestatter:process-updates')
			->setDescription('Führt mitgelieferte Änderungen an Standard-Ablaufvorlagen nach (Standard: Trockenlauf).')
			->addOption('execute', null, InputOption::VALUE_NONE, 'Änderungen anwenden und als angewendet vermerken');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$execute = (bool)$input->getOption('execute');
		$result = $this->updates->run($execute);
		foreach ($result['entries'] as $entry) {
			$status = (string)($entry['status'] ?? 'offen');
			$line = sprintf('  %-28s %-16s %s', (string)$entry['file'], $status, (string)($entry['template'] ?? ''));
			if (!empty($entry['changed'])) {
				$line .= ' · ' . implode(', ', array_map(static fn (array $change): string => $change['stepKey'] . ':' . $change['op'], (array)$entry['changed']));
			}
			if (!empty($entry['skipped'])) {
				$line .= ' · nicht übernommen: ' . implode(', ', array_column((array)$entry['skipped'], 'stepKey'));
			}
			$output->writeln($line);
		}
		foreach ($result['entries'] as $entry) {
			if (!empty($entry['message'])) {
				$output->writeln('  Hinweis ' . $entry['file'] . ': ' . $entry['message']);
			}
		}
		if (!$execute) {
			$output->writeln('<comment>Trockenlauf: nichts verändert. Anwenden mit --execute.</comment>');
		} else {
			$output->writeln(sprintf('<info>%d angewendet, %d übersprungen, %d schon aktuell, %d offen, %d Fehler.</info>', $result['applied'], $result['skipped'], $result['current'], $result['pending'], $result['errors']));
		}
		return $result['errors'] > 0 ? self::FAILURE : self::SUCCESS;
	}
}
