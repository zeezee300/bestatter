<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\IConfig;

/**
 * 0.92.13: Anlagevorlagen (Customizing → Anlagevorlagen).
 *
 * Eine Anlagevorlage beschreibt, womit ein neuer Sterbefall, Auftrag oder eine neue Vorsorge startet – zum Beispiel „Feuerbestattung mit
 * Urnentrauerfeier“: Bestattungsvariante (bei Vorsorgen der Wunsch), Trauerfeier ja/nein, bei Aufträgen die Auftragsart, dazu Leistungen bzw. Pakete
 * aus dem Leistungskatalog und auf Wunsch die typischen Fremdkosten. Der Anlage-Dialog setzt Variante und Trauerfeier in
 * den Stammdaten; die Leistungen übernimmt applyToCase() als Positionen des noch nicht festgeschriebenen Auftrags.
 *
 * Gespeichert als App-Wert `creation_templates` (in der Sicherung enthalten), austauschbar über das Einrichtungspaket
 * (einstellungen/Anlagevorlagen.json). Ohne gespeicherte Liste gibt es keine Vorlagen – der Dialog bietet dann nur
 * „Ohne Vorlage“ an.
 */
class CreationTemplateService {
	public const CONFIG_KEY = 'creation_templates';
	public const EXCHANGE_FORMAT = 'bestatter-creation-templates';
	public const CASE_KINDS = [CaseKinds::DEATH, CaseKinds::ORDER, CaseKinds::PRECARE];
	public const CEREMONY = ['' => 'nicht festlegen', '1' => 'mit Trauerfeier', '0' => 'ohne Trauerfeier'];
	private const MAX_TEMPLATES = 60;
	private const MAX_ARTICLES = 40;
	/** @var list<array>|null */
	private ?array $cache = null;

	public function __construct(
		private ?IConfig $config = null,
		private ?ArticleService $articles = null,
		private ?TypicalCostService $typicalCosts = null,
		private ?CaseService $cases = null,
		private ?CustomizingService $customizing = null,
		private ?OrderTypeService $orderTypes = null,
		private ?TeamService $team = null,
		private ?AuditService $audit = null,
	) {
	}

	/** @return list<array{key:string,label:string,description:string,caseKinds:list<string>,orderType:string,burialVariantCode:string,withCeremony:string,articles:list<array{article:string,quantity:float}>,typicalCosts:bool,active:bool,sortOrder:int}> */
	public function all(): array {
		if ($this->cache !== null) {
			return $this->cache;
		}
		$raw = json_decode((string)($this->config?->getAppValue(Application::APP_ID, self::CONFIG_KEY, '') ?? ''), true);
		$templates = [];
		foreach (is_array($raw) && is_array($raw['templates'] ?? null) ? $raw['templates'] : [] as $index => $item) {
			if (!is_array($item)) {
				continue;
			}
			try {
				$templates[] = self::normalizeTemplate($item, (int)$index);
			} catch (\InvalidArgumentException) {
				continue;
			}
		}
		return $this->cache = $templates;
	}

	public function byKey(string $key): ?array {
		foreach ($this->all() as $template) {
			if ($template['key'] === strtoupper(trim($key))) {
				return $template;
			}
		}
		return null;
	}

	/**
	 * Auswahl im Anlage-Dialog (Startdaten): nur aktive Vorlagen, mit aufgelösten Artikelbezeichnungen und dem Text der
	 * Bestattungsvariante, damit der Dialog zeigen kann, was die Vorlage bewirkt.
	 */
	public function selection(): array {
		$articles = $this->articlesByNumber();
		$variants = $this->variantLabels();
		$result = [];
		foreach ($this->all() as $template) {
			if (!$template['active']) {
				continue;
			}
			$result[] = $this->describe($template, $articles, $variants);
		}
		return ['templates' => $result];
	}

	/** Customizing: Liste samt Auswahlwerten (Varianten, Auftragsarten, Artikel) und Berechtigung. */
	public function settings(): array {
		$articles = $this->articlesByNumber();
		$variants = $this->variantLabels();
		return [
			'templates' => array_map(fn (array $template): array => $this->describe($template, $articles, $variants), $this->all()),
			'variants' => array_map(static fn (string $code, string $label): array => ['value' => $code, 'label' => $label], array_keys($variants), array_values($variants)),
			'orderTypes' => array_map(static fn (array $type): array => ['key' => $type['key'], 'label' => $type['label'], 'active' => $type['active']], $this->orderTypes?->all() ?? []),
			'articles' => array_values(array_map(static fn (array $article): array => ['articleNumber' => (string)$article['articleNumber'], 'shortName' => (string)($article['shortName'] ?? ''), 'articleType' => (string)($article['articleType'] ?? ''), 'active' => !empty($article['active'])], $articles)),
			'ceremonyOptions' => self::CEREMONY,
			'canEdit' => $this->team?->isBestatterAdmin() ?? false,
		];
	}

	/** Speichert die Liste (Bestatter-Administration). Verweise auf Varianten, Auftragsarten und Artikel werden geprüft. */
	public function save(array $input, bool $fromPackage = false): array {
		$this->team?->requireBestatterAdmin();
		$templates = [];
		$keys = [];
		foreach (array_values((array)($input['templates'] ?? [])) as $index => $raw) {
			if (!is_array($raw)) {
				continue;
			}
			if (trim((string)($raw['key'] ?? '')) === '' && trim((string)($raw['label'] ?? '')) === '') {
				continue;
			}
			$template = self::normalizeTemplate($raw, $index);
			if (isset($keys[$template['key']])) {
				throw new \InvalidArgumentException('Der Schlüssel „' . $template['key'] . '“ kommt doppelt vor.');
			}
			$keys[$template['key']] = true;
			$templates[] = $fromPackage ? $this->dropUnknownReferences($template) : $this->assertReferences($template);
		}
		if (count($templates) > self::MAX_TEMPLATES) {
			throw new \InvalidArgumentException('Höchstens ' . self::MAX_TEMPLATES . ' Anlagevorlagen.');
		}
		usort($templates, static fn (array $left, array $right): int => [$left['sortOrder'], $left['label']] <=> [$right['sortOrder'], $right['label']]);
		$this->config?->setAppValue(Application::APP_ID, self::CONFIG_KEY, json_encode(['templates' => $templates], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		$this->cache = null;
		$this->audit?->logSystem('CREATION_TEMPLATES', 'UPDATED', ['templates' => array_column($templates, 'key')]);
		return $this->settings();
	}

	/**
	 * Übernimmt die Leistungen einer Vorlage in einen gerade angelegten Fall: Artikel bzw. Pakete der Vorlage und – bei
	 * Sterbefällen, wenn die Vorlage es vorsieht – die fehlenden typischen Fremdkosten. Nur solange der Fall noch keine
	 * eigenen Positionen hat; vorhandene Positionen werden nie überschrieben. Der Auftrag bleibt ein Entwurf.
	 * @return array{applied:int, typicalCosts:int, skipped:list<string>, template:string}
	 */
	public function applyToCase(int $caseId, string $key): array {
		$template = $this->byKey($key);
		if ($template === null || !$template['active']) {
			throw new \InvalidArgumentException('Die Anlagevorlage „' . $key . '“ ist nicht eingerichtet oder nicht aktiv.');
		}
		$articles = $this->articles ?? throw new \RuntimeException('Der Leistungskatalog ist nicht verfügbar.');
		$case = $this->cases?->getCase($caseId) ?? throw new \RuntimeException('Der Fall ist nicht verfügbar.');
		$kind = (string)($case['caseKind'] ?? CaseKinds::DEATH);
		if (!in_array($kind, $template['caseKinds'], true)) {
			throw new \InvalidArgumentException('Die Anlagevorlage „' . $template['label'] . '“ gilt nicht für ' . (CaseKinds::PLURAL_LABELS[$kind] ?? $kind) . '.');
		}
		$current = $articles->caseServices($caseId);
		foreach ($current['items'] ?? [] as $item) {
			if (($item['origin'] ?? '') !== 'INCOMING_INVOICE' && ($item['serviceStatus'] ?? '') !== 'STORNIERT') {
				throw new \InvalidArgumentException('Der Fall hat bereits Leistungen. Die Vorlage wird nur bei der Anlage übernommen.');
			}
		}
		$byNumber = $this->articlesByNumber();
		$selections = [];
		$skipped = [];
		foreach ($template['articles'] as $entry) {
			$article = $byNumber[strtoupper($entry['article'])] ?? null;
			if ($article === null || empty($article['active'])) {
				$skipped[] = $entry['article'];
				continue;
			}
			$id = (int)$article['id'];
			if (isset($selections[$id])) {
				$selections[$id]['quantity'] += $entry['quantity'];
				continue;
			}
			$selections[$id] = ['articleId' => $id, 'quantity' => $entry['quantity']];
		}
		$typical = 0;
		if ($template['typicalCosts'] && $kind === CaseKinds::DEATH && $this->typicalCosts !== null) {
			// 0.92.21: Fremdkosten, die ein übernommenes Paket schon als Bestandteil enthält (z. B. Einäscherung), nicht zusätzlich buchen.
			$contained = self::packageComponentIds($byNumber, array_keys($selections));
			foreach ($this->typicalCosts->check($case, ['items' => []])['missing'] ?? [] as $entry) {
				$id = (int)($entry['articleId'] ?? 0);
				if ($id <= 0 || isset($selections[$id]) || isset($contained[$id])) {
					continue;
				}
				$selections[$id] = ['articleId' => $id, 'quantity' => (float)($entry['quantity'] ?? 1)];
				$typical++;
			}
		}
		if ($selections !== []) {
			$articles->saveCaseServices($caseId, array_values($selections));
		}
		$this->audit?->log($caseId, 'CREATION_TEMPLATE', null, 'APPLIED', null, ['template' => $template['key'], 'positions' => count($selections), 'typicalCosts' => $typical, 'skipped' => $skipped]);
		return ['applied' => count($selections), 'typicalCosts' => $typical, 'skipped' => $skipped, 'template' => $template['label']];
	}

	/**
	 * 0.92.21: Artikel, die als fester oder vorgewählter Bestandteil in einem der gewählten Pakete stecken.
	 * @param array<string, array> $byNumber Artikel nach Artikelnummer
	 * @param list<int> $selectedIds
	 * @return array<int, true>
	 */
	public static function packageComponentIds(array $byNumber, array $selectedIds): array {
		$selected = array_flip(array_map('intval', $selectedIds));
		$ids = [];
		foreach ($byNumber as $article) {
			if (!isset($selected[(int)($article['id'] ?? 0)]) || ($article['articleType'] ?? '') !== 'PAKET') {
				continue;
			}
			foreach (($article['components'] ?? []) as $component) {
				$optionalAlternative = (string)($component['altGroup'] ?? '') !== '' && empty($component['isDefault']);
				if ((int)($component['articleId'] ?? 0) > 0 && !$optionalAlternative) {
					$ids[(int)$component['articleId']] = true;
				}
			}
		}
		return $ids;
	}

	/** @return array{key:string,label:string,description:string,caseKinds:list<string>,orderType:string,burialVariantCode:string,withCeremony:string,articles:list<array{article:string,quantity:float}>,typicalCosts:bool,active:bool,sortOrder:int} */
	public static function normalizeTemplate(array $raw, int $index = 0): array {
		$label = trim((string)($raw['label'] ?? ''));
		$key = strtoupper(trim((string)($raw['key'] ?? '')));
		if ($key === '' && $label !== '') {
			$key = OrderTypeService::keyFromLabel($label);
		}
		if (!preg_match('/^[A-Z][A-Z0-9_]{1,59}$/', $key)) {
			throw new \InvalidArgumentException('Der Schlüssel der Anlagevorlage „' . ($label !== '' ? $label : $key) . '“ ist ungültig (Großbuchstaben, Ziffern, Unterstrich).');
		}
		if ($label === '' || mb_strlen($label) > 80) {
			throw new \InvalidArgumentException('Bitte eine Bezeichnung (höchstens 80 Zeichen) für die Anlagevorlage „' . $key . '“ angeben.');
		}
		$kinds = [];
		foreach (is_array($raw['caseKinds'] ?? null) ? $raw['caseKinds'] : explode(',', (string)($raw['caseKinds'] ?? '')) as $kind) {
			$kind = strtoupper(trim((string)$kind));
			if (in_array($kind, self::CASE_KINDS, true) && !in_array($kind, $kinds, true)) {
				$kinds[] = $kind;
			}
		}
		if ($kinds === []) {
			$kinds = [CaseKinds::DEATH];
		}
		$ceremony = (string)($raw['withCeremony'] ?? '');
		if ($ceremony === 'true') {
			$ceremony = '1';
		} elseif ($ceremony === 'false') {
			$ceremony = '0';
		}
		if (!array_key_exists($ceremony, self::CEREMONY)) {
			throw new \InvalidArgumentException('Anlagevorlage „' . $label . '“: Trauerfeier bitte mit Ja, Nein oder „nicht festlegen“ angeben.');
		}
		$variant = strtoupper(trim((string)($raw['burialVariantCode'] ?? '')));
		if ($variant !== '' && !preg_match('/^[A-Z][A-Z0-9_]*$/', $variant)) {
			throw new \InvalidArgumentException('Anlagevorlage „' . $label . '“: Die Bestattungsvariante „' . $variant . '“ ist ungültig.');
		}
		$orderType = strtoupper(trim((string)($raw['orderType'] ?? '')));
		if ($orderType !== '' && !preg_match('/^[A-Z][A-Z0-9_]{1,59}$/', $orderType)) {
			throw new \InvalidArgumentException('Anlagevorlage „' . $label . '“: Die Auftragsart „' . $orderType . '“ ist ungültig.');
		}
		$articles = [];
		foreach (array_values(array_filter((array)($raw['articles'] ?? []), 'is_array')) as $entry) {
			$number = strtoupper(trim((string)($entry['article'] ?? $entry['articleNumber'] ?? '')));
			if ($number === '') {
				continue;
			}
			if (!preg_match('/^[A-Z0-9_.\-\/]{1,40}$/', $number)) {
				throw new \InvalidArgumentException('Anlagevorlage „' . $label . '“: Die Artikelnummer „' . $number . '“ ist ungültig.');
			}
			$quantity = round((float)str_replace(',', '.', (string)($entry['quantity'] ?? 1)), 3);
			if ($quantity <= 0 || $quantity > 9999) {
				throw new \InvalidArgumentException('Anlagevorlage „' . $label . '“: Die Menge für Artikel ' . $number . ' muss größer als 0 sein.');
			}
			$articles[] = ['article' => $number, 'quantity' => $quantity];
		}
		if (count($articles) > self::MAX_ARTICLES) {
			throw new \InvalidArgumentException('Anlagevorlage „' . $label . '“: höchstens ' . self::MAX_ARTICLES . ' Leistungen.');
		}
		return [
			'key' => $key,
			'label' => $label,
			'description' => mb_substr(trim((string)($raw['description'] ?? '')), 0, 300),
			'caseKinds' => $kinds,
			'orderType' => in_array(CaseKinds::ORDER, $kinds, true) ? $orderType : '',
			'burialVariantCode' => $variant,
			'withCeremony' => $ceremony,
			'articles' => $articles,
			'typicalCosts' => filter_var($raw['typicalCosts'] ?? false, FILTER_VALIDATE_BOOLEAN),
			'active' => !array_key_exists('active', $raw) || filter_var($raw['active'], FILTER_VALIDATE_BOOLEAN),
			'sortOrder' => (int)($raw['sortOrder'] ?? (($index + 1) * 10)),
		];
	}

	/** Einrichtungspaket: Anlagevorlagen mit Artikelnummern, Variantenschlüsseln und Auftragsarten. */
	public function exportExchange(): string {
		return json_encode(['format' => self::EXCHANGE_FORMAT, 'formatVersion' => 1, 'appVersion' => Application::VERSION, 'templates' => $this->all()],
			JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
	}

	/** @return list<array> */
	public static function parseExchange(string $content): array {
		$data = json_decode($content, true);
		if (!is_array($data) || ($data['format'] ?? '') !== self::EXCHANGE_FORMAT) {
			throw new \InvalidArgumentException('Keine Anlagevorlagen im erwarteten Format.');
		}
		$templates = [];
		foreach (array_values(array_filter((array)($data['templates'] ?? []), 'is_array')) as $index => $raw) {
			$templates[] = self::normalizeTemplate($raw, $index);
		}
		return $templates;
	}

	/** Gleiche Schlüssel werden aktualisiert, eigene Vorlagen bleiben. @return array{templates:int} */
	public function importExchange(string $content): array {
		$merged = [];
		foreach ($this->all() as $template) {
			$merged[$template['key']] = $template;
		}
		foreach (self::parseExchange($content) as $template) {
			$merged[$template['key']] = $template;
		}
		$this->save(['templates' => array_values($merged)], true);
		return ['templates' => count($this->all())];
	}

	/** Verweise, die in dieser Installation (noch) kein Ziel haben – für die Vorschau des Einrichtungspakets. @return list<string> */
	public function unknownReferences(array $template, ?callable $hasArticle = null): array {
		$missing = [];
		$variants = $this->variantLabels();
		if ($template['burialVariantCode'] !== '' && $variants !== [] && !isset($variants[$template['burialVariantCode']])) {
			$missing[] = '„' . $template['label'] . '“: Bestattungsvariante ' . $template['burialVariantCode'];
		}
		if ($template['orderType'] !== '' && $this->orderTypes !== null && $this->orderTypes->byKey($template['orderType']) === null) {
			$missing[] = '„' . $template['label'] . '“: Auftragsart ' . $template['orderType'];
		}
		$byNumber = $hasArticle === null ? $this->articlesByNumber() : [];
		foreach ($template['articles'] as $entry) {
			$known = $hasArticle !== null ? $hasArticle($entry['article']) : isset($byNumber[strtoupper($entry['article'])]);
			if (!$known) {
				$missing[] = '„' . $template['label'] . '“: Artikel ' . $entry['article'];
			}
		}
		return $missing;
	}

	private function assertReferences(array $template): array {
		$missing = $this->unknownReferences($template);
		if ($missing !== []) {
			throw new \InvalidArgumentException('Unbekannte Verweise: ' . implode('; ', $missing) . '.');
		}
		return $template;
	}

	/** Beim Einspielen eines Pakets: unbekannte Variante bzw. Auftragsart entfallen; Artikel bleiben (können mit dem Katalog nachkommen). */
	private function dropUnknownReferences(array $template): array {
		$variants = $this->variantLabels();
		if ($template['burialVariantCode'] !== '' && $variants !== [] && !isset($variants[$template['burialVariantCode']])) {
			$template['burialVariantCode'] = '';
		}
		if ($template['orderType'] !== '' && $this->orderTypes !== null && $this->orderTypes->byKey($template['orderType']) === null) {
			$template['orderType'] = '';
		}
		return $template;
	}

	private function describe(array $template, array $articles, array $variants): array {
		$lines = [];
		foreach ($template['articles'] as $entry) {
			$article = $articles[strtoupper($entry['article'])] ?? null;
			$lines[] = $entry + [
				'title' => (string)($article['shortName'] ?? ''),
				'articleType' => (string)($article['articleType'] ?? ''),
				'known' => $article !== null,
				'active' => $article !== null && !empty($article['active']),
			];
		}
		return array_merge($template, [
			'articles' => $lines,
			'burialVariantLabel' => $template['burialVariantCode'] !== '' ? ($variants[$template['burialVariantCode']] ?? '') : '',
			'orderTypeLabel' => $template['orderType'] !== '' ? ($this->orderTypes?->label($template['orderType']) ?? $template['orderType']) : '',
		]);
	}

	/** @return array<string, array> Artikel des Leistungskatalogs, Schlüssel Artikelnummer in Großbuchstaben */
	private function articlesByNumber(): array {
		$result = [];
		foreach ($this->articles?->allArticles() ?? [] as $article) {
			$result[strtoupper((string)$article['articleNumber'])] = $article;
		}
		return $result;
	}

	/** @return array<string, string> Bestattungsvarianten (Schlüssel → Pfad „Feuerbestattung › Urnenbeisetzung …“) */
	private function variantLabels(): array {
		$items = $this->customizing?->valuesForKey('BURIAL_VARIANT') ?? [];
		$byId = array_column($items, null, 'id');
		$result = [];
		foreach ($items as $item) {
			$path = [(string)$item['label']];
			$parent = $item['parentItemId'] ?? null;
			$guard = 0;
			while ($parent !== null && isset($byId[$parent]) && $guard++ < 10) {
				array_unshift($path, (string)$byId[$parent]['label']);
				$parent = $byId[$parent]['parentItemId'] ?? null;
			}
			$result[(string)$item['value']] = implode(' › ', $path);
		}
		return $result;
	}
}
