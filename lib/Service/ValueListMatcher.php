<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.24 – Werte aus Erfassungsbögen, Dokumenten und Eingaben auf den Eintrag einer Werteliste abbilden.
 *
 * Bögen schreiben „Verwitwet“, „ev.“ oder „röm.-kath.“, die Werteliste kennt „verwitwet“, „evangelisch“, „katholisch“.
 * Bis 0.92.23 wurde der Wert unverändert gespeichert; die Auswahl zeigte dann „(nicht mehr in der Werteliste)“.
 *
 * Regeln (rein, ohne Nextcloud – prüfbar mit tests/value-list-matcher-09224-fixture.php):
 *  - Treffer auf Wert oder Bezeichnung der Liste ohne Rücksicht auf Groß-/Kleinschreibung und Leerzeichen.
 *  - Danach feste Kurzformen je Liste (SYNONYMS); sie zeigen auf einen Begriff, der wiederum in der Liste stehen muss.
 *  - Kein Treffer: der Wert bleibt, wie er ist (eigene Angaben gehen nie verloren).
 */
final class ValueListMatcher {
	/** Stammdatenfeld → Werteliste (nur Felder, deren Werte aus Bögen oder Dokumenten kommen können). */
	public const FIELD_LISTS = [
		'salutation' => 'SALUTATION',
		'title' => 'TITLE',
		'gender' => 'GENDER',
		'civil_status' => 'CIVIL_STATUS',
		'religion' => 'RELIGION',
		'order_client_relation' => 'RELATIONSHIP_DECEASED',
		'order_client_salutation' => 'SALUTATION',
	];

	/** Kurzform (klein, ohne Punkte am Ende) → Begriff, wie er in der Erstausstattung steht. */
	private const SYNONYMS = [
		'CIVIL_STATUS' => [
			'led' => 'ledig', 'ledig' => 'ledig',
			'verh' => 'verheiratet', 'vh' => 'verheiratet', 'verheiratet' => 'verheiratet',
			'verw' => 'verwitwet', 'vw' => 'verwitwet', 'verwitwet' => 'verwitwet', 'witwe' => 'verwitwet', 'witwer' => 'verwitwet',
			'gesch' => 'geschieden', 'gs' => 'geschieden', 'geschieden' => 'geschieden',
			'lp' => 'Lebenspartnerschaft', 'eingetragene lebenspartnerschaft' => 'Lebenspartnerschaft', 'lebenspartnerschaft' => 'Lebenspartnerschaft',
		],
		'RELIGION' => [
			'ev' => 'evangelisch', 'evang' => 'evangelisch', 'ev.-luth' => 'evangelisch', 'ev-luth' => 'evangelisch', 'evangelisch-lutherisch' => 'evangelisch',
			'lutherisch' => 'evangelisch', 'protestantisch' => 'evangelisch', 'evangelisch' => 'evangelisch', 'ev.-ref' => 'evangelisch', 'evangelisch-reformiert' => 'evangelisch',
			'rk' => 'katholisch', 'r.k' => 'katholisch', 'rö.-kath' => 'katholisch', 'röm.-kath' => 'katholisch', 'röm-kath' => 'katholisch', 'römisch-katholisch' => 'katholisch',
			'kath' => 'katholisch', 'katholisch' => 'katholisch',
			'islamisch' => 'Islam', 'muslimisch' => 'Islam', 'islam' => 'Islam',
			'jüd' => 'jüdisch', 'israelitisch' => 'jüdisch', 'jüdisch' => 'jüdisch',
		],
		'SALUTATION' => [
			'fr' => 'Frau', 'frau' => 'Frau', 'hr' => 'Herr', 'herr' => 'Herr', 'herrn' => 'Herr',
		],
		'GENDER' => [
			'm' => 'männlich', 'männlich' => 'männlich', 'w' => 'weiblich', 'weiblich' => 'weiblich', 'd' => 'divers', 'divers' => 'divers',
		],
	];

	/**
	 * @param list<array{value:string,label:string}> $items Einträge der Werteliste
	 * @return string|null Wert des passenden Eintrags; null ohne Treffer
	 */
	public static function match(string $value, array $items, string $listKey = ''): ?string {
		$needle = self::key($value);
		if ($needle === '' || $items === []) {
			return null;
		}
		$found = self::find($needle, $items);
		if ($found !== null) {
			return $found;
		}
		$synonyms = self::SYNONYMS[strtoupper($listKey)] ?? [];
		$target = $synonyms[$needle] ?? $synonyms[rtrim($needle, '.')] ?? null;
		return $target === null ? null : self::find(self::key($target), $items);
	}

	/**
	 * Felder mit Werteliste angleichen. $lists: Listenschlüssel → Einträge. Ohne Treffer bleibt der Wert.
	 *
	 * @param array<string,mixed> $data
	 * @param array<string,list<array{value:string,label:string}>> $lists
	 * @return array<string,mixed>
	 */
	public static function normalize(array $data, array $lists): array {
		foreach (self::FIELD_LISTS as $field => $listKey) {
			if (!isset($data[$field]) || !is_string($data[$field]) || trim($data[$field]) === '') {
				continue;
			}
			$match = self::match($data[$field], $lists[$listKey] ?? [], $listKey);
			if ($match !== null) {
				$data[$field] = $match;
			}
		}
		return $data;
	}

	private static function find(string $needle, array $items): ?string {
		foreach ($items as $item) {
			if (self::key((string)($item['value'] ?? '')) === $needle || self::key((string)($item['label'] ?? '')) === $needle) {
				return (string)$item['value'];
			}
		}
		return null;
	}

	private static function key(string $value): string {
		$value = mb_strtolower(trim(preg_replace('/\s+/u', ' ', $value) ?? $value));
		return rtrim($value, '.');
	}
}
