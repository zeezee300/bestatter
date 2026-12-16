<?php

declare(strict_types=1);

namespace OCA\Bestatter\Command;

use OCA\Bestatter\Service\AuditService;
use OCA\Bestatter\Service\OperatingModeService;
use OCA\Bestatter\Service\ProductionStartService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * 0.92.17: Betriebsmodus anzeigen und umstellen.
 *
 *   occ bestatter:operating-mode                       Stand anzeigen
 *   occ bestatter:operating-mode production            Vorschau Produktivstart (ändert nichts)
 *   occ bestatter:operating-mode production --execute --confirmation=PRODUKTIVBETRIEB-STARTEN [--backup=…]
 *   occ bestatter:operating-mode test --execute --confirmation=TESTBETRIEB-EINSCHALTEN
 *
 * Der Rückweg in den Testbetrieb ist bewusst nur hier möglich (nicht in der Oberfläche): Danach werden echte
 * E-Mails an die eigene Adresse umgeleitet. Daten werden dabei nicht verändert.
 */
class OperatingMode extends Command {
	public const TEST_CONFIRMATION = 'TESTBETRIEB-EINSCHALTEN';

	public function __construct(
		private OperatingModeService $mode,
		private ProductionStartService $productionStart,
		private AuditService $audit,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('bestatter:operating-mode')
			->setDescription('Zeigt den Betriebsmodus (Testbetrieb/Produktivbetrieb) oder stellt ihn um; ohne --execute nur Vorschau.')
			->addArgument('mode', InputArgument::OPTIONAL, 'test oder production')
			->addOption('execute', null, InputOption::VALUE_NONE, 'Umstellung tatsächlich ausführen')
			->addOption('confirmation', null, InputOption::VALUE_REQUIRED, 'Verpflichtender Bestätigungscode')
			->addOption('backup', null, InputOption::VALUE_REQUIRED, 'Produktivstart: optionaler absoluter Pfad der JSON-Sicherung der Testdaten');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$status = $this->mode->status();
		$target = strtolower(trim((string)$input->getArgument('mode')));
		$output->writeln('Betriebsmodus: <info>' . ($status['test'] ? 'Testbetrieb' : 'Produktivbetrieb') . '</info>' . ($status['locked'] ? ' (festgelegt per config.php: ' . OperatingModeService::LOCK_SYSTEM_KEY . ')' : ''));
		if ($target === '') {
			$output->writeln(json_encode($status, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
			return self::SUCCESS;
		}
		if ($target === OperatingModeService::PRODUCTION) {
			return $this->production($input, $output);
		}
		if ($target === OperatingModeService::TEST) {
			return $this->test($input, $output, $status);
		}
		$output->writeln('<error>Unbekannter Modus „' . $target . '“. Erlaubt: test, production.</error>');
		return self::INVALID;
	}

	private function production(InputInterface $input, OutputInterface $output): int {
		$preview = $this->productionStart->preview();
		$output->writeln('<info>Produktivstart – Vorschau</info>');
		$output->writeln(json_encode($preview, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		if (!$preview['possible']) {
			$output->writeln('<error>' . implode(' ', $preview['blocking']) . '</error>');
			return self::INVALID;
		}
		if (!$input->getOption('execute')) {
			$output->writeln('<comment>Nichts verändert. Zur Ausführung --execute und den Bestätigungscode verwenden. Dabei werden alle Testdaten (Fälle, Rechnungen, Abmeldungen, Termine, Protokoll) gelöscht; vorher entsteht eine JSON-Sicherung.</comment>');
			$output->writeln('Bestätigungscode: ' . ProductionStartService::CONFIRMATION);
			return self::SUCCESS;
		}
		try {
			$result = $this->productionStart->execute((string)$input->getOption('confirmation'), 'occ', $input->getOption('backup') ?: null);
		} catch (\InvalidArgumentException|\RuntimeException $error) {
			$output->writeln('<error>Produktivstart abgebrochen: ' . $error->getMessage() . '</error>');
			return self::INVALID;
		}
		$output->writeln('<info>Produktivbetrieb gestartet.</info>');
		$output->writeln(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		return self::SUCCESS;
	}

	private function test(InputInterface $input, OutputInterface $output, array $status): int {
		if ($status['test']) {
			$output->writeln('Die Instanz ist bereits im Testbetrieb.');
			return self::SUCCESS;
		}
		$output->writeln('<comment>Achtung: Im Testbetrieb gehen alle E-Mails der App an die eigene Adresse der angemeldeten Person – auch echte Abmeldungen und Rechnungen. Dokumente werden als Muster gekennzeichnet. Daten werden nicht verändert.</comment>');
		if (!$input->getOption('execute')) {
			$output->writeln('Nichts verändert. Zur Ausführung --execute --confirmation=' . self::TEST_CONFIRMATION . ' verwenden.');
			return self::SUCCESS;
		}
		if ((string)$input->getOption('confirmation') !== self::TEST_CONFIRMATION) {
			$output->writeln('<error>Abgebrochen: Bestätigungscode fehlt oder ist falsch.</error>');
			return self::INVALID;
		}
		$this->mode->setMode(OperatingModeService::TEST);
		try {
			$this->audit->logSystem('OPERATING_MODE', 'TEST_MODE_ENABLED', ['actor' => 'occ']);
		} catch (\Throwable) {
		}
		$output->writeln('<info>Testbetrieb eingeschaltet.</info>');
		return self::SUCCESS;
	}
}
