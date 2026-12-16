<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\Http\Client\IClientService;
use OCP\ICache;
use OCP\ICacheFactory;
use OCP\IConfig;

/**
 * Privacy-conscious public organisation lookup for the assistant.
 *
 * Only the explicitly supplied organisation/location query leaves Nextcloud.
 * Case data is never added. Results are proposals and must be confirmed before
 * ContactService writes them to a user's address book.
 *
 * 0.92.12: Die Nutzungsregeln des öffentlichen Nominatim-Dienstes werden eingehalten – höchstens eine Anfrage je
 * Sekunde für die ganze Installation, gleiche Suchen 24 Stunden aus dem Zwischenspeicher, eindeutige Kennung der App
 * (User-Agent mit Projektadresse, optional Kontakt-E-Mail) und Quellenangabe „© OpenStreetMap-Mitwirkende“.
 */
class AssistantResearchService {
	private const DEFAULT_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
	private const STATUS_ENDPOINT = 'https://nominatim.openstreetmap.org/status';
	private const PROJECT_URL = 'https://github.com/zeezee300/bestatter';
	public const SOURCE_NAME = 'OpenStreetMap/Nominatim';
	public const ATTRIBUTION = '© OpenStreetMap-Mitwirkende, Lizenz ODbL';
	public const ATTRIBUTION_URL = 'https://www.openstreetmap.org/copyright';
	/** Mindestabstand zwischen zwei Anfragen der Installation (Nominatim: höchstens 1 Anfrage je Sekunde). */
	private const MIN_INTERVAL_MS = 1100;
	private const CACHE_TTL = 86_400;
	/** Ein erfolgreicher Abruf gilt für die Systemprüfung so lange als Nachweis der Erreichbarkeit. */
	private const REACHABILITY_TTL = 21_600;
	/**
	 * 0.92.12: Öffentliche Stellen, die der Assistent recherchieren kann (Wortanfänge, Groß-/Kleinschreibung egal).
	 * Zusammengesetzte Wörter wie „Bürgeramt“ oder „Kirchengemeinde“ werden über den Wortanfang erkannt.
	 */
	public const ORGANIZATION_WORDS = 'standesamt|friedhof|friedhöfe|krematorium|krematorien|behörde|amtsgericht|nachlassgericht|gericht|gesundheitsamt|ordnungsamt|bürgeramt|buergeramt|rathaus|stadtverwaltung|gemeindeverwaltung|pfarramt|pfarrei|kirchengemeinde|kirche|gemeindehaus|krankenhaus|klinikum|klinik|pflegeheim|seniorenheim|seniorenzentrum|hospiz|trauerhalle|friedhofskapelle|kapelle|feierhalle|bestattungsamt|friedhofsverwaltung|friedhofsamt';

	private ?ICache $cache = null;

	public function __construct(
		private IClientService $clients,
		private IConfig $config,
		private ContactService $contacts,
		private ?ICacheFactory $cacheFactory = null,
	) {
	}

	public function searchOrganizations(string $query): array {
		if (!$this->enabled()) {
			throw new \InvalidArgumentException('Die Internetrecherche ist administrativ noch nicht freigegeben.');
		}
		$query = trim(preg_replace('/\s+/u', ' ', $query) ?? $query);
		if (mb_strlen($query) < 3 || mb_strlen($query) > 180) {
			throw new \InvalidArgumentException('Bitte Organisation und Ort für die Recherche genauer angeben.');
		}
		$endpoint = trim($this->config->getAppValue(Application::APP_ID, 'assistant_research_endpoint', self::DEFAULT_ENDPOINT));
		if ($endpoint !== self::DEFAULT_ENDPOINT) {
			throw new \RuntimeException('Der konfigurierte Rechercheendpunkt ist nicht freigegeben.');
		}
		$cacheKey = 'search-' . sha1(mb_strtolower($query));
		$cached = $this->cache()?->get($cacheKey);
		$fromCache = is_array($cached) && is_array($cached['rows'] ?? null);
		if ($fromCache) {
			$rows = $cached['rows'];
			$retrievedAt = (string)($cached['retrievedAt'] ?? date(DATE_ATOM));
		} else {
			$parameters = ['q' => $query, 'format' => 'jsonv2', 'addressdetails' => 1, 'limit' => 5, 'countrycodes' => 'de'];
			$email = $this->contactEmail();
			if ($email !== '') {
				$parameters['email'] = $email;
			}
			try {
				$this->throttle();
				$response = $this->clients->newClient()->get($endpoint, [
					'query' => $parameters,
					'headers' => ['Accept' => 'application/json', 'Accept-Language' => 'de', 'User-Agent' => $this->userAgent()],
					'timeout' => 12,
				]);
				$rows = json_decode($response->getBody(), true, 512, JSON_THROW_ON_ERROR);
			} catch (\Throwable $error) {
				$this->remember('error', $this->errorText($error));
				throw new \RuntimeException('Die Organisationsrecherche ist derzeit nicht erreichbar.', 0, $error);
			}
			$this->remember('ok', '');
			if (!is_array($rows)) {
				return [];
			}
			$retrievedAt = date(DATE_ATOM);
			$this->cache()?->set($cacheKey, ['rows' => $rows, 'retrievedAt' => $retrievedAt], self::CACHE_TTL);
		}
		$result = [];
		foreach ($rows as $row) {
			if (!is_array($row)) {
				continue;
			}
			$address = is_array($row['address'] ?? null) ? $row['address'] : [];
			$name = trim((string)($row['name'] ?? $address['office'] ?? $address['amenity'] ?? ''));
			if ($name === '') {
				$name = trim(explode(',', (string)($row['display_name'] ?? ''), 2)[0]);
			}
			if ($name === '') {
				continue;
			}
			$streetName = trim((string)($address['road'] ?? $address['pedestrian'] ?? $address['square'] ?? ''));
			$houseNumber = trim((string)($address['house_number'] ?? ''));
			$city = trim((string)($address['city'] ?? $address['town'] ?? $address['municipality'] ?? $address['village'] ?? ''));
			$osmType = strtolower((string)($row['osm_type'] ?? ''));
			$osmId = preg_replace('/\D/', '', (string)($row['osm_id'] ?? ''));
			$sourceUrl = in_array($osmType, ['node', 'way', 'relation'], true) && $osmId !== ''
				? 'https://www.openstreetmap.org/' . $osmType . '/' . $osmId
				: 'https://www.openstreetmap.org/search?query=' . rawurlencode($query);
			$candidate = [
				'title' => $name,
				'street' => trim($streetName . ' ' . $houseNumber),
				'postalCode' => trim((string)($address['postcode'] ?? '')),
				'city' => $city,
				'country' => trim((string)($address['country'] ?? 'Deutschland')) ?: 'Deutschland',
				'phone' => '', 'email' => '', 'url' => '',
				'categories' => $this->categories($query),
				'sourceName' => self::SOURCE_NAME,
				'sourceUrl' => $sourceUrl,
				'retrievedAt' => $retrievedAt,
				'attribution' => self::ATTRIBUTION,
				'attributionUrl' => self::ATTRIBUTION_URL,
				'fromCache' => $fromCache,
				'displayName' => trim((string)($row['display_name'] ?? $name)),
				'needsOfficialVerification' => true,
			];
			$candidate['duplicates'] = $this->contacts->duplicates($candidate['title'], $candidate);
			$result[] = $candidate;
		}
		return $result;
	}

	public function enabled(): bool {
		return filter_var($this->config->getAppValue(Application::APP_ID, 'assistant_web_research_enabled', 'no'), FILTER_VALIDATE_BOOLEAN);
	}

	/** 0.92.12: optionale Kontakt-E-Mail, die Nominatim bei Rückfragen zur Nutzung verwenden kann. */
	public function contactEmail(): string {
		$email = trim($this->config->getAppValue(Application::APP_ID, 'assistant_research_contact', ''));
		return filter_var($email, FILTER_VALIDATE_EMAIL) !== false ? $email : '';
	}

	public function userAgent(): string {
		return 'Nextcloud-Bestatter/' . Application::VERSION . ' (+' . self::PROJECT_URL . ')';
	}

	/**
	 * 0.92.12: Erreichbarkeit für die Systemprüfung. Ein erfolgreicher Abruf der letzten sechs Stunden genügt als Nachweis;
	 * sonst wird – höchstens einmal je Aufruf und gedrosselt – die Statusseite von Nominatim abgefragt.
	 * @return array{status: string, message: string, checkedAt: string, error: string, probed: bool}
	 */
	public function reachability(bool $probe = true): array {
		$lastOk = (int)$this->config->getAppValue(Application::APP_ID, 'assistant_research_last_ok', '0');
		$lastErrorAt = (int)$this->config->getAppValue(Application::APP_ID, 'assistant_research_last_error_at', '0');
		$lastError = $this->config->getAppValue(Application::APP_ID, 'assistant_research_last_error', '');
		if ($lastOk > 0 && $lastOk >= $lastErrorAt && time() - $lastOk < self::REACHABILITY_TTL) {
			return ['status' => 'OK', 'message' => 'Letzter erfolgreicher Abruf ' . LocalTime::format('d.m.Y H:i', $lastOk) . ' Uhr.', 'checkedAt' => date(DATE_ATOM, $lastOk), 'error' => '', 'probed' => false];
		}
		if (!$probe) {
			return $lastErrorAt > $lastOk
				? ['status' => 'ERROR', 'message' => 'Letzter Abruf fehlgeschlagen: ' . $lastError, 'checkedAt' => date(DATE_ATOM, $lastErrorAt), 'error' => $lastError, 'probed' => false]
				: ['status' => 'UNKNOWN', 'message' => 'Noch nicht geprüft.', 'checkedAt' => '', 'error' => '', 'probed' => false];
		}
		try {
			$this->throttle();
			$response = $this->clients->newClient()->get(self::STATUS_ENDPOINT, [
				'query' => ['format' => 'json'],
				'headers' => ['Accept' => 'application/json', 'User-Agent' => $this->userAgent()],
				'timeout' => 6,
			]);
			$status = json_decode($response->getBody(), true, 16, JSON_THROW_ON_ERROR);
			if (!is_array($status) || (int)($status['status'] ?? -1) !== 0) {
				throw new \RuntimeException('Nominatim meldet einen gestörten Dienst: ' . (string)(is_array($status) ? ($status['message'] ?? 'unbekannt') : 'keine gültige Antwort'));
			}
		} catch (\Throwable $error) {
			$text = $this->errorText($error);
			$this->remember('error', $text);
			return ['status' => 'ERROR', 'message' => 'OpenStreetMap (Nominatim) ist vom Nextcloud-Server aus nicht erreichbar: ' . $text, 'checkedAt' => date(DATE_ATOM), 'error' => $text, 'probed' => true];
		}
		$this->remember('ok', '');
		return ['status' => 'OK', 'message' => 'Die Statusseite von OpenStreetMap (Nominatim) antwortet.', 'checkedAt' => date(DATE_ATOM), 'error' => '', 'probed' => true];
	}

	/** Höchstens eine Anfrage je Sekunde für die ganze Installation (Nutzungsregel des öffentlichen Nominatim-Dienstes). */
	private function throttle(): void {
		$now = (int)floor(microtime(true) * 1000);
		$last = (int)$this->config->getAppValue(Application::APP_ID, 'assistant_research_last_request', '0');
		$wait = self::MIN_INTERVAL_MS - ($now - $last);
		if ($wait > 0) {
			usleep(min($wait, self::MIN_INTERVAL_MS) * 1000);
			$now = (int)floor(microtime(true) * 1000);
		}
		$this->config->setAppValue(Application::APP_ID, 'assistant_research_last_request', (string)$now);
	}

	private function remember(string $result, string $error): void {
		if ($result === 'ok') {
			$this->config->setAppValue(Application::APP_ID, 'assistant_research_last_ok', (string)time());
			return;
		}
		$this->config->setAppValue(Application::APP_ID, 'assistant_research_last_error_at', (string)time());
		$this->config->setAppValue(Application::APP_ID, 'assistant_research_last_error', mb_substr($error, 0, 300));
	}

	private function errorText(\Throwable $error): string {
		$message = trim(preg_replace('/\s+/u', ' ', $error->getMessage()) ?? '');
		// Keine Zugangsdaten aus Proxy-Adressen in Meldungen übernehmen.
		$message = preg_replace('#(https?://)[^/@\s]+@#i', '$1***@', $message) ?? $message;
		return $message !== '' ? mb_substr($message, 0, 300) : get_class($error);
	}

	private function cache(): ?ICache {
		if ($this->cache === null && $this->cacheFactory !== null) {
			try {
				$this->cache = $this->cacheFactory->createDistributed('bestatter-research');
			} catch (\Throwable) {
				$this->cacheFactory = null;
			}
		}
		return $this->cache;
	}

	/**
	 * 0.92.12: Kategorien in der Mehrzahl wie in den Auswahllisten der Stammdaten und Abmeldungen („Standesämter“,
	 * „Friedhöfe“). Vorher „Standesamt“/„Friedhof“ – übernommene Treffer erschienen dort nicht.
	 */
	private function categories(string $query): string {
		return match (true) {
			preg_match('/standesamt/iu', $query) === 1 => 'Standesämter,Behörden',
			preg_match('/krematori/iu', $query) === 1 => 'Krematorien',
			preg_match('/friedhof|friedhöfe|trauerhalle|feierhalle|kapelle/iu', $query) === 1 => 'Friedhöfe',
			preg_match('/gericht/iu', $query) === 1 => 'Gerichte,Behörden',
			preg_match('/pfarr|kirche/iu', $query) === 1 => 'Kirchen',
			preg_match('/krankenhaus|klinik|pflegeheim|seniorenheim|seniorenzentrum|hospiz/iu', $query) === 1 => 'Kliniken und Heime',
			preg_match('/amt|behörde|rathaus|verwaltung/iu', $query) === 1 => 'Behörden',
			default => 'Organisationen',
		};
	}
}
