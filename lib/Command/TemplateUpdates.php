<?php

declare(strict_types=1);

namespace OCA\Bestatter\Command;

use OCA\Bestatter\Service\TemplateUpdateService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * 0.93.1 – mitgelieferte Änderungen an Dokumentvorlagendefinitionen nachführen.
 *   occ bestatter:template-updates             Trockenlauf
 *   occ bestatter:template-updates --execute   Änderungen anwenden und vermerken
 */
class TemplateUpdates extends Command {
	public function __construct(
		private TemplateUpdateService $updates,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('bestatter:template-updates')
			->setDescription('Führt mitgelieferte Änderungen an Definitionen von Dokumentvorlagen nach (Standard: Trockenlauf).')
			->addOption('execute', null, InputOption::VALUE_NONE, 'Änderungen anwenden und als angewendet vermerken');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$execute = (bool)$input->getOption('execute');
		$result = $this->updates->run($execute);
		foreach ($result['entries'] as $entry) {
			$status = (string)($entry['status'] ?? 'offen');
			$line = sprintf('  %-56s %-16s %s', (string)$entry['file'], $status, (string)($entry['template'] ?? ''));
			if (!empty($entry['changed'])) {
				$line .= ' · ' . implode(', ', array_map('strval', (array)$entry['changed']));
			}
			if (!empty($entry['message'])) {
				$line .= ' · ' . (string)$entry['message'];
			}
			$output->writeln($line);
		}
		if (!$execute) {
			$output->writeln('<comment>Trockenlauf: nichts verändert. Anwenden mit --execute.</comment>');
		} else {
			$output->writeln(sprintf('<info>%d angewendet, %d übersprungen, %d schon aktuell, %d offen, %d Fehler.</info>', $result['applied'], $result['skipped'], $result['current'], $result['pending'], $result['errors']));
		}
		return $result['errors'] > 0 ? self::FAILURE : self::SUCCESS;
	}
}
