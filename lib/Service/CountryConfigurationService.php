<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCP\IDBConnection;

/** Central source for country-dependent tax, invoice and payment capabilities. */
class CountryConfigurationService {
	private const DEFAULTS = [
		'DE' => ['name' => 'Deutschland', 'vatRates' => [0, 7, 19], 'invoiceProfile' => 'ZUGFERD', 'paymentQrStandard' => 'EPC069-12', 'templateNamespace' => 'DE', 'ready' => true],
		'AT' => ['name' => 'Österreich', 'vatRates' => [0, 10, 13, 20], 'invoiceProfile' => 'NONE', 'paymentQrStandard' => 'EPC069-12', 'templateNamespace' => 'AT', 'ready' => true],
		'CH' => ['name' => 'Schweiz', 'vatRates' => [0, 2.6, 3.8, 8.1], 'invoiceProfile' => 'NONE', 'paymentQrStandard' => 'NONE', 'templateNamespace' => 'CH', 'ready' => false],
		'FR' => ['name' => 'Frankreich', 'vatRates' => [0, 5.5, 10, 20], 'invoiceProfile' => 'NONE', 'paymentQrStandard' => 'NONE', 'templateNamespace' => 'FR', 'ready' => false],
	];
	private const INVOICE_PROFILES = ['ZUGFERD', 'XRECHNUNG', 'NONE'];
	private const PAYMENT_QR_STANDARDS = ['EPC069-12', 'NONE'];
	private const AT_STATES = ['WIEN', 'NIEDEROESTERREICH', 'OBEROESTERREICH', 'STEIERMARK', 'TIROL', 'KAERNTEN', 'SALZBURG', 'VORARLBERG', 'BURGENLAND'];
	/**
	 * 0.92.15: Bundesländer für deutsche Niederlassungen (Kürzel nach ISO 3166-2:DE ohne „DE-“). Optional; ist eines gewählt,
	 * sucht die App Behördenvorlagen zuerst im Vorlagen-Unterordner DE/<Kürzel>/ (z. B. DE/HB/) und nimmt sonst die
	 * bundesweite Fassung.
	 */
	private const DE_STATES = [
		'BW' => 'Baden-Württemberg', 'BY' => 'Bayern', 'BE' => 'Berlin', 'BB' => 'Brandenburg', 'HB' => 'Bremen', 'HH' => 'Hamburg',
		'HE' => 'Hessen', 'MV' => 'Mecklenburg-Vorpommern', 'NI' => 'Niedersachsen', 'NW' => 'Nordrhein-Westfalen', 'RP' => 'Rheinland-Pfalz',
		'SL' => 'Saarland', 'SN' => 'Sachsen', 'ST' => 'Sachsen-Anhalt', 'SH' => 'Schleswig-Holstein', 'TH' => 'Thüringen',
	];
	private const STATE_LABELS = [
		'WIEN' => 'Wien', 'NIEDEROESTERREICH' => 'Niederösterreich', 'OBEROESTERREICH' => 'Oberösterreich',
		'STEIERMARK' => 'Steiermark', 'TIROL' => 'Tirol', 'KAERNTEN' => 'Kärnten', 'SALZBURG' => 'Salzburg',
		'VORARLBERG' => 'Vorarlberg', 'BURGENLAND' => 'Burgenland',
	];

	public function __construct(
		private IDBConnection $db,
	) {
	}

	public function profiles(): array {
		$this->ensureSeedData();
		$query = $this->db->getQueryBuilder();
		$rows = $query->select('*')->from('bestatter_country_profiles')->orderBy('country_code', 'ASC')->executeQuery()->fetchAllAssociative();
		// 0.92.10: Deutschland zuerst (Heimatmarkt), danach alphabetisch nach Ländercode.
		usort($rows, static fn (array $a, array $b): int => [(string)$a['country_code'] !== 'DE', (string)$a['country_code']] <=> [(string)$b['country_code'] !== 'DE', (string)$b['country_code']]);
		return array_map(fn (array $row): array => $this->map($row), $rows);
	}

	public function profile(string $countryCode): array {
		$countryCode = strtoupper(trim($countryCode));
		foreach ($this->profiles() as $profile) {
			if ($profile['countryCode'] === $countryCode) {
				return $profile;
			}
		}
		throw new \InvalidArgumentException('Das ausgewählte Länderprofil wird nicht unterstützt.');
	}

	/** Rates accepted by the shared catalog. Country-specific mapping follows in a later schema step. */
	public function allowedVatRates(): array {
		$rates = [];
		foreach ($this->profiles() as $profile) {
			if (!$profile['ready']) {
				continue;
			}
			foreach ($profile['vatRates'] as $rate) {
				if ((float)$rate === (float)(int)$rate) {
					$rates[(string)(int)$rate] = (int)$rate;
				}
			}
		}
		sort($rates, SORT_NUMERIC);
		return $rates;
	}

	public function save(string $countryCode, array $data): array {
		$current = $this->profile($countryCode);
		$rates = array_values(array_unique(array_map(static fn (mixed $value): float => (float)str_replace(',', '.', trim((string)$value)), (array)($data['vatRates'] ?? $current['vatRates']))));
		sort($rates, SORT_NUMERIC);
		if ($rates === [] || count($rates) > 12 || min($rates) < 0 || max($rates) > 100) {
			throw new \InvalidArgumentException('Bitte gültige Mehrwertsteuersätze zwischen 0 und 100 Prozent angeben.');
		}
		$invoiceProfile = strtoupper(trim((string)($data['invoiceProfile'] ?? $current['invoiceProfile'])));
		$paymentQrStandard = strtoupper(trim((string)($data['paymentQrStandard'] ?? $current['paymentQrStandard'])));
		if (!in_array($invoiceProfile, self::INVOICE_PROFILES, true)) {
			throw new \InvalidArgumentException('Das Rechnungsprofil wird noch nicht unterstützt.');
		}
		if (!in_array($paymentQrStandard, self::PAYMENT_QR_STANDARDS, true)) {
			throw new \InvalidArgumentException('Der Zahlungs-QR-Standard wird noch nicht unterstützt.');
		}
		$query = $this->db->getQueryBuilder();
		$query->update('bestatter_country_profiles')
			->set('vat_rates', $query->createNamedParameter(json_encode($rates, JSON_THROW_ON_ERROR)))
			->set('default_invoice_profile', $query->createNamedParameter($invoiceProfile))
			->set('default_payment_qr', $query->createNamedParameter($paymentQrStandard))
			->set('updated_at', $query->createNamedParameter(date('c')))
			->where($query->expr()->eq('country_code', $query->createNamedParameter(strtoupper($countryCode))))
			->executeStatement();
		return $this->profile($countryCode);
	}

	public function validateBranchProfile(array $data): array {
		$countryCode = strtoupper(trim((string)($data['countryCode'] ?? 'DE')));
		$profile = $this->profile($countryCode);
		if (!$profile['ready']) {
			throw new \InvalidArgumentException('Das Länderprofil ' . $profile['name'] . ' ist vorbereitet, aber noch nicht für produktive Vorgänge freigegeben.');
		}
		$invoiceProfile = strtoupper(trim((string)($data['invoiceProfile'] ?? $profile['invoiceProfile'])));
		$paymentQrStandard = strtoupper(trim((string)($data['paymentQrStandard'] ?? $profile['paymentQrStandard'])));
		if (!in_array($invoiceProfile, self::INVOICE_PROFILES, true)) {
			throw new \InvalidArgumentException('Ungültiges Rechnungsprofil der Niederlassung.');
		}
		if (!in_array($paymentQrStandard, self::PAYMENT_QR_STANDARDS, true)) {
			throw new \InvalidArgumentException('Ungültiger Zahlungs-QR-Standard der Niederlassung.');
		}
		$federalState = strtoupper(trim((string)($data['federalState'] ?? '')));
		if ($countryCode === 'AT' && !in_array($federalState, self::AT_STATES, true)) {
			throw new \InvalidArgumentException('Für eine österreichische Niederlassung muss ein gültiges Bundesland gewählt werden.');
		}
		// 0.92.15: Für Deutschland ist das Bundesland optional (Länderfassungen der Behördenvorlagen).
		if ($countryCode === 'DE' && $federalState !== '' && !isset(self::DE_STATES[$federalState])) {
			throw new \InvalidArgumentException('Das Bundesland „' . $federalState . '“ ist für eine deutsche Niederlassung nicht bekannt. Bitte ein Bundesland aus der Liste wählen oder das Feld leer lassen.');
		}
		if (!in_array($countryCode, ['AT', 'DE'], true)) {
			$federalState = '';
		}
		return compact('countryCode', 'invoiceProfile', 'paymentQrStandard', 'federalState');
	}

	public function federalStates(string $countryCode): array {
		$labels = match (strtoupper(trim($countryCode))) {
			'AT' => self::STATE_LABELS,
			'DE' => self::DE_STATES,
			default => [],
		};
		return array_map(static fn (string $key, string $label): array => ['key' => $key, 'label' => $label], array_keys($labels), array_values($labels));
	}

	/** 0.92.15: Bezeichnung des Bundeslands einer Niederlassung (leer, wenn keines gewählt ist). */
	public static function federalStateLabel(string $countryCode, string $federalState): string {
		$federalState = strtoupper(trim($federalState));
		return match (strtoupper(trim($countryCode))) {
			'AT' => self::STATE_LABELS[$federalState] ?? '',
			'DE' => self::DE_STATES[$federalState] ?? '',
			default => '',
		};
	}

	/**
	 * Vorlagen-Namensraum der Niederlassung: „DE“, „DE/HB“, „AT/WIEN“ … Dokumente suchen ihre Vorlage zuerst in diesem
	 * Unterordner des Vorlagenordners. Für Deutschland mit Bundesland ab 0.92.15 „DE/<Kürzel>“ (Rückfall auf die bundesweite Fassung).
	 */
	public function templateNamespace(array $branch): string {
		$code = strtoupper((string)($branch['countryCode'] ?? 'DE'));
		$profile = $this->profile($code);
		$namespace = (string)$profile['templateNamespace'];
		$state = strtoupper(trim((string)($branch['federalState'] ?? '')));
		if ($state !== '' && self::federalStateLabel($code, $state) !== '') {
			$namespace .= '/' . $state;
		}
		return $namespace;
	}

	private function ensureSeedData(): void {
		foreach (self::DEFAULTS as $code => $default) {
			$query = $this->db->getQueryBuilder();
			$exists = $query->select('id')->from('bestatter_country_profiles')->where($query->expr()->eq('country_code', $query->createNamedParameter($code)))->executeQuery()->fetchOne();
			if ($exists !== false) {
				continue;
			}
			$query = $this->db->getQueryBuilder();
			$query->insert('bestatter_country_profiles')->values([
				'country_code' => $query->createNamedParameter($code), 'name' => $query->createNamedParameter($default['name']),
				'vat_rates' => $query->createNamedParameter(json_encode($default['vatRates'], JSON_THROW_ON_ERROR)),
				'default_invoice_profile' => $query->createNamedParameter($default['invoiceProfile']),
				'default_payment_qr' => $query->createNamedParameter($default['paymentQrStandard']),
				'template_namespace' => $query->createNamedParameter($default['templateNamespace']),
				'ready' => $query->createNamedParameter($default['ready'] ? 1 : 0), 'created_at' => $query->createNamedParameter(date('c')), 'updated_at' => $query->createNamedParameter(date('c')),
			])->executeStatement();
		}
	}

	private function map(array $row): array {
		$rates = json_decode((string)$row['vat_rates'], true);
		return [
			'id' => (int)$row['id'], 'countryCode' => (string)$row['country_code'], 'name' => (string)$row['name'],
			'vatRates' => is_array($rates) ? array_values($rates) : [], 'invoiceProfile' => (string)$row['default_invoice_profile'],
			'paymentQrStandard' => (string)$row['default_payment_qr'], 'templateNamespace' => (string)$row['template_namespace'],
			'ready' => (bool)$row['ready'], 'federalStates' => $this->federalStates((string)$row['country_code']),
		];
	}
}
