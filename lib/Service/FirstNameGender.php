<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.24 – Unsichere Ableitung der Anrede aus dem Vornamen (Erfassungsbogen ohne Feld „Anrede“).
 *
 * Nur häufige, im deutschen Sprachraum eindeutige Vornamen (Geburtsjahrgänge etwa 1920–2000); mehrdeutige Namen (Kim, Chris,
 * Alex, Robin, Sascha, Toni, Luca …) fehlen bewusst. Das Ergebnis ist immer nur ein Vorschlag, der in der Oberfläche als
 * „unsicher“ erscheint und nicht vorausgewählt ist. Bei Doppelnamen („Anna-Lena“, „Hans Peter“) zählt der erste Teil.
 */
final class FirstNameGender {
	private const FEMALE = ['ada', 'adele', 'adelheid', 'agathe', 'agnes', 'alexandra', 'alice', 'alina', 'alma', 'aloisia', 'amalie', 'amelie', 'andrea', 'angela', 'angelika', 'anita', 'anja', 'anke', 'anna', 'annegret', 'anneliese', 'annelore', 'annemarie', 'annette', 'annika', 'antje', 'antonia', 'astrid', 'auguste', 'babette', 'barbara', 'beate', 'beatrix', 'bernadette', 'berta', 'bertha', 'bettina', 'bianca', 'birgit', 'birte', 'brigitte', 'britta', 'brunhilde', 'carina', 'carla', 'carmen', 'carola', 'caroline', 'charlotte', 'christa', 'christel', 'christiane', 'christine', 'clara', 'claudia', 'constanze', 'cornelia', 'dagmar', 'daniela', 'dora', 'doris', 'dorothea', 'dorothee', 'edda', 'edeltraud', 'edeltraut', 'edith', 'elfi', 'elfriede', 'elisabeth', 'elise', 'elke', 'ella', 'ellen', 'elli', 'elly', 'elsa', 'else', 'emilia', 'emilie', 'emma', 'emmi', 'erika', 'erna', 'ernestine', 'eva', 'evelyn', 'franziska', 'frauke', 'frida', 'frieda', 'friederike', 'gabriela', 'gabriele', 'gaby', 'gerda', 'gerlinde', 'gertraud', 'gertrud', 'gertrude', 'gesa', 'gisela', 'gitta', 'grete', 'gretel', 'gudrun', 'hanna', 'hannah', 'hannelore', 'hedwig', 'heide', 'heidemarie', 'heidi', 'heidrun', 'helena', 'helene', 'helga', 'hella', 'henriette', 'herta', 'hertha', 'hilde', 'hildegard', 'hildegund', 'ilona', 'ilse', 'imke', 'inga', 'inge', 'ingeborg', 'ingrid', 'irene', 'iris', 'irma', 'irmgard', 'irmtraud', 'isabel', 'isabella', 'isolde', 'jana', 'janina', 'jasmin', 'jennifer', 'jessica', 'johanna', 'josefa', 'josefine', 'judith', 'julia', 'juliane', 'jutta', 'karin', 'karla', 'karola', 'katharina', 'kathrin', 'katja', 'katrin', 'kerstin', 'klara', 'lara', 'laura', 'lea', 'lena', 'leni', 'leonie', 'liesel', 'lieselott', 'lieselotte', 'lilli', 'lina', 'linda', 'lisa', 'lore', 'lotte', 'louise', 'lucia', 'luise', 'lydia', 'magda', 'magdalena', 'maike', 'manuela', 'mareike', 'margareta', 'margarete', 'margot', 'margret', 'margrit', 'maria', 'marianne', 'marie', 'marina', 'marion', 'marita', 'marlene', 'marlies', 'martha', 'martina', 'mathilde', 'melanie', 'meta', 'michaela', 'mina', 'minna', 'miriam', 'monika', 'nadine', 'nadja', 'natalie', 'nicole', 'nina', 'olga', 'ottilie', 'paula', 'pauline', 'petra', 'regina', 'regine', 'renate', 'ria', 'rita', 'romy', 'rosa', 'rosalie', 'rosemarie', 'rosi', 'roswitha', 'ruth', 'sabine', 'sabrina', 'sandra', 'sara', 'sarah', 'silke', 'silvia', 'simone', 'sofia', 'sonja', 'sophia', 'sophie', 'stefanie', 'stephanie', 'susanne', 'svenja', 'sybille', 'sylvia', 'tanja', 'thea', 'theresa', 'therese', 'ulla', 'ulrike', 'ursula', 'uta', 'ute', 'vera', 'verena', 'veronika', 'viktoria', 'waltraud', 'waltraut', 'wiebke', 'wilhelmine', 'yvonne', 'zita'];
	private const MALE = ['achim', 'adam', 'adolf', 'albert', 'albrecht', 'alexander', 'alfons', 'alfred', 'alois', 'andreas', 'anton', 'armin', 'arnd', 'arne', 'arnold', 'arthur', 'artur', 'august', 'axel', 'bastian', 'benedikt', 'benjamin', 'bernd', 'bernhard', 'berthold', 'björn', 'bodo', 'boris', 'bruno', 'burkhard', 'carl', 'carsten', 'christian', 'christoph', 'claus', 'clemens', 'daniel', 'david', 'detlef', 'detlev', 'dieter', 'dietmar', 'dietrich', 'dirk', 'dominik', 'edgar', 'eduard', 'egon', 'ekkehard', 'elias', 'emil', 'erhard', 'erich', 'erik', 'ernst', 'erwin', 'eugen', 'ewald', 'fabian', 'felix', 'ferdinand', 'florian', 'frank', 'franz', 'friedrich', 'fritz', 'georg', 'gerald', 'gerd', 'gerhard', 'gerold', 'gert', 'gottfried', 'gregor', 'gunter', 'gustav', 'günter', 'günther', 'hannes', 'hans', 'harald', 'hartmut', 'heiko', 'heinrich', 'heinz', 'helmut', 'helmuth', 'hendrik', 'henning', 'henrik', 'herbert', 'hermann', 'holger', 'horst', 'hubert', 'hugo', 'ingo', 'jakob', 'jan', 'jens', 'joachim', 'jochen', 'johann', 'johannes', 'jonas', 'josef', 'joseph', 'julian', 'julius', 'jörg', 'jörn', 'jürgen', 'kai', 'karl', 'karsten', 'klaus', 'konrad', 'kurt', 'leon', 'leonhard', 'lorenz', 'lothar', 'ludwig', 'lukas', 'lutz', 'malte', 'manfred', 'marc', 'marcel', 'marco', 'mario', 'markus', 'martin', 'mathias', 'matthias', 'max', 'maximilian', 'michael', 'moritz', 'niklas', 'nikolaus', 'norbert', 'olaf', 'oliver', 'oskar', 'oswald', 'otto', 'patrick', 'paul', 'peter', 'philipp', 'rainer', 'ralf', 'ralph', 'reiner', 'reinhard', 'reinhold', 'rene', 'rené', 'richard', 'robert', 'roland', 'rolf', 'rudolf', 'rüdiger', 'sebastian', 'siegfried', 'sigmund', 'simon', 'stefan', 'steffen', 'stephan', 'sven', 'theo', 'theodor', 'thomas', 'thorsten', 'tilo', 'tim', 'timo', 'tobias', 'torsten', 'udo', 'ulrich', 'uwe', 'viktor', 'volker', 'walter', 'walther', 'werner', 'wilfried', 'wilhelm', 'willi', 'willy', 'winfried', 'wolf', 'wolfgang', 'wolfram'];

	/** 'w', 'm' oder '' (unbekannt bzw. mehrdeutig). */
	public static function guess(string $firstName): string {
		$first = mb_strtolower(trim((string)(preg_split('/[\s\-]+/u', trim($firstName))[0] ?? '')));
		if ($first === '') {
			return '';
		}
		if (in_array($first, self::FEMALE, true)) {
			return 'w';
		}
		return in_array($first, self::MALE, true) ? 'm' : '';
	}
}
