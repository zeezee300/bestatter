<?php

declare(strict_types=1);

namespace OCA\Bestatter\Command;

use OCA\Bestatter\Service\CaseAssignmentRepairService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * 0.93.5 – Aufgaben und Termine, die ihren Fallbezug verloren haben, wieder zuordnen.
 *   occ bestatter:repair-case-assignments                       Prüflauf (ändert nichts)
 *   occ bestatter:repair-case-assignments --execute --confirmation=BESTATTER-FALLBEZUG [--id=12 --id=15]
 */
class RepairCaseAssignments extends Command {
	public function __construct(
		private CaseAssignmentRepairService $repair,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('bestatter:repair-case-assignments')
			->setDescription('Ordnet Aufgaben und Termine, die ihren Fallbezug verloren haben, über die gespeicherte Fallnummer wieder zu. Ohne --execute nur Prüflauf.')
			->addOption('execute', null, InputOption::VALUE_NONE, 'Einträge zuordnen')
			->addOption('id', null, InputOption::VALUE_REQUIRED | InputOption::VALUE_IS_ARRAY, 'Nur diese Einträge (mehrfach möglich)')
			->addOption('confirmation', null, InputOption::VALUE_REQUIRED, 'Bestätigungscode');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$execute = (bool)$input->getOption('execute');
		if ($execute && (string)$input->getOption('confirmation') !== CaseAssignmentRepairService::CONFIRMATION) {
			$output->writeln('<error>Bestätigungscode fehlt oder ist falsch.</error>');
			return self::FAILURE;
		}
		$ids = [];
		foreach ((array)$input->getOption('id') as $id) {
			if (!is_string($id) || preg_match('/^[1-9]\d*$/', $id) !== 1) {
				$output->writeln('<error>--id erwartet die Nummer eines Eintrags aus dem Prüflauf.</error>');
				return self::FAILURE;
			}
			$ids[] = (int)$id;
		}
		$result = $this->repair->run($execute, $ids);
		foreach ($result['items'] as $item) {
			$output->writeln(sprintf('  #%d  %-7s  %s  →  Fall %s  (%s, %s)', $item['id'], $item['type'] === 'schedule' ? 'Termin' : 'Aufgabe', $item['title'], $item['caseNumber'], substr($item['date'], 0, 10), $item['status']));
		}
		if ($result['items'] === []) {
			$output->writeln('<info>Keine Aufgaben oder Termine ohne Fallbezug mit gespeicherter Fallnummer gefunden.</info>');
		} elseif ($execute) {
			$output->writeln('<info>' . $result['repaired'] . ' Eintrag/Einträge wieder zugeordnet.</info>');
		} else {
			$output->writeln('<comment>Prüflauf: ' . count($result['items']) . ' Eintrag/Einträge würden zugeordnet. Ändern mit --execute --confirmation=' . CaseAssignmentRepairService::CONFIRMATION . ' (einzelne mit --id=…).</comment>');
		}
		return self::SUCCESS;
	}
}
