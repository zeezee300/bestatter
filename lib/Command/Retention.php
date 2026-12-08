<?php

declare(strict_types=1);

namespace OCA\Bestatter\Command;

use OCA\Bestatter\Service\RetentionPolicyService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Zeigt abgelaufene Fälle oder wendet die Aufbewahrungsrichtlinie bestätigt an (nur bei eingeschalteter Richtlinie).
 * 0.92.14: zusätzlich Termine und Aufgaben nach eigenen Fristen (abgeschlossene Fälle, Einträge ohne Fallbezug);
 * --scope=cases|records beschränkt die Ausführung auf einen Teil.
 */
class Retention extends Command {
	private const CONFIRMATION = 'BESTATTER-AUFBEWAHRUNG-ANWENDEN';
	public function __construct(
		private RetentionPolicyService $retention,
	) {
		parent::__construct();
	}
	protected function configure():void {
		$this->setName('bestatter:retention')->setDescription('Zeigt abgelaufene Fälle oder wendet die konfigurierte Lösch-/Anonymisierungsregel bestätigt an.')->addOption('execute', null, InputOption::VALUE_NONE)->addOption('confirmation', null, InputOption::VALUE_REQUIRED)->addOption('acknowledge-notices', null, InputOption::VALUE_NONE, 'Hinweise auf noch laufende Aufbewahrungsfristen gelesen und bestätigt')->addOption('scope', null, InputOption::VALUE_REQUIRED, 'all (Standard), cases (nur Fälle) oder records (nur Termine und Aufgaben)', 'all');
	}
	protected function execute(InputInterface $input, OutputInterface $output):int {
		$scope = strtolower(trim((string)$input->getOption('scope')));
		if (!in_array($scope, ['all', 'cases', 'records'], true)) {
			$output->writeln('<error>--scope muss all, cases oder records sein.</error>');
			return self::FAILURE;
		}
		$preview = $this->retention->preview(500);
		$records = is_array($preview['records'] ?? null) ? $preview['records']['deletion'] : null;
		// Die Kalender-Vorschau gehört zu bestatter:calendar-archive.
		$output->writeln(json_encode(array_diff_key($preview, ['records' => true]) + ['records' => $records], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		if (!$preview['settings']['enabled']) {
			$output->writeln('<comment>Hinweis: Die Aufbewahrungsrichtlinie ist ausgeschaltet – ausführen ist erst nach dem Einschalten möglich.</comment>');
		}
		foreach ($preview['settings']['notices'] as $notice) {
			$output->writeln('<comment>Hinweis: ' . $notice . '</comment>');
		}
		// 0.89.7: Vorsorgen getrennt ausweisen (aktive sind ausgenommen, Beratungen ohne Vertrag haben eine eigene Frist).
		$precareCases = array_filter($preview['cases'], static fn (array $case):bool => ($case['kind'] ?? '') === 'VORSORGE');
		if ($precareCases !== [] || ($preview['excludedActivePrecare'] ?? 0) > 0) {
			$output->writeln('<comment>Vorsorgen: ' . count(array_filter($precareCases, static fn (array $case):bool => ($case['reason'] ?? '') === 'PRECARE_CONSULTATION')) . ' Beratung(en) ohne Vertrag nach ' . $preview['settings']['precareConsultationYears'] . ' Jahr(en), ' . count(array_filter($precareCases, static fn (array $case):bool => ($case['reason'] ?? '') === 'PRECARE_ENDED')) . ' beendete Vorsorge(n); ausgenommen (aktiv): ' . (int)($preview['excludedActivePrecare'] ?? 0) . '.</comment>');
		}
		if ($records !== null) {
			$output->writeln('<comment>Termine und Aufgaben: ' . $records['caseRecordCount'] . ' aus ' . count($records['cases']) . ' abgeschlossenen Fällen'
				. ($records['recordRetentionYears'] > 0 ? ' (Frist ' . $records['recordRetentionYears'] . ' Jahre)' : ' (keine eigene Frist – sie gehen mit dem Fall)')
				. ', ' . $records['caselessCount'] . ' erledigte ohne Fallbezug' . ($records['caselessRecordYears'] > 0 ? ' (älter als ' . $records['caselessRecordYears'] . ' Jahr(e))' : ' (Löschen ausgeschaltet)') . '.</comment>');
		}
		$caseNotices = 0;
		foreach ($preview['cases'] as $case) {
			foreach ($case['notices'] as $notice) {
				$caseNotices++;
				$output->writeln('<comment>Hinweis ' . $case['caseNumber'] . ': ' . $notice['text'] . '</comment>');
			}
		}
		if (!$input->getOption('execute')) {
			$output->writeln('<comment>Vorschau: keine Daten verändert.</comment>');
			return self::SUCCESS;
		}
		if ((string)$input->getOption('confirmation') !== self::CONFIRMATION) {
			$output->writeln('<error>Bestätigungscode fehlt oder ist falsch.</error>');
			return self::FAILURE;
		}
		if ($scope !== 'records' && $caseNotices > 0 && !$input->getOption('acknowledge-notices')) {
			$output->writeln('<error>Es bestehen ' . $caseNotices . ' Hinweise (siehe oben). Nach Prüfung mit --acknowledge-notices bestätigen.</error>');
			return self::FAILURE;
		}
		try {
			$result = [];
			if ($scope !== 'records') {
				$result = $this->retention->execute(array_column($preview['cases'], 'id'));
			}
			if ($scope !== 'cases' && $records !== null) {
				$result['records'] = $this->retention->executeRecords();
			}
		} catch (\InvalidArgumentException $error) {
			$output->writeln('<error>' . $error->getMessage() . '</error>');
			return self::FAILURE;
		}
		$output->writeln(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		return self::SUCCESS;
	}
}
