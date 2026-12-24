# Änderungsstand

Je Version ein Abschnitt `## x.y.z – Titel` (Format des Nextcloud App Stores).

## 0.93.5 – Fallbezug von Aufgaben und Terminen

- **Wichtig – Fallbezug bleibt erhalten:** Wer eine Aufgabe oder einen Termin in der Hauptansicht oder vom Dashboard aus bearbeitete, konnte den Eintrag unbemerkt vom Fall lösen – bei Aufträgen, Vorsorgen und älteren Sterbefällen. Der Fall bleibt jetzt immer zugeordnet; lösen lässt er sich nur noch nach Rückfrage. Die Systemprüfung nennt betroffene Einträge, `occ bestatter:repair-case-assignments` ordnet sie wieder zu.
- **Fallauswahl:** Aufgaben, Termine, Dokumente, Belegeingang und Assistent bieten alle Sterbefälle, Aufträge und Vorsorgen an, nicht nur die neuesten.
- **Aufgaben im Fall:** Ein in der Hauptansicht gesetzter Fall- oder Niederlassungsfilter blendet im Fall keine Aufgaben mehr aus.
- **Abhaken:** Liste, Zahlen und der Knopf „Termin anlegen“ stimmen sofort. Die Kästchen sind für Screenreader beschriftet.
- **Ruhigere Oberfläche:** Der Abgleich mit Nextcloud im Hintergrund nimmt nicht mehr den Cursor aus Such- und Filterfeldern und klappt geöffnete Bereiche nicht mehr zu.
- **Geburts- und Sterbedatum:** Unmögliche Angaben (in der Zukunft, Tod vor Geburt) werden mit Hinweis am Feld abgelehnt.
- **Meldungen:** Bei fehlender Verbindung oder abgelaufener Anmeldung sagt die App auf Deutsch, was zu tun ist. Nach erneuter Anmeldung in einem anderen Tab lässt sich weiter speichern.

## 0.93.4 – Dialoge verschieben, Aufgabenliste

- **Dialoge:** Auch hohe Fenster wie das Terminformular lassen sich an der Titelleiste nach unten verschieben, um die Seite dahinter zu sehen. Bisher ging das nur seitlich, weil der ganze Dialog im Fenster bleiben musste; jetzt bleibt beim Verschieben nach unten nur die Titelleiste sichtbar.
- **Aufgabenliste:** Aufgaben mit „Termin anlegen“ oder „Termin am …“ (z. B. „Überführung koordinieren“) stehen wieder in einer Zeile; der Knopf „Bearbeiten“ rutschte bisher in eine eigene Zeile darunter.

## 0.93.3 – Korrekturen aus der Pilotabnahme 0.93.2

- **Transportauftrag je Termin:** Jeder Termin hat im Reiter „Dokumente“ einen eigenen Eintrag für seinen Transportauftrag. Bisher ersetzte der Auftrag für einen weiteren Termin (z. B. Urnentransport nach der Überführung) den Eintrag des vorigen; war dieser final oder versendet, ließ sich der neue Auftrag nicht erzeugen.
- **Systemprüfung:** Der Bereich „App-Aktualisierung“ nennt die veröffentlichte Version „zuletzt veröffentlicht“ statt „neueste veröffentlichte Version“.

## 0.93.2 – Korrekturen aus der Pilot-Nachprüfung

- **Rückfragen:** In „Änderungen verwerfen?“ löst die Eingabetaste den Knopf aus, auf dem der Fokus steht – anfangs „Weiter bearbeiten“. Eingaben gehen nicht mehr verloren, wenn man nach Escape die Eingabetaste drückt.
- **Fall aus Dokument:** Ein Sterbeort mit Einrichtung und Ort („Seniorenheim …, Musterstadt“) wird übernommen; daraus folgen Aufenthaltsort, Abholort der Überführung und der Standesamt-Vorschlag. Dasselbe gilt für einen Friedhof mit Ortsangabe.
- **Standesamt-Vorschlag:** erscheint sofort, während der Sterbeort eingetragen wird.
- **Rückmeldung Standesamt:** Nach der Abmeldung beim Standesamt entsteht nur noch die Aufgabe „Rückmeldung Standesamt prüfen, Sterbeurkunden abholen“ aus dem Ablauf, keine zweite Wiedervorlage.
- **Termine:** Bei einer neuen Überführung erscheint keine Meldung mehr zu nicht vorhandenen Beispielfahrzeugen. Konfliktmeldungen enden ohne doppelten Punkt.
- **Transportauftrag:** Urnenbegleitschein und Lieferschein enthalten weder das Geburtsdatum der verstorbenen Person noch die Telefonnummer des Auftraggebers.
- **Systemprüfung:** Ist eine neuere Version installiert als zuletzt veröffentlicht, steht dort kein widersprüchlicher Satz mehr.

## 0.93.1 – Korrekturen aus der Pilotabnahme

- **Vorlagen beim Update:** Vorlagendefinitionen bestehender Installationen werden nachgeführt. Fehlte bei der Sterbefallanzeige das Geschlecht als Pflichtangabe, ergänzt es die App; eigene Anpassungen bleiben stehen und werden in der Systemprüfung mit einem Knopf zur Übernahme genannt. „Geschlecht“ heißt auch in der Dokumentprüfung so.
- **Dialoge:** Alle Dialoge schließen oben rechts mit einem „✕“. Escape schließt zuerst eine offene Vorschlagsliste. Nach „Weiter bearbeiten“ steht der Fokus wieder im zuletzt bearbeiteten Feld. Dokumentvorschau, Mailversand und Versandnachweis haben nur noch den Schließen-Weg oben und „Abbrechen“ unten.
- **Transport:** „Wunsch laut Erfassung“ erscheint nur bei Transporten Verstorbener – im Formular und im PDF. Urnen- und Warentransporte bieten die vorhandenen Fahrzeuge an. Neue Termine schlagen „<Terminart> – <Nachname>“ vor, solange der Titel leer oder automatisch ist. Der PDF-Knopf ist erst nach dem Speichern aktiv; nach dem Erzeugen bleibt der Termindialog offen und der Mailknopf ist sofort nutzbar. Die Mailvorschau nennt den Termin als „22.12.2026, 14:00 Uhr“ und den Hinweis auf fehlende Adressen einmal. Der Lieferschein lässt Geburtsdatum und Auftraggeber-Telefon weg.
- **Sterbefallanzeige und Fristen:** Fehlende Pflichtangaben, Hinweis und Zähler aktualisieren sich sofort beim Ändern. Fälligkeiten aus Abläufen und Rückmeldeaufgaben weichen Wochenenden und Feiertagen aus; doppelte Rückmeldeaufgaben entfallen. „automatisch berechnen“ stellt die berechnete Frist wieder her.
- **Kleine Korrekturen:** Vorschläge aus einem Dokument zeigen Bezeichnungen statt Schlüssel; abgeleitetes Geschlecht steht direkt unter der Anrede und trägt den Zusatz „aus der Anrede“. Abmeldedialoge zeigen Status und Übertragungsweg im Klartext. Die Aufgabenkachel zeigt beim Laden „wird geladen …“. Die Systemprüfung erkennt eine installierte neuere Version korrekt.

## 0.93.0 – Transportauftrag nach Transportart

- **Transportart statt Ja/Nein:** Jede Terminart hat unter Customizing → Terminplanung eine „Transportart“: „Verstorbene“, „Urne“ oder „Waren und Ausstattung“. Die bisherige Terminart „Überführung“ ist danach „Verstorbene“. Export und Import der Terminplanung übertragen die Auswahl.
- **Verstorbene:** Die Überführung bleibt wie gewohnt. Neu ist, dass nur die erste nicht abgesagte Überführung die Stammdaten „Überführung von/nach/Status“ füllt; spätere Überführungen lassen sie unverändert. Das PDF enthält das Übernahmeprotokoll.
- **Urne:** Der Abholort kommt aus dem Krematorium der Stammdaten samt Adresse aus dem Adressbuch, der Zielort aus der Urnenübergabe („Übergabe an Angehörige“) bzw. dem Friedhof. Neu sind „Einäscherungs-/Urnennummer“ und der „Urnenbegleitschein“ mit „Übergabe-Unterschrift“. Ein erledigter Urnentransport füllt ein leeres Urnenübergabedatum.
- **Waren und Ausstattung:** Der Zielort wird aus dem Ort der Trauerfeier vorbelegt. „Was wird transportiert“ schlägt passende Positionen aus den Leistungen des Falls mit Menge und Schleifentext vor. Das PDF ist ein „Lieferschein“ mit „Empfang bestätigt“; Stammdaten bleiben unverändert.
- **Für alle Transportarten:** Kalenderanhang und „Per E-Mail an Fahrer senden …“ funktionieren weiter, der Betreff bleibt ohne Personennamen. Das Standard-Einrichtungspaket bringt „Urnentransport“, „Transport Blumenschmuck“ und „Transport Ausstattung“ mit; „Einäscherung“ hat keine Transportart. Bestehende unveränderte Abläufe werden für die neue Aktion nachgeführt, Kundenanpassungen bleiben stehen.

## 0.92.29 – Transportauftrag im Kalender und per E-Mail an den Fahrer

- **PDF am Termin:** Der erzeugte Transportauftrag hängt zusätzlich als echter PDF-Dateianhang am Nextcloud-Termin; der Link in der Kalenderbeschreibung bleibt. Beim Neuerzeugen wird nur der bisherige Transportauftrag ersetzt. Von Hand ergänzte andere Anhänge bleiben erhalten.
- **Zusätzlich per E-Mail:** Am gespeicherten Termin öffnet „Per E-Mail an Fahrer senden …“ eine Vorschau, sobald das PDF erzeugt ist. Empfänger sind ausschließlich die eingeteilten Mitarbeitenden mit E-Mail-Adresse im Nextcloud-Konto, vorausgewählt; Personen ohne Adresse werden genannt. Betreff und Text sind fest vorgegeben und enthalten keine Personennamen. Angehängt wird nur das PDF. Gesendet wird erst nach Anhaken von „geprüft“ und Bestätigung; im Testbetrieb gilt die gewohnte Umleitung mit „[TEST]“.
- **Ohne Postfach gesperrt:** Ist kein Geschäfts-Postfach eingerichtet, bleibt der Mailknopf mit Hinweis gesperrt. Eine freie Empfängeradresse gibt es nicht.
- **Wählbar nach dem Erzeugen:** Das Kästchen „Transportauftrag nach dem Erzeugen per E-Mail an die eingeteilten Mitarbeitenden senden“ ist standardmäßig aus. Je Terminart lässt sich das unter Customizing → Terminplanung mit „Transport-Mail nach Erzeugen“ vorwählen (auch in Export/Import). Angekreuzt öffnet sich nach dem Erzeugen der Versanddialog; gesendet wird erst nach Bestätigung.
- **Nachweis und neue Fassung:** Versandverlauf des Falls, Fall-Verlauf und Termin zeigen den Versand („zuletzt gesendet am … an …“). Wird ein bereits gesendeter Auftrag neu erzeugt, fragt die App „Neue Fassung ebenfalls senden?“.
- **Unterwegs:** Der Kalenderanhang braucht Verbindung zu Nextcloud und Zugriff auf den Ordner „02 Auftrag“. Offline hilft die vorher heruntergeladene Mail-PDF oder das Papier; Mails und lokale PDF-Downloads werden nach Erledigung nach der Regel des Betriebs gelöscht.

## 0.92.27 – Gemeinsame Dialogfenster, Termin direkt aus der Aufgabe

- **Ein Rahmen für alle Dialoge:** Jedes Dialogfenster trägt oben eine Titelleiste mit Überschrift und einem runden „✕“ zum Schließen. „✕“, Escape und die vorhandenen Knöpfe „Abbrechen“ bzw. „Schließen“ tun dasselbe. Wurden Felder geändert, fragt die App vorher „Änderungen verwerfen?“.
- **Fokus und Verschieben:** Der Fokus beginnt im ersten Feld, bleibt mit Tab und Umschalt+Tab im Dialog und kehrt nach dem Schließen zum Auslöser zurück. Ab 900 Pixel Fensterbreite lässt sich ein Dialog an der Titelleiste verschieben und bleibt dabei im Fenster; die Position wird nicht gespeichert. Die Titelleiste bleibt bei langen Formularen oben stehen.
- **Sicher bei laufenden Aktionen:** Versand, PDF-Erzeugung und andere laufende Vorgänge halten das Fenster offen, bis sie abgeschlossen sind.
- **Termin direkt aus der Aufgabe:** Bei Aufgaben aus einem Ablaufschritt mit Terminaktion steht in der Aufgabenliste und in der Kachel „Aufgaben“ der Übersicht ein kleiner Knopf „Termin anlegen“. Er öffnet dasselbe Terminformular wie am Ablaufschritt, mit Terminart, vorgeschlagener Bezeichnung „<Terminart> – <Nachname>“, zuständiger Person und Verknüpfung zur Aufgabe. Ist ein Termin angelegt, führt „Termin am …“ mit Datum und Uhrzeit als Link direkt dorthin.
- **Gebündelt geladen:** Die Terminaktionen kommen aus der bereits vorhandenen Ablaufübersicht des Falls. Für die Hauptansicht „Aufgaben“ werden die Übersichten je betroffenen Fall einmal geladen, nicht je Aufgabe.

## 0.92.26 – Sterbefallanzeige beim Standesamt einreichen, Pflichtangaben im Blick

- **Eine Aufgabe ab Fallanlage:** Der Standardablauf legt „Sterbefallanzeige beim Standesamt einreichen“ sofort mit dem Fall an, fällig am dritten Werktag. Der Schritt ist mit der Abmeldung Standesamt verknüpft: Nach dem Versand gilt die Aufgabe als erledigt und der Status Sterbefallanzeige springt von offen auf „angezeigt“. Die frühere Aufgabe „Sterbefallanzeige erstellen“ entfällt; die Dokumente werden weiterhin direkt am Einreichungsschritt erzeugt und geprüft.
- **Fehlende Pflichtangaben werden sichtbar:** Was die Sterbefallanzeige braucht – mindestens Standesamt, Geschlecht, Sterbeort und Sterbedatum –, trägt bei leerem Feld ein „!“ mit dem Titel „Wird für die Sterbefallanzeige gebraucht“. Die Stammdatenreiter zählen die offenen Angaben, die Übersicht „Verstorbene“ zeigt sie ebenfalls. Ab dem letzten Werktag vor der Frist und danach erscheint zusätzlich rot „dringend – Frist <Datum>“.
- **Standesamt vorschlagen:** Passt ein Kontakt der Kategorie „Standesämter“ mit Ort oder PLZ zum Sterbeort, steht unter dem leeren Feld „Vorschlag: … – übernehmen“. Erst der Klick trägt ihn ein und speichert. Ohne Treffer führt „Standesamt recherchieren“ zur vorhandenen Recherche. Automatisch wird nie etwas gesetzt.
- **Finale Ausgabe am Schritt:** Sobald eine finale Sterbefallanzeige vorliegt, zeigt der Einreichungsschritt „✓ Sterbefallanzeige final erstellt am …“.
- **Bestehende Standardabläufe nachgeführt:** Beim Update werden mitgelieferte Ablaufänderungen einmalig übernommen, sofern der betroffene Schritt noch dem Auslieferungsstand entspricht. Eigene Vorlagen und Kundenanpassungen bleiben unangetastet; die Systemprüfung weist auf nicht übernommene Änderungen hin. Laufende Fälle und offene Aufgaben werden nicht umgeschrieben. Den Stand zeigt `occ bestatter:process-updates` als Trockenlauf, `--execute` wendet an.

## 0.92.25 – Geschlecht und Anrede, klarere Stammdaten, Aufgaben nach Dokument-Anlage

- **Geschlecht aus der Anrede:** Steht im Erfassungsbogen „Anrede: Frau“ oder „Anrede: Herr“, schlägt die App beim Einlesen das Geschlecht „weiblich“ bzw. „männlich“ sicher und angehakt vor. Fehlt die Anrede, bleibt die Ableitung aus dem Vornamen ein unsicherer, nicht angehakter Vorschlag. In den Stammdaten ergänzen sich Anrede und Geschlecht gegenseitig, solange das jeweilige Feld leer ist; die App meldet die Übernahme kurz. Vorhandene Werte bleiben unverändert, „divers“ und leere Angaben lösen nichts aus.
- **Religionsangabe ausgeblendet:** Die frühere Religionsangabe wird nicht mehr in der Stammdatenmaske geführt; vorhandene Daten und der Fall-Verlauf bleiben erhalten. „Religion“ bleibt für Trauerfeier und Seelsorge erhalten. Stammdatenblatt und Sterbefallanzeige enthalten keine entsprechende Zeile mehr; die Sterbefallanzeige verlangt jetzt das Geschlecht als Pflichtfeld. Unveränderte Standardvorlagen werden automatisch ersetzt.
- **Anzeigender in einem Block:** In „Stammdaten“ › „Sterbedaten“ stehen die Auswahl des Anzeigenden und die dazu passenden Felder in einem Abschnitt. Die Auswahl steht in der ersten Zeile; darunter erscheinen je nach Wahl die Felder für Bestattungsunternehmen, Polizei oder Kontaktdaten.
- **Aufgaben auch nach „Fall aus Dokument anlegen“:** Nach dem Anlegen über das Dokument zeigt die App wie bei jeder Fallanlage die Marke „… Aufgaben entstanden“ neben dem Namen und in der Übersicht die Karte „Mit der Anlage entstanden“. Es erscheint nur eine Erfolgsmeldung.

## 0.92.24 – Transportauftrag am Termin, bessere Übernahme aus Erfassungsbögen

- **Transportauftrag am Termin:** Terminarten mit dem neuen Kennzeichen „Transport“ (Standard: Überführung) haben im Terminformular einen Abschnitt „Transportauftrag“. Der Ort heißt dort „Abholort“; dazu kommen Zielort, Ansprechpartner am Abhol- und Zielort, was transportiert wird, mitzunehmende Unterlagen, Hinweise und die Entfernung in Kilometern. Ein Knopf erzeugt daraus das PDF „Transportauftrag“ mit Übernahmeprotokoll zum Unterschreiben auf Papier (km-Stand, Uhrzeiten, Wertsachen, Unterschriften); es liegt unter „Dokumente“ im Ordner „02 Auftrag“, der Kalendereintrag nennt Strecke, Entfernung und Link. Weitere Transporte (Blumenschmuck, Ausstattung) lassen sich unter Customizing → Terminplanung mit dem Kennzeichen „Transport“ versehen.
- **Überführung ohne Doppeleingabe:** Abholort und Zielort werden nur aus eindeutigen Angaben vorbelegt – Abholort aus „Überführung von“ bzw. „Aufenthaltsort des Leichnams“, Zielort aus „Überführung nach“ oder aus dem Ablauf des Falls (gebuchter Kühlraum, Aufbahrung in der Kapelle, Termin „Einäscherung“). Die Quelle steht daneben; Eingaben werden nie überschrieben. Nach dem Speichern trägt die App „Überführung von/nach“ in die Stammdaten ein, wenn sie leer sind; ein bestätigter Termin setzt den Überführungsstatus auf „beauftragt“, ein erledigter auf „durchgeführt“.
- **Familienstand, Religion und Anrede passend zur Werteliste:** Angaben wie „Verwitwet“ oder „Evangelisch“ aus einem Erfassungsbogen werden dem Listenwert zugeordnet (auch Kurzformen wie „verw.“, „ev.“, „röm.-kath.“). In den Stammdaten erscheint kein „(nicht mehr in der Werteliste)“ mehr nur wegen der Groß- und Kleinschreibung; beim nächsten Speichern steht der Listenwert in der Akte.
- **Mehr aus dem Erfassungsbogen:** erkannt werden jetzt Anrede und Geschlecht, Anschrift und E-Mail der Auftraggeberin bzw. des Auftraggebers (Anrede aus „Auftraggeberin“ oder dem Verhältnis, z. B. „Tochter“), Rentenversicherungsträger, Rentenbezug und Krankenkasse – auch aus der Notizzeile „Rente: …; Krankenkasse: …“. Die Anrede der verstorbenen Person aus dem Vornamen ist nur ein Vorschlag und nicht angehakt. Die Notizen des Bogens werden als Fallnotiz (Gesprächsnotiz) abgelegt.
- **Bestattungsart mit Unterauswahl:** „Beisetzung im Familiengrab“, „anonym“, „Ostsee“ usw. in den Notizen wählen die passende Untervariante (nur wenn es sie gibt). Die Anlagevorlage wird vorgeschlagen, wenn Trauerfeier und Art der Feier eindeutig passen. Ist eine Unterauswahl noch offen, zeigen Stammdaten und Übersicht ein „!“.
- **Rentenversicherungsträger aus dem Adressbuch:** Das Nextcloud-Einrichtungspaket 0.1.4 bringt das Adressbuch „Bestatter - Rentenversicherung“ mit den 16 Trägern der Deutschen Rentenversicherung und dem Renten Service der Deutschen Post (Kontaktgruppe „Rentenversicherungsträger“). Sind solche Kontakte vorhanden, sind „Rentenversicherungsträger“ und „Krankenkasse“ (Kontaktgruppe „GKV“) Auswahlfelder wie der Friedhof.

## 0.92.23 – Unterlagen je Familienstand, Angaben aus Ausweis und Urkunden lesen

- **Welche Unterlagen fehlen noch?** Im Reiter „Dokumente“ steht unter „Offen“ die Liste „Unterlagen der Angehörigen“ – passend zum Familienstand: Personalausweis bzw. Reisepass, Geburtsurkunde, je nach Familienstand Heirats- bzw. Lebenspartnerschaftsurkunde, Sterbeurkunde des Ehepartners oder Scheidungsurteil, Versichertenkarte der Krankenkasse und Rentenversicherungsnummer; „wenn vorhanden“ Vorsorgevertrag, Versicherungspolicen und Graburkunde. Jede Zeile zeigt, ob die Unterlage fehlt, angefordert ist, als Scan oder Original vorliegt oder entfällt; hochgeladene Dokumente werden automatisch abgehakt.
- **„Unterlagen vollständig“:** Ein Kennzeichen schließt die Liste ab. Fehlen noch Pflichtunterlagen, geht das nur mit Begründung. Vor der Sterbefallanzeige weist die App auf fehlende Unterlagen hin, ohne sie zu sperren.
- **Ablaufschritt je Unterlage:** Der neue Auslöser „je erforderliche Unterlage“ legt für jede fehlende Unterlage eine Aufgabe an; sie erledigt sich mit dem Eingang oder dem Kennzeichen „Unterlagen vollständig“. Das Standard-Einrichtungspaket 0.92.23 bringt den Schritt „Unterlage einholen“ mit (ersetzt „Personalausweis einholen“).
- **Markierte Felder und Übersicht:** Fehlende Angaben, die dafür gebraucht werden (z. B. Datum der Eheschließung, Krankenkasse, Rentenversicherungsnummer), tragen in den Stammdaten ein „!“. Die Übersicht nennt den Stand der Unterlagen. Rentenversicherungs- und Versichertennummer werden auf Form und Prüfziffer geprüft.
- **Angaben aus Dokumenten lesen:** Aus Personalausweis, Reisepass, Geburts-, Heirats-, Lebenspartnerschafts- und Sterbeurkunde, Scheidungsurteil und Versichertenkarte liest die App die Angaben (Textebene der PDF, Paperless-ngx oder Nextcloud-Texterkennung) und vergleicht sie mit der Akte: übereinstimmend, abweichend oder fehlend. Leere Felder lassen sich übernehmen; Abweichungen werden nie automatisch überschrieben.
- **Liste für Angehörige:** Die neue Vorlage „Benötigte Unterlagen“ druckt die noch fehlenden Unterlagen zum Mitgeben oder Versenden. Welche Unterlagen gebraucht werden, ist unter Customizing → Erforderliche Unterlagen einstellbar.

## 0.92.22 – „Fall aus Dokument anlegen“ mit aktuellem Paperless-ngx

- **Erfassungsbögen über Paperless-ngx werden wieder fertig:** Neuere Paperless-Versionen melden das Ergebnis der Verarbeitung in einem geänderten Format. Die App wartete dadurch endlos auf „Paperless-ngx erkennt den Text“, obwohl Paperless den Bogen längst verarbeitet hatte. Jetzt werden altes und neues Format gelesen; auch Duplikate („Paperless kannte diesen Scan bereits“) werden wieder erkannt. Bögen, die beim Update noch warten, schließen sich beim nächsten Abruf von selbst ab.
- **Verständliche Fehlermeldungen:** Lehnt Paperless eine Anfrage ab, nennt die App den HTTP-Status und die Begründung von Paperless, etwa „Paperless lehnt die Anfrage ab (HTTP 400): tags: Invalid pk "25" – object does not exist“ mit dem Hinweis, die Dokumenttyp- und Schlagwort-IDs unter Administration → Paperless zu prüfen. Bisher stand dort immer nur „Paperless-Netzwerkfehler.“
- **Abgelehnte Bögen sofort sichtbar:** Nimmt Paperless einen Erfassungsbogen endgültig nicht an (z. B. unbekannte Schlagwort-ID, fehlendes Recht, Datei zu groß), meldet die App „Texterkennung fehlgeschlagen“ mit Begründung, statt eine Stunde lang neue Versuche abzuwarten. Der Bogen bleibt gespeichert und wird beim Anlegen in der Akte abgelegt.
- **Anlage-Dialog zeigt den Stand:** Unter „Fall aus Dokument anlegen“ steht während der Erkennung, was gerade passiert (z. B. „Paperless-ngx erkennt den Text“). Scheitert die Übergabe an Paperless, nennt der Dialog die Ursache und die Uhrzeit des nächsten automatischen Versuchs und weist darauf hin, dass der Fall trotzdem angelegt werden kann.

## 0.92.21 – Korrekturen aus dem Pilotbetrieb: Uhrzeiten, Dokumente, Fristen, Rechnung

- **Richtige Uhrzeiten:** Der Fall-Verlauf zeigt die Ortszeit (bisher eine, im Sommer zwei Stunden zu früh). „Heute“, Rechnungs- und Auftragsdatum, Fall- und Rechnungsnummern richten sich nach der Zeitzone der Nextcloud – auch kurz nach Mitternacht.
- **Klartext in Dokumenten:** Stammdatenblatt, Sterbefallanzeige und Datenblatt drucken „vorhanden“, „offen“ oder „Hausarzt / behandelnder Arzt“ statt interner Schlüssel. Das Stammdatenblatt nennt als Stand das heutige Datum.
- **Neue Version erkannt:** Ist eine Seite noch von vor einem App-Update geöffnet, erscheint „Neue Version installiert“ mit „Jetzt neu laden“; bis dahin werden keine Änderungen aus der alten Seite gespeichert.
- **Frist der Sterbefallanzeige:** wird aus dem Sterbedatum berechnet (3. Werktag nach dem Tod, ohne Samstag, Sonntag und Feiertage des Bundeslands) und steht im Reiter „Termine / Fristen“. Eine von Hand eingetragene Frist bleibt erhalten.
- **Rechnung:** Anschrift mit Anrede („Herrn …“), Bezug zur verstorbenen Person („Bestattung von …, verstorben am …“); Summen und Rechnungsbetrag bleiben auf einer Seite. Unveränderte Standardvorlagen werden automatisch aktualisiert.
- **Auftrag:** Die Beziehung des Auftraggebers ist nicht mehr stillschweigend „Ehepartner“, sondern „Bitte wählen“; die Werteliste „Beziehung zum Verstorbenen“ gilt auch hier und kennt jetzt auch Lebensgefährte/in, Enkel/in, Schwiegertochter, Schwiegersohn, Bevollmächtigte/r, Bekannte/r und Sonstige (bestehende Installationen ergänzen sie mit dem Standard-Einrichtungspaket 0.92.21, Eintrag „Wertelisten“ → „Aktualisieren“). Vorlagen übernehmen keine Fremdkosten mehr, die das Paket schon enthält; die Abrechnungsprüfung weist auf doppelte Leistungen hin. Festschreiben fragt nur noch einmal.
- **Termine aus dem Ablauf:** Bezeichnung und zuständige Person (z. B. Fahrer) sind vorbelegt, der Vorschlag liegt nicht in der Vergangenheit, und ein schon angelegter Termin wird angezeigt statt eines zweiten „anlegen“.
- **Bedienung:** Erledigte Aufgaben lassen sich mit „Rückgängig“ zurücknehmen; Positionen werden erst nach Rückfrage entfernt. Ehepartner-Daten sind Datumsfelder, Grabarten passen zur Bestattungsart, Mitarbeitende erscheinen nicht mehr als „Bestattungsunternehmen“. Das Dashboard zeigt morgens wieder den heutigen Tag.
- **Erfassungsbögen:** Angaben hinter zusammengesetzten Bezeichnungen wie „Vorname Auftraggeberin“, „Beziehung zum Verstorbenen“ oder „Telefon Auftraggeberin“ landen im richtigen Feld; Familienstand, Religion und Beziehung werden auch in Kleinschreibung erkannt.
- **Darstellung:** Die fixierten Leisten der Fallakte sind deckend, die Positionstabelle passt auf Laptop-Bildschirme, Dialoge beginnen unter der Nextcloud-Kopfzeile, Klassifikation und Rechnungsstatus stehen im Klartext, stornierte Rechnungen sind in den Dokumenten gekennzeichnet.

## 0.92.20 – Aufgaben nach Fälligkeit, Phase und Herkunft filtern

- **Fälligkeit auf einen Klick:** Über der Aufgabenliste stehen Chips mit Anzahl: „Alle“, „Überfällig“, „Bis heute“ (überfällig und heute), „Diese Woche“ (bis Sonntag, einschließlich überfälliger), „Später“ und „Ohne Datum“. Erledigte Aufgaben zählen nie als überfällig.
- **Filter „Phase“:** nach Vorgangsart gruppiert (Sterbefälle, Aufträge, Vorsorgen) mit den jeweiligen Phasennamen; „Ohne Phase (frei angelegt)“ für Aufgaben außerhalb der Abläufe. Im Fall erscheinen nur die Phasen dieser Vorgangsart. Die Zeile nennt die Phase mit Namen.
- **Filter „Herkunft“:** „Aus dem Ablauf“, „Frei angelegt“ oder „Abmeldungen und Assistent“; automatisch entstandene Aufgaben tragen in der Zeile das Kennzeichen „Ablauf“, „Abmeldung“ oder „Assistent“.
- **Technik:** Der Einstieg der Oberfläche (`src/main.js`) ist in überschaubare Teile unter `src/app/` aufgeteilt; an der Bedienung ändert sich nichts.
- **Übersicht über die Filter:** „n von m Aufgaben · k Filter aktiv“ mit „Filter zurücksetzen“. Der Browser merkt sich die Filter und die Sortierung der Aufgabenliste.

## 0.92.19 – Rechnungsvorschau beim Anlegen

- **Rechnung vor dem Anlegen sehen:** Der Dialog „Teilrechnung auswählen“ bzw. „Schlussrechnung vorbereiten“ zeigt rechts eine Vorschau. Netto, Umsatzsteuer je Steuersatz, durchlaufende Posten und Rechnungsbetrag stehen sofort da; das Blatt aus der eigenen Rechnungsvorlage folgt etwa eine Sekunde nach der letzten Änderung von Auswahl, Mengen oder Leistungszeitraum. Fehlende Angaben (Leistungszeitraum, Anschrift des Rechnungsempfängers, kritische Prüfpunkte) stehen unter „Vor dem Anlegen klären“.
- **Nichts wird angelegt:** Die Vorschau vergibt keine Rechnungsnummer („(wird bei Anlage vergeben)“), zeigt keinen Zahlungs-QR-Code, legt keine Datei ab und bucht keine Mengen. Vorschau und angelegte Rechnung rechnen mit denselben Regeln.
- **Abschaltbar:** Der Schalter „Vorschau anzeigen“ blendet die Vorschau aus, etwa bei einem langsamen Office-Server; der Browser merkt sich die Wahl. Antwortet der Office-Server sehr langsam (über sechs Sekunden), wird das Blatt nur noch mit „Aktualisieren“ neu gesetzt.
- **Vorschauen ohne Papierkorb:** Für jede PDF-Vorschau (Rechnung, Auftrag, KVA, Dokumentvorlage) legte die App eine Hilfsdatei mit den ausgefüllten Angaben an, die beim Löschen im Papierkorb des Kontos landete. Sie wird jetzt endgültig gelöscht; Altbestände räumt der Wartungsjob aus den Papierkörben der Bestatter-Konten. Andere Einträge im Papierkorb bleiben unberührt.
- **Vorschau einer Lastschrift-Rechnung:** zeigt kein Muster eines Zahlungs-QR-Codes mehr (wie die erzeugte Rechnung).
- **Dokumente im Fall mit Symbolknöpfen:** Jede Zeile im Reiter „Dokumente“ ist jetzt eine kompakte Zeile mit Name, Status (bei Eingängen der Dokumentart), Herkunft und Datum sowie den Symbolen Vorschau, Herunterladen, E-Mail und Drucken; „In Nextcloud bearbeiten“, „PDF öffnen“ und weitere Aktionen stehen unter ⋮. Die Ansicht „Dokumente“ im Hauptmenü bleibt unverändert.
- **Jedes Dokument einmal und in der richtigen Gruppe:** Uploads stehen unter „Eingegangen“ statt unter „Erstellt“, Rechnungen unter „Rechnungen“ mit ihrer Nummer („Rechnung RE-2026-000004“). Entwurf und PDF eines Dokuments erscheinen als eine Zeile, nicht mehr zusätzlich als einzelne Dateien.
- **Fall auf einen Blick kompakter:** Die Zeilen der Karten „Verstorbene“, „Auftraggeber“ und „Beisetzung“ stehen enger beieinander.
- **Handbuch:** erklärt, wo festgelegt wird, welche Dokumente ein Fall erwartet oder zu erstellen hat (Customizing → Abläufe, „Erledigt sich selbst, wenn …“).
- **Bestattungsvarianten übersichtlich pflegen:** Stammdaten → Wertelisten → „Bestattungsvarianten“ zeigt die Varianten jetzt in Spalten wie bei der Auswahl im Fall: „Bestattungsart“ › „Unterauswahl 1“ › „Unterauswahl 2“. Darunter stehen Bezeichnung, Zuordnung, „Verschieben nach …“ und „Verwendet in“ (Fälle, Variantenregeln, Anlagevorlagen). Die Zuordnung (Feuer-/Urnenbestattung, Erdbestattung, fachlich offen) wird nur bei der Bestattungsart gewählt und gilt für alle Untervarianten. Technische Schlüssel bildet die App aus der Bezeichnung; sie stehen unter „Technische Angaben“. Sortieren je Spalte per Ziehen, Alt+Pfeiltaste oder „Nach oben“/„Nach unten“; Löschen erscheint nur, wenn nichts mehr auf die Variante verweist.
- **Wertelisten:** Ein neuer Eintrag kommt nach einem Umsortieren wieder ans Ende der Liste statt zwischen bestehende Einträge.
- **Personalausweis und Sterbefallanzeige im Standardablauf:** Neue Dokumentart „Personalausweis“ (Ablage „01 Stammdaten“, aktiv). Der „Standardablauf Sterbefall“ im Standard-Einrichtungspaket erwartet den Personalausweis nach der Anlage und verlangt nach dem Auftrag die Sterbefallanzeige; beide stehen im Reiter „Dokumente“ unter „Offen“ und erledigen sich mit dem Hochladen bzw. der finalen Ausgabe. Bestehende Installationen spielen die Ablaufvorlage unter Administration → Einrichtungspaket mit „Ersetzen“ ein; laufende Fälle behalten ihre Schritte. Hat eine Installation schon eine eigene Dokumentart „Personalausweis“, wird keine zweite angelegt.

## 0.92.18 – Fallakte auf einen Blick, Dokumente, Feststellung des Todes

- **Fall auf einen Blick:** Die Übersicht eines Sterbefalls beginnt mit drei Karten „Verstorbene“, „Auftraggeber“ und „Beisetzung“ mit den wichtigsten Angaben und Terminen (Trauerfeier, Einäscherung, Beisetzung). Ein „!“ zeigt fehlende Angaben, „›“ springt zum passenden Reiter.
- **Offene Aufgaben in Kurzform:** Die Kachel „Aufgaben“ der Übersicht listet bis zu fünf offene Aufgaben mit Fälligkeit („überfällig“, „heute“, „morgen“) und Zuständigen; eine Aufgabe lässt sich direkt abhaken.
- **Dokumente übersichtlicher:** Der Reiter „Dokumente“ gliedert alle Dokumente des Falls in „Offen“, „Erstellt“, „Eingegangen“ und „Rechnungen“, mit Suche und Filter. „Offen“ zeigt, welche Dokumente der Ablauf noch erwartet (zum Beispiel Todesbescheinigung oder Sterbeurkunde) und welche zu erstellen sind; „Hochladen“ wählt dabei die passende Dokumentart vor. Hochladen und neue Dokumente aus Vorlagen sind aufklappbar, der Reiter zeigt die Zahl offener Dokumente.
- **Nachweis der Geburt und Geburtsregisternummer:** Unter „Geburt“ wählen Sie, ob ein deutsches Standesamt, eine Behörde im Ausland, eine eidesstattliche Versicherung vorliegt oder die Beurkundung nicht nachweisbar ist; es erscheinen nur die passenden Felder. Registernummer und -jahr ergeben die Geburtsregisternummer, zum Beispiel „G 1234/1958“; eingefügtes „G 1234/1958“ wird automatisch getrennt.
- **Anzeigender der Sterbefallanzeige:** Unter „Sterbedaten“ wählen Sie Bestattungsunternehmen (eigener Betrieb vorbelegt), Polizei (Dienststelle, Sachbearbeiter/in, Vorgangsnummer), Einrichtung oder andere Person – aus dem Adressbuch, mit „Neu“ oder von Hand. Die Sterbefallanzeige übernimmt den Anzeigenden.
- **Eingetragene Lebenspartnerschaft:** Überschriften und Beschriftungen der Familienangaben passen sich dem Familienstand an – „Ehepartner/in“ und „Ehe“ bzw. „Lebenspartner/in“ und „Lebenspartnerschaft“, für verwitwet und geschieden entsprechend; es erscheinen nur die passenden Datumsfelder.
- **Internationale Sterbeurkunden:** „Auftrag / KVA“ hat das Feld „Sterbeurkunden international (gebührenpflichtig)“. Unter Customizing → Fremdkosten lässt sich ein Artikel mit dieser Anzahl als typische Position hinterlegen; das Standard-Einrichtungspaket bringt Artikel 72020 „Internationale Sterbeurkunden“ mit.
- **Neue Platzhalter** für Dokumentvorlagen: Geburtsregisternummer, Anzeigender, Partnerbezeichnung und Anzahl internationaler Sterbeurkunden.
- **Feststellung des Todes:** Das Feld unter Stammdaten → „Sterbedaten“ hält jetzt fest, wer den Tod festgestellt hat: Hausarzt, ärztlicher Bereitschaftsdienst, Krankenhausarzt, Notarzt mit vorläufiger Todesbescheinigung, Notarzt mit vollständiger Leichenschau, im Ausland festgestellt oder „Leichenschau steht noch aus“. Die bisherige Liste „Kenntnis des Todeszeitpunkts“ wiederholte nur die Angabe zum Todeszeitpunkt. Beim Update wird sie ersetzt, wenn sie noch die mitgelieferten Einträge hat; eine selbst gepflegte Liste bleibt und heißt nur neu.
- **Hinweis „Leichenschau ausstehend“:** Bei vorläufiger Todesbescheinigung durch den Notarzt oder noch ausstehender Leichenschau zeigt der Fallkopf diesen automatischen Hinweis, bis die Todesbescheinigung vorliegt.
- **Wertelisten:** Die Liste links und die Einträge rechts haben eine eigene Bildlaufleiste; nach der Wahl einer weiter unten stehenden Liste springt die Ansicht nicht mehr an den Anfang. Gleiches gilt für Customizing → „Abläufe“.
- **Alte Werte bleiben erhalten:** Steht in einem Fall ein Wert, den die Werteliste nicht mehr enthält, zeigt die Stammdatenmaske ihn mit „(nicht mehr in der Werteliste)“ an und leert ihn beim Speichern nicht mehr.

## 0.92.17 – Testbetrieb und Produktivbetrieb

- **Testbetrieb für Testinstanzen:** Eine neu installierte App arbeitet im Testbetrieb. E-Mails aus der App – Abmeldungen, Dokumente und Rechnungen aus dem Geschäfts-Postfach, die Ausfertigung des am Tablet unterschriebenen Auftrags – gehen dann an die eigene Adresse der angemeldeten Person statt an Standesamt, Kassen, Banken oder Angehörige. Der Betreff beginnt mit „[TEST]“, oben im Text steht der eigentliche Empfänger; die Versanddialoge zeigen das vor dem Senden an. Drucken bleibt möglich.
- **Kennzeichnung:** Erzeugte Dokumente tragen im Testbetrieb in der Fußzeile „Testumgebung – Musterdokument“ (abschaltbar), DATEV-Exporte beginnen mit „TEST_“. Eine gelbe Leiste oben auf jeder Seite zeigt den Testbetrieb an, die Systemprüfung den neuen Eintrag „Betriebsmodus“. KI-Dienste laufen im Testbetrieb nur nach Freigabe durch den Serverbetreiber.
- **Produktivstart:** Unter Administration → „Systemprüfung“ → „Betriebsmodus“ prüft „Produktivstart vorbereiten …“ die Voraussetzungen und zeigt, was entfernt wird. Nach Bestätigung sichert die App die Testdaten, entfernt Fälle, Rechnungen, Abmeldungen, Termine und das Protokoll des Testbetriebs, lässt die Nummernkreise neu beginnen und behält Einstellungen und Stammdaten. Danach gehen E-Mails an die eingegebenen Empfänger. Zurück in den Testbetrieb nur auf dem Server (`occ bestatter:operating-mode`); Testinstanzen lassen sich dort auf den Testbetrieb festlegen.
- **Bestehende Installationen** bleiben beim Update im Produktivbetrieb; es ändert sich nichts.

## 0.92.16 – Meldung neuer Versionen

- **Neue Version verfügbar:** Die App fragt einmal täglich bei den Releases nach, ob es eine neuere Version gibt. Ist eine verfügbar, erhalten die Bestatter-Administratoren eine Nextcloud-Benachrichtigung (Glocke, auf Wunsch auch als Push in der Nextcloud-App), „Mein Arbeitstag“ zeigt einen Hinweis und Administration → „Systemprüfung“ den neuen Abschnitt „App-Aktualisierung“ mit „Jetzt prüfen“, Änderungen und Anleitung. Sicherheitsupdates sind hervorgehoben.
- **Geprüfte Angaben, keine Kundendaten:** Die Versionsdatei gilt nur mit gültiger Signatur. Übertragen wird nur die Abfrage selbst – keine Version, keine Kunden- oder Falldaten. Die Prüfung lässt sich in der Systemprüfung ausschalten.
- **Update mit einem Befehl:** `bin/bestatter-update.sh --latest` lädt die neueste Version, prüft Signatur und Prüfsumme und spielt sie wie bisher mit Sicherung und Prüfung ein (erst Probelauf, dann mit `--execute`). Die App aktualisiert sich weiterhin nicht selbst aus dem Browser.

## 0.92.15 – Behördenvorlagen nach Bundesland

- **Bundesland für deutsche Niederlassungen:** Unter Stammdaten → „Niederlassungen“ lässt sich jetzt auch für Deutschland ein „Bundesland“ wählen (optional). Behördenvorlagen nehmen dann zuerst die Landesfassung aus dem Vorlagen-Unterordner, zum Beispiel *Vorlagen/DE/HB* für Bremen, sonst die bundesweite Fassung. Der Platzhalter `{{case.branch_federal_state}}` schreibt das Bundesland in Dokumente.
- **Länderfassungen sichtbar und übertragbar:** Customizing → „Dokumentvorlagen“ kennzeichnet Vorlagen mit Landesfassung („Länderfassung DE/HB“). Das Einrichtungspaket überträgt Landesfassungen mit und legt sie im passenden Unterordner ab; eine vorhandene wird nur mit „Ersetzen“ überschrieben und bleibt als datierte Kopie erhalten.
- **Behördenvorlagen im Standard-Einrichtungspaket:** Antrag auf Feuerbestattung, Anmeldung der zweiten Leichenschau, Übergabeverzeichnis für das Standesamt, Anmeldung einer Bestattung beim Friedhof, Antrag auf ein Grabnutzungsrecht und ein Einsargungsprotokoll – als Arbeitsentwurf zum Prüfen vor dem Versand, für Bremen mit eigener Landesfassung (Institut für Rechtsmedizin, qualifizierte Leichenschau). Der „Standardablauf Sterbefall“ des Pakets erzeugt sie per Knopf in den passenden Schritten.
- **Krematorium im Fall:** Neues Stammdatenfeld „Krematorium aus Nextcloud-Kontakten“ (Abschnitt „Bestattung“, Kontaktgruppe *Krematorien*). Antrag auf Feuerbestattung und Anmeldung der zweiten Leichenschau übernehmen Name und Anschrift; neue Platzhalter `{{case.crematorium}}`, `{{case.crematorium_address}}` und `{{case.cemetery_address}}`.
- **Termine in Dokumenten:** Neue Platzhalter `{{schedule.einaescherung.date}}`, `{{schedule.beisetzung.date}}`, `{{schedule.trauerfeier.date}}` (jeweils auch `.time` und `.location`) lesen die Termine des Falls – auch unbestätigte, nicht abgesagte. Die Behördenvorlagen füllen damit Einäscherungs-, Beisetzungs- und Trauerfeiertermin. Das Standard-Einrichtungspaket bringt dazu die Terminart „Einäscherung“ und im Schritt „Krematoriumstermin bestätigen“ den Knopf „Termin „Einäscherung“ anlegen“.

## 0.92.14 – Erledigte Termine und Aufgaben aufräumen

- **Kalender aufräumen:** Sechs Monate nach dem Fallabschluss nimmt die App erledigte Termine und Aufgaben abgeschlossener und stornierter Fälle aus den Nextcloud-Kalendern und Aufgabenlisten, auch die Kopien bei weiteren Zuständigen. In der Fallakte bleiben sie und tragen „aus dem Kalender genommen (Fall abgeschlossen)“; der Fall-Verlauf nennt die Anzahl. Offene und künftige Einträge bleiben im Kalender. Wird der Fall wieder geöffnet, schreibt Speichern den Eintrag erneut in den Kalender. Läuft täglich automatisch; einstellbar unter Administration → Systemprüfung → „Datenschutz und Betriebsverfahren“ („Kalender aufräumen“, 1 bis 60 Monate), von Hand mit `occ bestatter:calendar-archive`.
- **Eigene Löschfristen:** „Erledigte Einträge ohne Fallbezug löschen nach“ (Standard 1 Jahr) und „Termine und Aufgaben abgeschlossener Fälle löschen nach“ (Standard 0 = erst mit dem Fall; ohne Legal Hold und Vorsorgen). Gelöscht wird in App und Kalendern, die Protokollinhalte werden geleert. Wie bei Fällen nur bei eingeschalteter Aufbewahrungsprüfung mit `occ bestatter:retention` (neu: `--scope=records` bzw. `--scope=cases`); die Kachel „Termine und Aufgaben löschen“ zeigt die Vorschau.
- **Zurückholen:** Ein aus der Sicherung zurückgeholter Fall legt bereits herausgenommene Termine und Aufgaben nicht erneut in die Kalender.

## 0.92.13 – Fall aus Dokument anlegen, Anlagevorlagen

- **Neuer Anlage-Dialog:** „Neuen Sterbefall anlegen“, „Neuen Auftrag anlegen“ und „Neue Vorsorge anlegen“ öffnen einen gemeinsamen Dialog. Unter „Fall aus Dokument anlegen“ laden Sie einen Erfassungsbogen oder ein anderes Dokument (PDF oder Foto) hoch; die Texterkennung bietet die erkannten Angaben mit Häkchen zur Übernahme an und belegt leere Felder vor. Das Dokument wird in der Akte unter „Dokumente“ abgelegt.
- **Vorlage:** Im selben Dialog wählen Sie eine Anlagevorlage wie „Erdbestattung mit Trauerfeier“ oder „Feuerbestattung mit Urnentrauerfeier“. Sie setzt Bestattungsvariante und Trauerfeier (bei Vorsorgen als Bestattungswunsch, bei Aufträgen zusätzlich die Auftragsart) und übernimmt die hinterlegten Leistungen und Pakete als Entwurf, im Sterbefall auf Wunsch mit den typischen Fremdkosten. Bei Vorsorgen übernimmt das Dokument nur Angaben zur vorsorgenden Person; das Geburtsdatum bleibt Pflicht. Unter der Auswahl steht, was die Vorlage bewirkt.
- **Weiter erfassen:** „Anlegen und weiter erfassen“ öffnet die neue Akte direkt in den Stammdaten; ein Hinweis oben nennt, was übernommen wurde. „Leere Erfassungsmaske“ führt wie bisher ohne Dialog in die Erfassung eines Sterbefalls.
- **Customizing → Anlagevorlagen:** Vorlagen pflegen Bestatter-Administratoren mit Bezeichnung, Beschreibung, Geltung (Sterbefälle, Aufträge, Vorsorgen), Bestattungsvariante, Trauerfeier, Auftragsart und Leistungen. Das Standard-Einrichtungspaket bringt zehn Beispielvorlagen mit (zwei davon für Vorsorgen); das Einrichtungspaket überträgt Anlagevorlagen und jetzt auch die Auftragsarten.

## 0.92.12 – Internetrecherche öffentlicher Stellen

- **Stelle recherchieren:** Ist die kontrollierte Internetrecherche eingeschaltet, bietet der Bestatter-Assistent die Schnellwahl „Stelle recherchieren“. Sie schreibt *Recherchiere Standesamt in* ins Eingabefeld; Art und Ort ergänzen, mit Enter prüfen. Der Assistent versteht außerdem mehr Formulierungen („Finde das Krematorium in Bremen“, „Suche den Friedhof Riensberg und lege einen Kontakt an“, „Recherchiere Amtsgericht Bremen“) und mehr Arten öffentlicher Stellen (Gerichte, Kirchengemeinden, Krankenhäuser, Pflegeheime …). Ein Ort ohne „in“ („Standesamt Bremen-Mitte“) genügt.
- **Übernommene Kontakte:** Treffer erhalten Kategorien wie *Standesämter*, *Friedhöfe* oder *Krematorien* und erscheinen damit in den Auswahllisten der Stammdaten (bisher nicht). Die Notiz des Kontakts nennt Quelle, Link und Abrufdatum.
- **Verständliche Meldungen:** Ist die Recherche ausgeschaltet oder OpenStreetMap nicht erreichbar, sagt der Assistent das in klaren Worten und nennt den nächsten Schritt.
- **Systemprüfung:** Neuer Eintrag „Internetrecherche öffentlicher Stellen“ – Erreichbarkeit von OpenStreetMap vom Server aus, Proxy, Nextcloud Kontakte und Bestatter-Assistent.
- **Nutzungsregeln von OpenStreetMap:** höchstens eine Anfrage je Sekunde, gleiche Suchen bis zu 24 Stunden aus dem Zwischenspeicher, eindeutige Kennung der App, optionale „Kontakt-E-Mail für OpenStreetMap (optional)“ und die Quellenangabe *© OpenStreetMap-Mitwirkende* bei den Treffern.

## 0.92.11 – Rechnungsversand setzt den Status, ruhigere Abrechnungsprüfung

- **Rechnung per E-Mail versendet:** Wird eine freigegebene Rechnung (auch Stornorechnung oder Gutschrift) im Reiter „Dokumente“ mit „Mit Geschäfts-Postfach senden“ verschickt und vom Mailserver angenommen, steht sie im Reiter „Finanzen“ automatisch auf „versendet“ – wie bei den Abmeldungen. „Versand dokumentieren“ bleibt für den Versand per Post oder aus dem eigenen Mailprogramm; die Rückfrage dort sagt das jetzt so (bisher: „Die App versendet keine E-Mail“).
- **Abrechnungsprüfung:** Noch nicht erbrachte Leistungen erscheinen gesammelt als ein blauer Hinweis „Noch nicht erbracht“ statt als je ein rotes „KRITISCH“; das Ergebnis lautet dann „Leistungen offen“. Für eine Teilrechnung ist das kein Hindernis, vor der Schlussrechnung prüft der Dialog weiterhin streng.
- **Barrierefreiheit:** Die automatischen Feldnamen in Tabellen trennen Bezeichnung und Nummer mit einem Leerzeichen („Überführung im Stadtgebiet 11010“).

## 0.92.10 – Schnellerer Start, Leistungszeitraum, Bedienung und Barrierefreiheit

- **Schnellerer Start:** Die App lädt ihre Kataloge (Artikel, Niederlassungen, Vorlagen, Terminarten, Zuschläge, Marker …) beim Öffnen in einer einzigen Abfrage statt in sechzehn. Statt 29 Abfragen sind es beim Start noch 11; der Server hat dafür nur noch rund ein Fünftel der Arbeit. Direkt nach dem Start werden Aufgaben, Termine und der Arbeitstag nicht mehr ein zweites Mal geladen, wenn die Synchronisation mit Nextcloud nichts Neues gebracht hat.
- **Aufgaben und Termine:** Die Hauptansichten laden erledigte Aufgaben sowie bestätigte, abgesagte und erledigte Termine nur aus den letzten 90 Tagen; offene Einträge erscheinen immer. „Ältere Einträge laden“ unter der Liste holt den Rest dazu. In der Fallakte stehen weiter alle Einträge des Falls. So bleibt der Start auch mit vielen Fällen schnell.
- **Leistungszeitraum der Rechnung:** Der Rechnungsdialog schlägt den Zeitraum aus dem Fall vor – vom Auftragsdatum bzw. dem ersten Termin ab dem Sterbetag (etwa der Überführung) bis zum letzten stattgefundenen Termin (etwa der Beisetzung). Bisher endete er immer am Tag der Rechnungsvorbereitung. Unter den Datumsfeldern steht, woraus der Vorschlag stammt.
- **Barrierefreiheit:** Eingabe- und Auswahlfelder in Tabellen (z. B. Terminplanung und Zuschlagsstaffeln im Customizing) haben jetzt Namen für Screenreader aus Spalte und Zeile, etwa „Dauer – Trauerfeier“. Kleine Überschriften wie „FALLAKTE“ und die Fallnummern im Dashboard haben ausreichend Kontrast; Links im Text sind unterstrichen.
- **Assistent-Knopf:** Am Ende jeder Seite bleibt unter dem schwebenden Knopf „Assistent“ Platz, sodass er kein Feld und keinen „Speichern“-Knopf mehr verdeckt.
- **Pflichtfelder:** Vor- und Nachname eines neuen Sterbefalls (bei Aufträgen der Name) sind mit * als Pflichtfeld gekennzeichnet.
- **Preise:** Preisfelder in den Leistungen und im Artikelstamm zeigen Beträge mit Komma (590,00) und nehmen Komma oder Punkt an; auf Tablets erscheint der Ziffernblock.
- **Kleinigkeiten:** Unter Länderprofile steht Deutschland an erster Stelle. Defekte Daten beim Speichern melden „Die übermittelten Daten konnten nicht gelesen werden …“ statt „Syntax error“.
- **Programmcode:** Die statische Prüfung des PHP-Codes ist strenger (PHPStan Stufe 5 statt 3); ungenutzter Code und überflüssige Prüfungen sind entfernt. Am Verhalten der App ändert sich dadurch nichts.

## 0.92.9 – Rechnungsbild, Vertragsschluss, breite Tabellen, Freigabe mit Rückfrage

- **Rechnung und Korrekturbeleg:** Die Spalte „Leistung“ ist deutlich breiter, Bezeichnungen brechen nicht mehr mitten im Wort um („Einäscherungssarg Kiefer“ statt „Einäscherung/ssarg Kiefer“). Im Fuß stehen USt-IdNr., Steuernummer, Register und Geschäftsführung in einer Zeile; leere Angaben entfallen samt Bezeichnung (bisher z. B. „Geschäftsführung:“ ohne Namen). Unveränderte Vorlagen früherer Versionen ersetzt die App automatisch; eigene Vorlagen können den neuen Platzhalter `{{case.branch_legal_line}}` nutzen.
- **Auftrag festschreiben:** Die Prüfung vor dem Festschreiben verlangt jetzt die Angabe „Vertragsschluss“ (Geschäftsräume, außerhalb oder Fernabsatz). Bisher ließ sich der Auftrag ohne sie festschreiben, und die Auftrags-PDF scheiterte danach.
- **Breite Tabellen:** Texte in Tabellen brechen wieder um (Nextcloud verhinderte das für alle Tabellen). Dokumentarten passen damit ganz auf den Bildschirm; in Terminarten, Zuschlagsstaffeln, Leistungen und Finanzen steht die letzte Spalte mit „Speichern“ bzw. „Entfernen“ fest am rechten Rand. Zahlenfelder wie „Dauer“ zeigen ihren Wert vollständig, und die Länderprofile bleiben in ihren Karten.
- **Rechnung freigeben:** „Freigeben“ ist ausgegraut, bis das verbindliche Prüfdokument erzeugt ist, und fragt vor der endgültigen Freigabe noch einmal nach. Nach „Verbindliches Prüfdokument erzeugen“ aktualisiert sich die Rechnungsliste sofort.

## 0.92.8 – Sicher speichern, Härtungen vor dem Pilotbetrieb

- **Automatisches Speichern:** Wer in Stammdaten oder Auftragsformular schnell hintereinander mehrere Felder ändert, sieht nicht mehr „Der Fall wurde inzwischen von einer anderen Person geändert“, und die letzte Eingabe geht nicht mehr verloren. Die App speichert die Änderungen jetzt nacheinander; Eingaben während eines laufenden Speicherns werden direkt danach mitgespeichert. Betroffen war vor allem langsamere Verbindungen (Tablet, WLAN, VPN) und das Anlegen eines neuen Falls.
- **Auswertungen und Debitorenliste (CSV):** Werte, die mit =, +, -, @ beginnen (etwa ein entsprechend eingegebener Name), werden mit vorangestelltem Hochkomma ausgegeben. Excel und LibreOffice führen sie so nicht als Formel aus. Zahlen bleiben unverändert; Leistungskatalog und Warengruppen (zum Wiedereinlesen) sind nicht betroffen.
- **Dateien der Fallakte:** PDF, Bilder (PNG, JPEG, GIF, WebP), Text- und JSON-Dateien öffnen weiter direkt im Browser. Andere Formate – etwa HTML- oder SVG-Dateien, die über Nextcloud-Dateien in den Fallordner gelangt sind – werden heruntergeladen statt im Browser angezeigt.
- **Doppelte Einträge bei gleichzeitigen Klicks:** Wird derselbe KVA bzw. Auftrag zweimal gleichzeitig festgeschrieben, erscheint wieder die vorgesehene Meldung „Für diesen Beleg … besteht bereits ein Eintrag“ statt eines technischen Fehlers. Ebenso bei der gleichzeitigen Erstanlage der Wertelisten und Zuschlagsstaffeln.
- **Weniger Warnungen im Nextcloud-Protokoll:** Die App fragt den Stand der Ersteinrichtung nur noch für Bestatter-Administratoren ab. Bisher erzeugte jeder Seitenaufruf einer Mitarbeiterin ohne Administrationsrechte eine abgewiesene Anfrage und eine Warnung im Protokoll.
- **Schnellerfassung:** Die Abfrage einer unbekannten Transkription meldet „nicht gefunden“ statt eines technischen Fehlers.

## 0.92.7 – Schlankeres Protokoll, Formulare direkt aus der Abmeldung

- **Fall-Verlauf und Protokoll wachsen langsamer:** Speichern ohne Änderung, der reine Abgleich mit Nextcloud Aufgaben und Kalender (neue Versionsstempel, Kennungen) und erneute Übertragungsversuche erzeugen keinen Protokolleintrag mehr. Bei einer Änderung speichert das Protokoll nur noch die geänderten Felder statt des ganzen Datensatzes vorher und nachher.
- **Weiter protokolliert:** jede fachliche Änderung mit Person, Zeitpunkt und den geänderten Feldern, außerdem wenn eine Übertragung nach Nextcloud scheitert oder wieder gelingt und wenn ein Termin oder eine Aufgabe in Nextcloud gelöscht wurde. Der Fall-Verlauf zeigt dieselben Angaben wie bisher; ältere Einträge bleiben unverändert. Die Verkettung des Protokolls ist davon nicht berührt.
- **Abmeldungen:** Die Standesamtliche Anzeige zeigt nicht mehr den Hinweis „Im Fall ist noch keine Sterbeurkunde vorhanden.“ – die Sterbeurkunde stellt ja erst das Standesamt aus. Bei allen anderen Abmeldungen bleibt der Hinweis.
- **Formular direkt aus der Abmeldung:** Gehört zu einer Abmeldung ein Formular – etwa die „Rentenservice – Änderungsanzeige im Sterbefall“ –, erzeugt „Formular erzeugen und anhängen“ es mit den Angaben des Falls und der Abmeldung und hängt das PDF gleich an. Beim Rentenservice sind damit Absender, bisherige Anschrift, Tag der Eheschließung, Witwe bzw. Witwer und das Ankreuzfeld für den Vorschuss ausgefüllt; Kontoangaben und Unterschrift ergänzen die Angehörigen auf dem Ausdruck. Bei „Vorschuss für Witwe/Witwer beantragen?“ = „Ja“ übernimmt die Abmeldung Name, Geburtsdatum und Anschrift des Ehepartners aus den Stammdaten. Eine unveränderte ältere Fassung der Formularvorlage ersetzt die App automatisch.

## 0.92.6 – Gelöschten Fall aus der Sicherung zurückholen

- **Fall zurückholen:** Ein versehentlich gelöschter Sterbefall, Auftrag oder eine Vorsorge lässt sich aus einem vollständigen Sicherungspaket in die laufende Installation zurückholen – unter Administration → „Backup & Restore“ mit „Fall zurückholen“ am Sicherungspaket oder per `occ bestatter:restore-case`. Die Liste zeigt die gelöschten Fälle der Sicherung mit Zeitpunkt und Person des Löschens; „Prüfen“ zeigt vorher, was zurückkommt und was sperrt.
- **Was zurückkommt:** Falldaten, Rechnungen mit ihren Nummern, die Dokumente der Fallakte und der Fall-Verlauf mit dem Stand der Sicherung. Termine und Aufgaben werden in den Nextcloud-Kalendern neu angelegt, Verknüpfungen mit Aufträgen oder Vorsorgen wiederhergestellt.
- **Sicher:** Vorhandene Daten werden nie überschrieben. Ist die Fallnummer, eine Rechnungsnummer oder der Ablageort inzwischen belegt, nennt der Prüflauf den Grund und das Zurückholen bleibt gesperrt. Vorher legt die App einen App-Snapshot ab; schlägt etwas fehl, nimmt sie alles zurück.
- **Sicherungspakete** enthalten jetzt zu jeder Datei ihre Datei-ID; Fälle aus älteren Paketen werden über den Ablageort zugeordnet.
- **Restore in eine neue Installation:** Nextcloud vergibt den eingespielten Dateien neue Datei-IDs. Der Restore schreibt die Verweise in den Falldaten jetzt darauf um; bisher ließen sich erzeugte Dokumente danach nicht öffnen und erschienen in der Fallakte ohne Dokumentart und Status. Für Installationen, die mit einer älteren Version wiederhergestellt wurden, ordnet `occ bestatter:repair-file-references` die Verweise über den Ablageort neu zu (zuerst als Prüflauf).
- **Stammdaten → Marker:** Die Knöpfe in der Tabelle („Bearbeiten“, Reihenfolge, „Löschen“) haben wieder die Größe der übrigen Tabellen; „Löschen“ wird nicht mehr abgeschnitten.
- **Mitgelieferte Vorlagen:** Rechnung, Korrektur und Kondolenzliste-Deckblatt tragen neutrale Dokumenteigenschaften. Der Inhalt ist gleich; unveränderte Vorlagen aus früheren Versionen ersetzt die App beim nächsten Erzeugen automatisch.

## 0.92.5 – Korrektur: Nach der Wiederherstellung kein Nextcloud-Upgrade mehr nötig

- **Restore:** Die Wiederherstellung übernahm aus der Sicherung auch die von Nextcloud verwalteten App-Angaben, darunter die installierte Version. War die Sicherung mit einer älteren App-Version erstellt, meldete Nextcloud danach „Nextcloud or one of the apps require upgrade“. Diese Angaben bleiben jetzt am Ziel unverändert.

## 0.92.4 – Korrektur: Wiederherstellung trotz Protokoll aus der Einrichtung

- **Restore in eine neu aufgebaute Installation:** 0.92.3 hielt Protokolleinträge aus Installation und Einrichtungspaket fälschlich für Protokoll zu Fällen und brach mit „Das Ziel enthält bereits Falldaten (… Protokolleinträge zu Fällen)“ ab. Einträge ohne Fallbezug werden jetzt richtig erkannt und – wie die übrigen Einstellungen – durch den Stand der Sicherung ersetzt.

## 0.92.3 – Wiederherstellung in eine neu aufgebaute Installation

- **Restore in eine neue Installation:** Ein Sicherungspaket ließ sich in eine frisch installierte App nicht einspielen („Das Ziel enthält bereits Bestatter-Daten“), weil schon die automatisch angelegte Standardpreisliste, die Wertelisten oder ein eingespieltes Einrichtungspaket als vorhandene Daten galten. Gesperrt wird jetzt nur noch, wenn das Ziel Falldaten enthält (Fälle, Aufgaben, Termine, Rechnungen, Protokoll zu Fällen). Einstellungen und Stammdaten der Zielinstallation werden durch den Stand der Sicherung ersetzt; vorher legt die App automatisch einen App-Snapshot des Zielstands im Sicherungsordner ab.
- **Klare Meldung:** Ist das Ziel nicht frei, nennt der Restore die vorhandenen Falldaten mit Anzahl. Der Prüflauf zeigt zusätzlich, welche Einstellungen und Stammdaten beim Einspielen ersetzt werden.
- **Vorhandene Dateien:** Liegt eine Datei mit gleichem Inhalt schon am Ziel (z. B. eine mitgelieferte Dokumentvorlage), wird sie übersprungen. Eine abweichende Dokumentvorlage oder ein abweichendes Artikelbild bleibt mit dem Zusatz „(vor Wiederherstellung …)“ erhalten, die gesicherte Fassung wird eingespielt. In Fallakten bleibt es beim Abbruch.

## 0.92.2 – Systemprüfung: Gruppen verständlich melden

- **„Installationsparameter öffnen“ wirkt wieder:** Der Knopf in der Systemprüfung springt jetzt zum Abschnitt „Installationsparameter“ auf derselben Seite und setzt den Cursor in das betroffene Feld (z. B. „Administrationsgruppen“). Bisher blieb die Seite unverändert stehen. Knöpfe „Systemprüfung öffnen“, die in der Systemprüfung auf sich selbst zeigten, entfallen dort.
- **Klare Meldung bei nicht gefundenen Gruppen:** Die Systemprüfung nennt die eingetragene Gruppe, die Folge (z. B. „nur Nextcloud-Systemadministratoren haben Administrationsrechte“) und genau, wo welche Gruppen-ID einzutragen ist. Wurde eine Gruppe in Nextcloud umbenannt, steht dabei, dass der neue Name nur der angezeigte Name ist und wie die Gruppen-ID lautet.
- **Gruppen-ID mit einem Klick übernehmen:** Unter „Installationsparameter“ steht an Mitglieder-, Administrations- und Rollengruppen ein Hinweis, wenn Nextcloud die Gruppe nicht kennt – bei umbenannten Gruppen oder anderer Schreibweise mit einem Knopf, der die richtige Gruppen-ID einsetzt. Nach „Installationsparameter speichern“ wird die Systemprüfung sofort neu ausgeführt.

## 0.92.1 – Niederlassung speichern, Rechnungsnummer mit Kennung

- **Niederlassung speichern:** Unter Stammdaten → „Niederlassungen“ hat jede Niederlassung jetzt eine deutlich sichtbare Schaltfläche „Niederlassung speichern“ – oben neben dem Namen und unten in der Karte. Sie sichert alle Angaben auf einmal, auch die Kennung sowie die Bank- und Unternehmensdaten. Bisher gab es dafür zwei Schaltflächen; „Bank- und Unternehmensdaten speichern“ verwarf dabei andere noch nicht gespeicherte Eingaben der Karte, etwa die Kennung. Ungespeicherte Eingaben zeigt die Karte jetzt an.
- **Rechnungsnummer mit Kennung der Niederlassung:** Neuer Baustein {KENNUNG} für den „Aufbau der Rechnungsnummer“ (Administration → Rechnungswesen). Er setzt die kurze Kennung der Niederlassung ein, die auch in der Fallnummer steht (z. B. RE-HB-2026-000001); {BRANCH} bleibt der Niederlassungsschlüssel. Beide lassen sich frei kombinieren. Bausteine werden per Klick eingefügt, fertige Beispiele lassen sich übernehmen, und die Vorschau zeigt das Ergebnis sofort.
- **Korrektur:** „Rechnungseinstellungen speichern“ reagierte nicht; die Einstellungen werden wieder gespeichert und bestätigt.

## 0.92.0 – Stammdaten und Ressourcen

- **Neuer Bereich „Stammdaten“:** Unter Einstellungen → „Stammdaten“ stehen jetzt gesammelt die Reiter „Niederlassungen“, „Ressourcen“, „Leistungen“, „Wertelisten“ und „Marker“. Bisher lagen sie verteilt unter Administration und Customizing. Terminarten, Pflichtbedarf und die Zuordnung „Ressourcen je Terminart“ bleiben unter Customizing → Terminplanung.
- **Ressourcen mit mehr Angaben:** Jede Ressource hat jetzt „Nummer / Kennung“ (z. B. das Kennzeichen HB-RL 333 oder „Raum 2“), eine Beschreibung, die Niederlassungen, in denen sie angeboten wird (Standard „Alle Niederlassungen“), und die letzte Änderung mit Name und Zeitpunkt. Im Dialog lässt sich auch gleich festlegen, bei welchen Terminarten die Ressource verwendbar ist.
- **Ressourcentypen selbst pflegen:** Kapelle, Raum, Fahrzeug und Ausstattung stehen in der neuen Werteliste „Ressourcentypen“. Eigene Typen wie Kühlzelle oder Anhänger lassen sich ergänzen, jeweils mit Mehrzahl und einem kleinen Symbol. Der Pflichtbedarf einer Terminart gilt für alle Typen.
- **Symbole überall:** Ressourcen erscheinen mit ihrem Symbol im Terminformular, in Terminlisten, in der Übersicht, bei Aufgaben mit Terminbezug und in der Zuordnung je Terminart.
- **Ressourcen je Niederlassung:** Im Terminformular stehen nur die Ressourcen der Niederlassung des Falls zur Wahl. Die Zuordnung je Terminart lässt sich nach Niederlassung filtern, und die Systemprüfung meldet, wenn eine Niederlassung den Pflichtbedarf einer Terminart nicht erfüllen kann.
- **Kalender:** Die Beschreibung des Kalendereintrags nennt die gebuchten Ressourcen mit Kennung.
- **Einrichtungspaket:** Neue Inhalte „Wertelisten“ (auch die Ressourcentypen) und „Terminplanung“ (Terminarten mit Pflichtbedarf, Ressourcen und ihre Zuordnung). So lassen sich Ressourcen aus einer Testinstallation übernehmen; vorhandene Einträge werden ergänzt, nie gelöscht. Das Standard-Einrichtungspaket bringt acht Beispielressourcen mit (inaktiv).

## 0.91.1 – Gesprächsnotiz als Notiz

- **Gesprächsnotiz der Schnellerfassung im Reiter „Notizen“:** Die Gesprächsnotiz aus der Schnellerfassung wird beim Anlegen des Falls als Notiz mit der Kategorie „Gesprächsnotiz“ gespeichert – mit Name und Uhrzeit der erfassenden Person. Sehr lange Gesprächsnotizen werden auf mehrere Notizen verteilt.
- **Ein Ort für interne Notizen:** Das Stammdatenfeld „Interne Notizen“ entfällt. Vermerke wie „Aus Auftrag … weitergeführt“ oder „Aus Vorsorge … übernommen“ stehen jetzt als Notiz „Intern“ im neuen Sterbefall.
- **Neue Kategorie „Gesprächsnotiz“:** Sie steht in Customizing → Wertelisten unter „Kategorie der Notiz“ an erster Stelle und wird in bestehende Installationen übernommen.
- **Stammdatenblatt:** Der Platzhalter {{case.notes}} enthält jetzt die Gesprächsnotizen und angehefteten Notizen des Falls (mit Datum, in einer Zeile). Alle anderen Notizen bleiben intern.
- **Herkunft sichtbar:** An Notizen aus der Schnellerfassung, aus Vorgangsübergängen und aus Nextcloud Notizen steht, woher sie stammen – auch im Markdown-Export.

## 0.91.0 – Notizen zum Fall

- **Neuer Reiter „Notizen“:** Direkt nach „Übersicht“ stehen kurze interne Notizen zum Fall – wie Kommentare mit Name, Datum und Uhrzeit, wahlweise mit Kategorie (z. B. Telefonat, Absprache mit Angehörigen, Rückruf). Wichtige Notizen lassen sich anheften; sie stehen dann oben, in der Übersicht und als Hinweis im Fallkopf. Alle mit Zugriff auf den Fall können Notizen bearbeiten und löschen; jede Änderung steht im Fall-Verlauf.
- **„+ Notiz“ von überall:** Im Fallkopf (oder mit der Taste N) öffnet sich ein kleines Fenster für eine schnelle Notiz, ohne den Reiter zu wechseln.
- **Kolleginnen und Kollegen erwähnen:** Mit „@“ und dem Namen wird jemand erwähnt und erhält eine Nextcloud-Benachrichtigung, die direkt zu den Notizen des Falls führt.
- **Notizen vom Handy übernehmen:** Wer unterwegs die Nextcloud-App „Notizen“ nutzt, legt Notizen in der Kategorie „Bestatter“ an und schreibt die Fallnummer in den Titel. Im Fall übernimmt „Aus Nextcloud Notizen übernehmen“ sie mit einem Klick.
- **Suche, Fallliste und Export:** Die Fallsuche findet auch Text in Notizen, die Fallliste zeigt ein Notizsymbol. „Falldaten exportieren“ liefert jetzt eine ZIP-Datei mit dem Fallexport und allen Notizen als lesbare Markdown-Datei; im Reiter lassen sich die Notizen auch einzeln als Markdown herunterladen.
- **Kategorien pflegen:** Die Kategorien stehen in Customizing → Wertelisten unter „Kategorie der Notiz“.
- **Korrektur:** Abmeldungen und Dokumente einer Fallakte, die eine andere Person angelegt hatte, ließen sich in einzelnen Fällen nicht ändern, obwohl sie sichtbar waren.

## 0.90.5 – Übersichtlicheres Terminformular mit Verfügbarkeit

- **Neues Terminformular:** Aufgebaut wie ein Termin im Nextcloud-Kalender – oben die Bezeichnung, darunter hervorgehoben „Wann“ mit Datum, Beginn, Ende und Status. Beginn und Ende hängen zusammen; die Belegung einschließlich Vor- und Nachbereitung steht darunter. Beschreibung, Priorität, Einordnung und Puffer liegen unter „Weitere Angaben“; Änderungsgrund und Konfliktübersteuerung erscheinen nur, wenn sie gebraucht werden.
- **Verfügbarkeit wie in Outlook:** Hinter jeder gewählten Person und Ressource steht, ob sie frei ist oder durch welchen Termin sie belegt ist. Eine Tagesleiste zeigt die Belegung des Tages; ein Klick auf eine freie Stelle übernimmt die Uhrzeit.
- **Arbeitszeit statt 0:00 Uhr:** Unter Customizing → Terminplanung lässt sich die Arbeitszeit einstellen (Standard 07:00–18:00 Uhr). Neue Termine beginnen zum Arbeitsbeginn, neue Aufgaben sind zum Arbeitsende fällig; auch die Alternativen bei Terminkonflikten richten sich danach.
- **Termine aus dem Ablauf gleich bestätigt:** Termine, die aus einem Ablaufschritt oder einer Aufgabe heraus angelegt werden, sind „Bestätigt“ vorbelegt.
- **Kein Änderungsgrund für Entwürfe:** Änderungen an einem Entwurf – auch das Bestätigen – und das erneute Bestätigen nach „Geändert“ brauchen keinen Grund mehr.
- **Trauerfeier-Termin beantwortet „Trauerfeier ja/nein“:** Ein bestätigter Termin „1. Trauerfeier“ oder „2. Trauerfeier“ setzt das offene Fallmerkmal „Trauerfeier“ auf „ja“ (mit Eintrag im Fall-Verlauf). Schritte wie „Termin für Trauerfeier abstimmen“ warten dann nicht mehr. Ein eingetragenes „nein“ bleibt bestehen; die Übersicht weist auf den Widerspruch hin.

## 0.90.4 – Fehlende Fallangaben direkt am Schritt beantworten

- **Schritte mit „?“ (Angabe fehlt):** Wartet ein Ablaufschritt auf eine Angabe im Fall – etwa „Termin für Trauerfeier abstimmen“ auf „Trauerfeier ja/nein“ –, beantworten Sie sie jetzt direkt in der Zeile mit „Trauerfeier: ja“ oder „Trauerfeier: nein“ (entsprechend „Rente: ja/nein“). Das gilt in der Übersicht, im Reiter „Aufgaben“ und im Reiter „Termine / Fristen“. Der Ablauf passt sich sofort an: Bei „ja“ wird der Schritt zur offenen Aufgabe, bei „nein“ entfällt er. Fehlt die Bestattungsart, führt „Bestattungsart festlegen“ in die Stammdaten. Bisher ging das nur über die Fallmerkmale in der Übersicht.

## 0.90.3 – Ressourcen passend zur Terminart

- **Nur passende Ressourcen im Termin:** Das Terminformular bietet nur noch die Kapellen, Räume, Fahrzeuge und Ausstattung an, die für die gewählte Terminart vorgesehen sind – bei einer Trauerfeier zum Beispiel die Kapelle, aber nicht den Aufbewahrungsraum. Ohne Terminart gibt es keine Ressourcen. Beim Wechsel der Terminart werden nicht passende Ressourcen abgewählt und genannt. Auch der Server nimmt nur zulässige Ressourcen an.
- **Matrix „Ressourcen je Terminart“:** Unter Customizing → Terminplanung legen Sie je Ressource und Terminart „zulässig“ und „vorbelegt“ fest. „Zuordnung vorschlagen“ füllt Terminarten ohne Zuordnung nach Art der Ressource vor. Ein Hinweis und die Systemprüfung melden, wenn der Pflichtbedarf einer Terminart mit den zulässigen Ressourcen nicht erfüllbar ist. Bisher vorbelegte Ressourcen gelten nach dem Update als zulässig.
- **Terminplanung aufgeräumt:** Deaktivierte Terminarten und Ressourcen bleiben im Customizing sichtbar und lassen sich wieder aktivieren. Im Formular stehen die Ressourcen nach Art gruppiert mit deutscher Bezeichnung; Mitarbeitende werden nur noch unter „Zuständige Personen“ gewählt, nicht als Ressource. Neue Terminarten und Ressourcen erhalten ihren Schlüssel automatisch aus der Bezeichnung.

## 0.90.2 – Fallnummern mit Niederlassung

- **Fallnummer mit Kennung der Niederlassung:** Unter Administration → Niederlassungen lässt sich wählen, ob Fall-, Auftrags- und Vorsorgenummern den Standort zeigen – vorn (HB-2026-0001) oder nach dem Jahr (2026-HB-0001), mit einer gemeinsamen Folge für alle Niederlassungen oder einer eigenen je Niederlassung. Ohne Einstellung bleibt alles wie bisher (2026-0001).
- **Kennung je Niederlassung:** neues Feld „Kennung in Fallnummern“ (1 bis 5 Großbuchstaben oder Ziffern, z. B. HB oder 01); es reist im Einrichtungspaket mit. Vergebene Nummern ändern sich nie, auch nicht nach einer Umstellung.
- **Erkennung:** Ablageordner, Belegeingang, das Paperless-Feld „Fallnummer“ sowie Aufgaben- und Termintitel verstehen die Nummern mit Kennung.
- **Assistent und Bedienhilfe:** Fragen zur Bedienung im Bestatter-Assistenten („Wie pflege ich Ressourcen?“) beantwortet jetzt die Bedienhilfe aus dem Handbuch; findet sie nichts – auch bei Anfragen, die der Assistent nicht versteht –, erscheint die Frage ohne Namen unter „Offene Hilfefragen“. Neuer Hilfetext zum Pflegen von Ressourcen (Fahrzeuge, Räume, Kapellen, Ausstattung).
- **Repository:** Die automatische Prüfung baut kein Installationspaket mehr; README auf den aktuellen Funktionsumfang gebracht.

## 0.90.1 – Korrekturen aus dem Pilotbetrieb, Belegeingang ohne Paperless

- **Buchhaltung:** Das Dateiformat (DATEV-Format, Buchungsstapel, Formatversion 13) steht jetzt als Hinweis unter der Überschrift statt als Plakette neben den Reitern, die wie ein Knopf ohne Funktion aussah. Dazu ein Markenhinweis: DATEV ist eine eingetragene Marke der DATEV eG; die App ist kein DATEV-Produkt.
- **Dokumente zum Fall:** Der Knopf „Mit Geschäfts-Postfach senden“ überdeckt Titel und Dateiname des Dokuments nicht mehr; auch der Versandverlauf ist wieder lesbar.
- **Administration → Assistenz:** Nach „Einstellungen speichern“ steht dort die Uhrzeit der Speicherung statt wieder „Noch nicht geändert.“. Neu ist die Anzeige, ob ein Chat-Anbieter für die Bedienhilfe eingerichtet ist.
- **Bedienhilfe:** Fragen, die sie nicht beantworten kann, landen automatisch und ohne Namen unter „Offene Hilfefragen“ – mit Grund und Anzahl, wenn dieselbe Frage öfter gestellt wird. Die Suche versteht zusammengesetzte Wörter und Partizipien besser (zum Beispiel „Wie können Rechnungsdaten exportiert werden?“). Neuer Hilfetext zum Einrichten eines Sprachmodells (LLM) für die Bedienhilfe.
- **Belegeingang – Eingangsordner:** Neben Paperless-ngx füllt jetzt auch der Nextcloud-Ordner *Bestatter/Belegeingang* den Belegeingang. Scanner, die Nextcloud-App am Handy (*Dokument scannen*), der Desktop-Client oder ein in der Mail-App gespeicherter Anhang legen Belege dort ab; sie erscheinen beim Öffnen sofort, sonst nach etwa fünf Minuten. Der Ordnername ist unter den Installationsparametern einstellbar.
- **Belegeingang – Direkt hochladen:** „Dateien hochladen“ oder Dateien auf die Fläche ziehen (PDF, XML, JPG, PNG, TIFF bis 50 MB).
- **E-Rechnungen:** XRechnung (CII und UBL) und ZUGFeRD/Factur-X werden ausgelesen – als XML-Datei oder im PDF eingebettet. Lieferant, Rechnungsnummer, Datum, Fälligkeit und Betrag sind vorbelegt, auf Wunsch werden alle Positionen übernommen; Abweichungen (Steuersatz, Nachlass, Gutschrift, Fremdwährung) werden gemeldet.
- **Texterkennung ohne Paperless:** Digital erzeugte PDFs liest die App selbst, Scans über die Nextcloud-Texterkennung, sofern unter Administration → Assistenz freigegeben. Daraus entstehen Vorschläge für Dokumentart und Fall; abgelegt wird erst nach Bestätigung. Übernommene Dateien verlassen den Eingangsordner, „Nicht übernehmen“ verschiebt sie in den Unterordner „Nicht übernommen“.

## 0.90.0 – Buchhaltungsexport (DATEV)

- **Neuer Bereich „Buchhaltung“:** Freigegebene Rechnungen, Stornorechnungen und Gutschriften werden als DATEV-Buchungsstapel (EXTF, Formatversion 13) für die Steuerberatung exportiert – ohne Nacherfassung. Sichtbar für Bestatter-Administratoren und die Rollengruppe „Buchhaltung“.
- **Export mit Vorschau und Prüfliste:** Zeitraum wählen, Belege, Buchungszeilen, Soll/Haben und neue Debitoren prüfen, dann exportieren. Fehler (fehlende Kontenzuordnung, unzulässige Belegnummer, Zeitraum über das Wirtschaftsjahr) verhindern den Export, Warnungen (Nummernlücken, Rundungsdifferenzen) werden angezeigt. Die Datei wird vor dem Herunterladen gegen die Formatregeln geprüft.
- **Buchungen:** eine Zeile je Erlöskonto und Steuersatz mit der Rechnungsnummer als Belegfeld; durchlaufende Posten auf eigenem Konto; Storno und Gutschrift im Haben mit Bezug auf die Ursprungsrechnung; Leistungsdatum, Fälligkeit und auf Wunsch Kostenstelle (Niederlassung) und Kostenträger (Fallnummer). Buchungstexte enthalten keine Namen.
- **Kein Beleg doppelt oder vergessen:** Jeder Beleg wird genau einmal exportiert; später freigegebene Rechnungen eines schon exportierten Monats nimmt der nächste Export als Nachzügler mit. Das Exportprotokoll führt Zeitraum, Summen, Datei und Prüfsumme; jede Datei lässt sich unverändert erneut herunterladen, einzelne Belege mit Begründung nachexportieren.
- **Einstellungen:** Berater- und Mandantennummer, Wirtschaftsjahr, Sachkontenlänge, SKR03/SKR04 mit Kontenvorschlag, Kontenzuordnung je Steuersatz, Bereich, Warengruppe oder Artikelart, Debitor je Rechnungsempfänger oder Sammeldebitor. Die Debitorenliste (CSV) liefert Namen und Anschriften zum Anlegen der Personenkonten in DATEV.

## 0.89.10 – Korrekturen aus einem vollständigen Musterauftrag

- **Fall abschließen nach Storno und Neuausstellung:** Sind alle erbrachten Leistungen bereits mit Teilrechnungen berechnet, verlangt die Abschlussprüfung keine Schlussrechnung mehr; es genügt, dass diese Teilrechnungen bezahlt sind. „Schlussrechnung vorbereiten“ erklärt das, statt nur „keine Restmengen“ zu melden.
- **Eingangsrechnungen:** Wird eine Belegposition einer noch nicht berechneten Leistung mit Schätzbetrag, „nach Bescheid“ oder 0,00 € zugeordnet, übernimmt die Leistung jetzt Preis und Steuersatz aus dem Beleg. Festpreise bleiben unverändert.
- **Rechnungen:** Im Kopf steht der Name der Niederlassung statt „Bestatterplattform“; unveränderte Standardvorlagen werden automatisch ersetzt. Nach der Freigabe trägt die PDF keinen Zusatz „Prüfung“ mehr im Dateinamen.
- **Kostenvoranschlag:** „Gültig bis“ im deutschen Datumsformat; die KVA-Nummer wird nicht mehr mit der Auftragsnummer vorbelegt. Fehlt die PDF eines festgeschriebenen KVA oder Auftrags, lässt sie sich mit „PDF erzeugen“ nachholen.
- **Systemprüfung:** neue Prüfung „PDF-Erzeugung“; bei fehlender Niederlassung ein Hinweis zur Abhilfe.
- **Aufgaben und Termine:** Fehlt einer Person der Kalender bzw. die Aufgabenliste, legt die App „Persönlich“ bzw. „Aufgaben“ selbst an, statt die Einträge nur lokal zu halten. Ein Termin lässt sich ohne Änderungsgrund als erledigt markieren; eine vorbelegte Terminvorlage setzt Einordnung und Terminart gleich mit.
- **Klartext:** Zahlungsart „Überweisung“/„SEPA-Lastschrift“, Status der KVA- und Auftragsnachweise sowie fehlende Pflichtangaben bei Dokumenten und Abmeldungen erscheinen mit Bezeichnung statt technischem Schlüssel. Die Kondolenzliste heißt „… Trauerfeier 04.11.2026 11.00 Uhr …“.

## 0.89.9 – Technische Dateien zu Rechnungen ausgeblendet

- **Dokumente aufgeräumt:** Abschlussnachweise (JSON), Prüfberichte der E-Rechnungsprüfung und separate factur-x.xml älterer Rechnungen erscheinen unter „Dokumente“ und in der Fallakte nicht mehr zwischen den Rechnungen. Sie bleiben als Nachweis im Abrechnungsordner; „Technische Dateien anzeigen“ blendet sie bei Bedarf mit einer kurzen Erklärung ein.
- **Sichtbar bleibt, was zur Rechnung gehört:** eine XRechnung und eine factur-x.xml, die nicht in die PDF eingebettet werden konnte. Im zweiten Fall weist die Rechnung darauf hin, dass die XML zusammen mit der PDF aufzubewahren und zu versenden ist.

## 0.89.8 – Gemeinsame Fallablage im Teamordner, Niederlassungen im Einrichtungspaket

- **Fallablage im Teamordner:** Ist der Arbeitsordner „Bestatter“ bei allen Mitarbeitenden derselbe Teamordner, erkennt die App das als gemeinsame Fallablage. Die Systemprüfung meldet „Gemeinsame Fallablage im Teamordner“ statt der Warnung zur benutzerbezogenen Ablage; fehlt der Teamordner bei einzelnen Personen, nennt sie diese. Ein eigenes Ablagekonto ist nicht mehr nötig und wird nicht mehr empfohlen; unter Administration → Fallablage steht es nur noch als aufklappbare Alternative.
- **Niederlassungen im Einrichtungspaket:** Das Einrichtungspaket überträgt jetzt auch Niederlassungen – Anschrift, Länderprofil, Kontakt, Zahlungsziel, Steuer- und Registerdaten, E-Rechnungs-Adresse – ohne Bankverbindung und ohne zugeordnete Personen. Vorhandene Niederlassungen werden über ihren Schlüssel aktualisiert, ihre Bankverbindung bleibt erhalten. Preislisten und Logos einer Niederlassung aus demselben Paket werden mit eingespielt.

## 0.89.7 – Aufträge ohne Sterbefall und Vorsorgen

- **Drei Arten von Akten:** Neben „Sterbefälle“ stehen in der Navigation „Aufträge“ (ohne Sterbefall, zum Beispiel Verkauf, Überführung, Urnenbeisetzung oder Trauerfeier) und „Vorsorgen“. Jede Art hat eine eigene Liste mit Suche und Filtern und einen eigenen Nummernkreis: Aufträge „A-2026-0001“, Vorsorgen „V-2026-0001“; Sterbefälle bleiben unverändert.
- **Anlegen:** „Neuen Auftrag anlegen“ fragt Auftragsart und Kunde ab (bei Firmen genügt der Firmenname), „Neue Vorsorge anlegen“ Name und Geburtsdatum. Die Akte bietet Leistungen, Auftrag, Rechnungen, Dokumente, Aufgaben und Termine wie im Sterbefall; Nebenaufträge und Abmeldungen gibt es nur im Sterbefall.
- **Ablage:** Aufträge und Vorsorgen liegen in eigenen Ordnern neben „Fälle“ („Aufträge“, „Vorsorgen“, Namen einstellbar unter den Installationsparametern). Sicherung, Ordnerplan, Löschung und Umzug der Ablage berücksichtigen alle drei Ordner.
- **Abläufe:** Unter Customizing → Abläufe legt „Gilt für“ fest, ob eine Ablaufvorlage für Sterbefälle, Aufträge und/oder Vorsorgen gilt. Vorhandene Vorlagen gelten weiter für Sterbefälle.
- **Belegeingang:** erkennt auch Nummern mit „A-“ und „V-“; in „V-2026-0001“ wird nicht mehr der Sterbefall „2026-0001“ vorgeschlagen.
- **Auftragsarten:** Customizing → Auftragsarten pflegt die Arten von Aufträgen (Bezeichnung, ob Angaben zur verstorbenen Person dazugehören, Ordner beim Anlegen, vorgeschlagene Warengruppen). Verwendete Arten lassen sich nur deaktivieren. Der Ordnerplan legt mit „Anlegen bei“ fest, welche Ordner bei Sterbefällen, Aufträgen und Vorsorgen entstehen.
- **Firmenkunden:** Auftrag und Rechnung nehmen Firma, Ansprechperson und USt-IdNr. auf; die E-Rechnung (ZUGFeRD/XRechnung) enthält die USt-IdNr. des Käufers. Bei Aufträgen heißt das Dokument „Auftrag“ (eigene Vorlage) statt Bestattungsauftrag.
- **Als Sterbefall weiterführen:** Wird aus einer Überführung oder Urnenbeisetzung ein vollständiger Sterbefall, legt die App nach einer Vorschau einen verknüpften Sterbefall mit Stammdaten, Auftraggeber und Leistungen an; der Auftrag bleibt erhalten.
- **Vorsorge führen:** Reiter „Vorsorge“ (Status, Preisart „Preise zum Zeitpunkt der Ausführung“ oder „Preisgarantie“, Wiedervorlage) und „Finanzierung“ (Treuhand, Sterbegeldversicherung, Verpfändung, Sparanlage u. a. mit Anbieter, Vertragsnummer und Betrag). Vorsorgevertrag bzw. Angebot mit Wünschen, Preisaufstellung und Unterschrift am Tablet; die Arbeitsübersicht zeigt fällige Wiedervorlagen. Unter Customizing → Vorsorge stehen Wiedervorlage, Vorlauf und ein Link zum Treuhand- oder Versicherungsportal.
- **Vorsorge einlösen:** Bei einem neuen Sterbefall weist die Akte auf passende Vorsorgen hin (Name und Geburtsdatum). „Vorsorge übernehmen“ überträgt nach einer Vorschau Wünsche, Leistungen (bei Preisgarantie zum Vertragspreis, sonst zu aktuellen Preisen, Abweichungen sichtbar), Dokumente, Kontakte und Marker und legt Sterbefallmeldungen an Treuhand bzw. Versicherung als Abmeldung an. Die Vorsorge ist danach eingelöst und schreibgeschützt.
- **Datenschutz:** Laufende Vorsorgen erscheinen nie im Löschvorschlag. Beratungen ohne Vertragsabschluss werden nach einer einstellbaren Frist (Standard 2 Jahre) vorgeschlagen; gekündigte, widerrufene und eingelöste Vorsorgen nach den üblichen Fristen.
- **Auswertung und Einrichtungspaket:** Die Auswertung zählt Sterbefälle, Aufträge, laufende, abgeschlossene, eingelöste und beendete Vorsorgen. Das Einrichtungspaket überträgt Auftragsarten und enthält Abläufe für Aufträge, Vorsorgen und den Sterbefall aus einer Vorsorge sowie die Leistung „Vorsorgepauschale“. Die Vorlagen „Auftrag“ und „Bestattungsvorsorgevertrag“ sind Muster und vor dem Einsatz rechtlich zu prüfen.
- **Abläufe für Aufträge und Vorsorgen:** Sie kommen wie alle Ablaufvorlagen mit dem Einrichtungspaket (ab Version 0.89.7). Customizing → Abläufe weist darauf hin, solange keine Vorlage für Aufträge oder Vorsorgen vorhanden ist. Beim Einspielen eines neueren Pakets gelten inhaltlich gleiche Abläufe als unverändert – auch solche aus früheren Versionen der App – und werden nicht mehr als Kopie vorgeschlagen; weicht ein Ablauf ab, nennt die Vorschau, was sich unterscheidet.
- **SQLite:** Fallanlage, Rechnungsnummern und Eingangsrechnungen funktionieren jetzt auch mit einer SQLite-Datenbank (bisher Fehler „Die nächste Fallnummer konnte nicht reserviert werden“). Die Systemprüfung nennt die Datenbank und weist bei SQLite darauf hin, dass Nextcloud es nur für Test- und Kleinstinstanzen empfiehlt.
- **Leistungskatalog:** Beim Filter nach Bereich oder Artikelart klappen die Warengruppen jetzt auf (bisher blieb nach „5 · Floristik“ eine scheinbar leere Liste stehen). Neu ist der Schalter „Alle aufklappen“/„Alle zuklappen“; selbst auf- oder zugeklappte Gruppen behalten ihren Zustand.
- **Neuer Fall:** Wer nach dem Vornamen ins nächste Feld wechselt, sieht statt der Fehlermeldung „Vor- und Nachname sind erforderlich.“ den Hinweis „Der Fall wird angelegt, sobald Vor- und Nachname eingetragen sind.“ Als Fehler erscheint er erst, wenn das Formular ohne Namen verlassen wird.
- **Fall löschen:** Nach dem Löschen werden Liste, Arbeitsübersicht, Aufgaben und Termine sofort aktualisiert; Einträge des gelöschten Falls bleiben nicht mehr stehen, und ein neuer Fall lässt sich direkt anlegen oder öffnen. Ein inzwischen an anderer Stelle gelöschter Fall wird beim Öffnen gemeldet statt ohne Reaktion zu bleiben. Verknüpfte Akten (eingelöste Vorsorge, weitergeführter Auftrag) bleiben nutzbar; die Abfrage vor dem Löschen nennt die Verknüpfung.

## 0.89.6 – Bedienhilfe: Hilfe zu jeder Seite

- **Hilfe zu dieser Seite:** „Bedienhilfe“ in der Navigation oder die Taste F1 öffnet die Hilfetexte zur gerade geöffneten Seite, mit Link auf den passenden Abschnitt im Handbuch. Es kommen keine zusätzlichen Symbole an Reiter oder Felder.
- **Immer verfügbar:** Ohne Chat-Anbieter zeigt die Bedienhilfe die passenden Stellen aus dem Handbuch; mit Chat-Anbieter formuliert sie zusätzlich eine kurze Antwort. Die Suche kennt gleichbedeutende Begriffe (Kästchen = Ankreuzfeld, Etikett = Marker …), durchsucht das ganze Handbuch und bevorzugt Treffer zur aktuellen Seite.
- **„Was bedeutet das?“** an Hinweisen wie „Verweise ohne Ziel im Leistungskatalog“, „Leerer Leistungskatalog“, „Einrichtungshinweis“ oder „Rollen für Abläufe unbesetzt“, **„Mehr im Handbuch“** auf den Seiten mit Regelpflege (Abläufe, Ankreuzfelder, Fremdkosten, Variantenregeln, Zuschlagsstaffeln, Dokumentvorlagen, Einrichtungspaket).
- **Rückmeldung:** „Hat das geholfen?“ – Fragen mit „Nein“ erscheinen ohne Namen unter Administration → Assistenz als *Offene Hilfefragen*.
- **Grenzen benannt:** Was sich derzeit nicht einstellen lässt, steht im Handbuch und in der Bedienhilfe.

## 0.89.5 – Fremdkosten: Schätzbeträge und Gebühren nach Bescheid; Einrichtungspaket

- **Preisart je Position:** Jede Leistung ist Festpreis, Schätzbetrag (Erfahrungswert) oder „nach Bescheid“. Vorbelegt aus dem Leistungskatalog (eigene Leistungen Festpreis, Fremdleistungen Schätzbetrag, Gebühren ohne Richtwert nach Bescheid), im Fall je Position änderbar. Gebühren „nach Bescheid“ dürfen beim Festschreiben ohne Betrag bleiben.
- **Auftrag wie Kostenvoranschlag:** Schätzbeträge stehen mit „ca.“, offene Gebühren als „nach Bescheid“ statt 0,00 € oder gar nicht. Blöcke mit solchen Positionen heißen „voraussichtlich“, der Gesamtbetrag „Voraussichtlicher Gesamtbetrag“ (zzgl. Gebühren nach Bescheid). Unter der Aufstellung steht der fest vereinbarte Anteil, in Abschnitt 2 der Hinweis auf Abrechnung in tatsächlicher Höhe und die Abweichungsschwelle. Auch die Unterschriftsansicht am Tablet zeigt die Kennzeichen.
- **Typische Fremdkosten:** Neuer Customizing-Reiter „Fremdkosten“ mit Abweichungsschwelle (Standard 10 %) und der Liste der üblichen Fremdkosten (Sterbeurkunden, zweite Leichenschau, Einäscherung, Grab, Friedhofsgebühren, Trauerhalle …) je Bestattungsart oder -variante, Bedingung und Menge. Im Fall übernimmt „Typische Fremdkosten übernehmen“ alle fehlenden auf einmal; vor dem Festschreiben erscheint ein Hinweis, wenn eine fehlt oder die Menge Sterbeurkunden nicht passt.
- **Neue Installation ohne Beispielinhalte:** Beispielkatalog, Musterauftragsformular, Ablaufvorlagen und Marker-Vorschläge gehören nicht mehr zum App-Paket. Eine neue Installation startet leer und erhält diese Inhalte mit einem Einrichtungspaket; Ersteinrichtung, Leistungskatalog und Systemprüfung weisen darauf hin. Bestehende Installationen behalten alle Inhalte.
- **Einrichtungspaket erweitert:** Es überträgt zusätzlich Ankreuzfelder des Auftrags, typische Fremdkosten, Variantenregeln und Zuschlagsstaffeln. Fehlende Bereiche des Katalogs werden beim Einspielen angelegt, neue Abläufe übernehmen den Aktiv-Schalter aus dem Paket.
- **Verweisprüfung:** Ankreuzfelder, typische Fremdkosten, Variantenregeln und Zuschlagsstaffeln verweisen auf Warengruppen und Artikel. Fehlt eine Warengruppe oder ein Artikel im Katalog, nennen Systemprüfung, der jeweilige Customizing-Reiter und das Ergebnis eines Paketimports die betroffene Einstellung.
- **Ankreuzfelder nach Warengruppe:** Die Vorbelegung richtet sich nach der Warengruppe der Position, nicht mehr nach den ersten Ziffern der Artikelnummer – so passen die Felder auch zu einem eigenen Katalog mit anderem Nummernschema.

## 0.89.4 – Übersichtlicher Fall-Verlauf

- **Technische Einträge nur bei Bedarf:** Der Abgleich mit Nextcloud Aufgaben und Kalender (Kennungen, Versionsstempel, Rücksprung-Links) und interne Ablaufangaben erscheinen nicht mehr im Fall-Verlauf. Der Schalter „Technische Einträge anzeigen“ blendet sie für die Fehlersuche ein; die Zahl dahinter nennt, wie viele es sind. Das Protokoll selbst bleibt vollständig.
- **Klartext:** Felder aus Auftrag, Rechnungsempfänger und Unterschrift tragen ihre Bezeichnung (z. B. „Unterschrieben von“, „Rechnungsempfänger: Straße“), Statuswerte und Wertelisten erscheinen lesbar („Offen → Erledigt“), Prüfsummen gekürzt. Bei geänderten Aufgaben, Terminen und Dokumenten steht, welcher Eintrag gemeint ist.
- **Gleichzeitig angelegte Aufgaben zusammengefasst:** Legt der Ablauf mehrere Aufgaben auf einmal an, steht im Verlauf ein Eintrag wie „13 Aufgaben angelegt“, der sich aufklappen lässt.
- **Leistungen benannt:** „Leistungsauswahl geändert“ zeigt, welche Leistungen hinzugefügt, entfernt oder storniert und wo Menge oder Preis geändert wurden; die Leistungserfassung nennt erbrachte Menge und Abrechnung.
- **Vorgänge mit Angaben:** Unterschrift am Tablet (wer, wo), Rechnungen (Nummer, Art, Statuswechsel), E-Mail-Versand (Empfänger), Ablaufaktionen und Begründungen erscheinen mit einer kurzen Angabe statt eines leeren Eintrags.

## 0.89.3 – Ankreuzfelder im Auftrag selbst festlegen

- **Customizing → Ankreuzfelder:** Die Kästchen im Bestattungsauftrag lassen sich selbst pflegen: Bezeichnung, Abschnitt (Leistungsumfang, Vollmacht, Einwilligungen und Erklärungen, Weitere Vereinbarungen), wer ankreuzt, Vorbelegung und Reihenfolge. Jedes Feld hat einen festen Platzhalter `{{order.choice.SCHLÜSSEL}}` für eine eigene Auftragsvorlage. Die sieben bisherigen Felder sind mitgeliefert und lassen sich ändern oder deaktivieren.
- **Felder für den Kunden:** Einwilligungen wie „Traueranzeige veröffentlichen“ sind nicht vorbelegt. Der Auftraggeber kreuzt sie bei der Unterschrift am Tablet selbst an; seine Auswahl steht im Dokument und im Nachweis.
- **Kästchen und Positionen passen zusammen:** Widerspricht ein von Hand gesetztes Kästchen den beauftragten Positionen (z. B. „Organisation der Trauerfeier“ angekreuzt, aber keine Leistung dafür), zeigt der Auftrag einen Hinweis mit „Passende Leistung suchen“. Vor dem Festschreiben und vor der Unterschrift am Tablet ist der Hinweis zu bestätigen.
- **Nach dem Festschreiben geschützt:** Die Kästchen lassen sich wie die Positionen nicht mehr ändern. Unterschrift und Erklärungen des Kunden lassen sich nur bei der Unterschrift am Tablet setzen.
- **E-Mail-Vorlagen (Customizing → E-Mail-Vorlagen):** Betreff und Text für den Versand von Bestattungsauftrag, Kostenvoranschlag und Rechnung (auch Storno und Gutschrift) mit Anrede („Sehr geehrte Frau …“), Nummer, Datum, Betrag, Zahlungshinweis und Signatur der Niederlassung mit Pflichtangaben; Platzhalter per Klick, Vorschau mit Beispieldaten, Signaturzusatz für alle Niederlassungen. Die Versandvorschau im Fall ist damit vorbelegt (Empfänger, Betreff, Text) und lässt sich anpassen; beim Auftrag mit Widerrufsrecht hängt sie die Widerrufsbelehrung mit Muster-Widerrufsformular zusätzlich an. Auch die Ausfertigung nach der Unterschrift am Tablet nutzt die Vorlage.
- **Prüfung der Auftragsvorlage:** Unter Customizing → Dokumentvorlagen zeigt der Bestattungsauftrag, welche aktiven Ankreuzfelder in der Datei fehlen, ob Platzhalter ohne Feld oder fest getippte Kästchen (☐) enthalten sind und ob das Feld für die Unterschrift am Tablet vorhanden ist. Im Auftrag und bei der Unterschrift erscheinen nur Felder, die in der verwendeten Vorlage stehen.

## 0.89.1 – Unterschriftsansicht bleibt offen

- Die Ansicht „Am Tablet unterschreiben lassen“ schließt sich nicht mehr von selbst, wenn im Hintergrund Aufgaben und Termine abgeglichen werden (jede Minute und beim Wechsel in das Browserfenster).

## 0.89.0 – Bestattungsauftrag vor Ort am Tablet unterschreiben

- **Am Tablet unterschreiben lassen:** Im Reiter „Auftrag / KVA“ öffnet „Am Tablet unterschreiben lassen“ eine Ansicht für den Auftraggeber über die ganze Seite: das Dokument „Bestattungsauftrag und Vollmacht“, darunter eine Übersicht der Leistungen mit Gesamtsumme und der angekreuzten Kästchen.
- **Der Kunde kreuzt selbst an:** Die Erklärungen zum Beginn der Leistungen (nur bei Vertragsschluss außerhalb der Geschäftsräume oder im Fernabsatz) sind nicht vorbelegt. Dazu bestätigt der Kunde das Lesen, prüft Name und Ort und unterschreibt mit Finger, Stift oder Maus.
- **Verbindlich unterschreiben:** erzeugt eine nicht bearbeitbare PDF mit Unterschrift, Ort, Datum und Uhrzeit, den angekreuzten Erklärungen und der Annahme durch das Bestattungsunternehmen. Sie liegt in der Fallakte als „Unterschrieben“. Ein noch nicht festgeschriebener Auftrag wird dabei festgeschrieben. Der Nachweis (Prüfwerte der Unterschrift und der PDF, Erklärungen, annehmende Person) steht im Dokument und im Protokoll.
- **Ausfertigung per E-Mail:** Ist der Nextcloud-Mailversand eingerichtet, geht eine Ausfertigung an die Adresse des Kunden, bei Widerrufsrecht zusammen mit der Widerrufsbelehrung.
- **PDF-Vorschauen in der App:** Vorschauen von Auftrag, Rechnung und Dokumentvorlagen erscheinen wieder direkt im Fenster; die Sicherheitsrichtlinie der Seite hatte die Anzeige je nach Browser blockiert.
- Die Vorlage „Bestattungsauftrag und Vollmacht“ hat dafür neue Felder in der Unterschriftszeile. Eine unveränderte Standardfassung wird automatisch ersetzt, eine eigene Fassung lässt sich unter Customizing → Dokumentvorlagen umstellen. Der Papierweg (ausdrucken, unterschreiben, Scan hochladen) bleibt unverändert.

## 0.88.3 – Kästchen im Bestattungsauftrag selbst festlegen

- **Leistungsumfang und Vollmacht ankreuzen:** Im Reiter „Auftrag / KVA“ stehen die Kästchen des Dokuments „Bestattungsauftrag und Vollmacht“ zum An- und Abwählen. Die App kreuzt weiterhin aus Leistungen und Bestattungsart vor und nennt den Grund; eine Auswahl von Hand hat Vorrang und lässt sich auf „automatisch“ zurücksetzen. Vorschau und Dokument zeigen genau diese Auswahl.

## 0.88.2 – Dokumentvorlagen übersichtlich, Bestattungsauftrag mit Vollmacht gezielt aktivieren

- **Dokumentvorlagen neu geordnet:** eine Zeile je Vorlage mit voller Bezeichnung, Datei und Ablage, gruppiert nach Bereich; Suche, Bereichsfilter und „Nur mit Handlungsbedarf“. Bearbeiten klappt das Formular unter der Zeile auf; Feldkatalog und Logo-Platzhalter stehen unter „Werkzeuge“.
- **Zustand der Datei sichtbar:** Standardfassung, ältere Standardfassung (wird automatisch ersetzt), eigene Fassung, noch nicht im Vorlagenordner oder Datei fehlt. Beim Bestattungsauftrag zeigt „Mit/Ohne Vollmachtsteil“, ob Auftrag und Vollmacht in einem Dokument stehen.
- **„Neue Standardfassung übernehmen“:** stellt eine angepasste ältere Vorlage auf die mitgelieferte Fassung um, zum Beispiel auf „Bestattungsauftrag und Vollmacht“. Die bisherige Datei bleibt als datierte Kopie erhalten, der Kostenvoranschlag behält das bisherige Layout.
- Fest verwendete Vorlagen lassen sich nicht mehr versehentlich löschen; Bestattungsauftrag, Rechnung und Storno/Gutschrift bleiben immer aktiv.

## 0.88.1 – Übersichtlichere Fallakte, auch auf schmalen Bildschirmen

- **Schmale Bildschirme:** Die Seite scrollt nicht mehr seitlich – auch nicht im Reiter „Auftrag / KVA“, der bisher bei jeder Fensterbreite zu breit war. Suche und Filter der Fallliste stehen untereinander, Reiterleisten brechen um. Unter 768 px wählt man den Bereich der Fallakte über eine Auswahl statt über zwölf Reiter.
- **Nichts verdeckt:** Der Assistent ist auf schmalen Bildschirmen ein kleiner runder Knopf, am Seitenende bleibt Platz. Der Hinweis „Änderungen werden automatisch gespeichert.“ liegt nicht mehr über dem Formular.
- **Speicherstatus im Fallkopf:** „Speichert …“, „Gespeichert um …“ und Fehler für Stammdaten, Auftrag und Leistungen stehen neben dem Namen und bleiben beim Scrollen in einer schmalen Kopfzeile sichtbar. Ein Fehler bleibt stehen, bis erfolgreich gespeichert wurde. Vor einem Bereichswechsel wird eine ausstehende Speicherung sofort ausgeführt.
- **Aufgaben und Termine zuerst:** Die Liste mit „Neu anlegen“ steht oben, der Ablauf nach Phasen bzw. die Terminschritte darunter und lassen sich einklappen.
- **Fortschritt verständlicher:** „7 jetzt offen · 16 später · 0 erledigt“ statt „0 von 23 Schritten erledigt“.
- **Nach dem Anlegen eines Falls** zeigt die Übersicht, welche Aufgaben mit welcher Fälligkeit entstanden sind, mit Weg zu den Aufgaben.
- **Unbesetzte Rollen** (keine Nextcloud-Gruppe mit Mitgliedern) meldet die Startseite einmal für Administratoren, mit Weg zur Rollenzuordnung; im einzelnen Schritt steht nur noch eine kurze Marke.
- **Weitere Aktionen:** „Falldaten exportieren“, „Legal Hold“ und „Fall löschen“ stehen in einem beschrifteten Menü; die Sicherheitsabfrage beim Löschen bleibt. Berührungsflächen auf Touch-Geräten mindestens 44 px.

## 0.88.0 – Bestattungsauftrag und Vollmacht in einem Dokument

- **Bestattungsauftrag und Vollmacht:** Auftrag, Leistungs- und Preisaufstellung, eine auf den Bestattungsfall beschränkte Vollmacht, Erklärungen zum Widerrufsrecht und Unterschriften (Auftraggeber/in und Bestattungsunternehmen) in einem Dokument – ein Unterschriftsvorgang, ein Scan. Kästchen für Leistungsumfang und Vollmacht werden aus dem Fall vorbelegt.
- **Vertragsschluss:** neues Pflichtfeld im Auftrag (Geschäftsräume, außerhalb, Fernabsatz). Außerhalb der Geschäftsräume und im Fernabsatz wird die Widerrufsbelehrung mit gesetzlichem Mustertext und Muster-Widerrufsformular beigefügt.
- **Kostenvoranschlag** mit eigener Vorlage (bisheriges Layout). Angepasste Auftragsvorlagen bleiben erhalten und erhalten weiter die gesonderte Vollmacht.
- Neue Felder: Zahlungsziel/Abschläge, besondere Abreden/Kostenobergrenze, Vollmacht für weitere Stellen.

## 0.87.0 – Prüfung der PHP-Abhängigkeiten, Tests vor jedem Paket

- **Systemprüfung „PHP-Abhängigkeiten“** (auch in `occ bestatter:update-check`): meldet einen Fehler, wenn `vendor/`, die QR-Code-Bibliotheken oder die PHP-Erweiterung GD fehlen – typischerweise, wenn die App aus dem Quellcode statt aus dem Installationspaket eingespielt wurde.
- **Paketbau:** `tools/release/build-package.sh` führt vor dem Bauen Tests und PHPStan aus, sofern der Ordner `tests/` vorhanden ist; bei Fehlern entsteht kein Paket.

## 0.86.0 – Fallbezogene Kontakte ohne Doppelerfassung

- **Auftraggeber/in im Reiter „Kontakte“:** erscheint automatisch aus dem Auftrag (keine Kopie); „Im Auftrag bearbeiten“ führt zur Pflege.
- **Ins Adressbuch übernehmen** – nur auf Wunsch, mit Dublettenprüfung; der Fall merkt sich die Verknüpfung, „Adressbuch-Eintrag aktualisieren“ übernimmt spätere Änderungen.
- **Personen nur für diesen Fall** (z. B. Kinder, Geschwister): werden mit dem Fall gelöscht bzw. anonymisiert.
- **Bessere Dublettenprüfung** beim Anlegen von Kontakten: Name unabhängig von Reihenfolge, Umlauten und Titel, Telefonnummer, E-Mail, Anschrift; Auswahl „Vorhandenen Kontakt verwenden“ oder „Trotzdem neu anlegen“.
- Löschabfrage und Aufbewahrungsvorschau nennen Personen, deren Adressbucheintrag stehen bleibt.

## 0.85.0 – Schnellerfassung: Sterbeurkunden und unterschriebener Auftrag

- **Sterbeurkunden:** Nennt das Gespräch nur eine Anzahl, wird sie als gebührenpflichtig vorbelegt; die Aufteilung steht als Prüfhinweis in den Schritten „Angaben“ und „Prüfen“.
- **Unterschriebener Auftrag:** Ein Hinweis wie „der unterschriebene Auftrag liegt vor“ erzeugt beim Anlegen die Aufgabe „Unterschriebenen Auftrag hochladen und prüfen“ (abwählbar). Als unterschrieben gilt der Auftrag weiterhin erst nach Upload und Sichtprüfung des Scans oder nach digitaler Unterschrift.
- Schritt „Prüfen“ nennt unbeantwortete Rückfragen unter „Noch offen“.

## 0.84.1 – Audit-Kette und Prüfansicht der Schnellerfassung

- **Audit-Protokoll:** Gleichzeitige Einträge (zum Beispiel ein Klick und ein Hintergrundjob im selben Augenblick) werden jetzt nacheinander verkettet. Die Prüfung unterscheidet gleichzeitig geschriebene Einträge aus früheren Versionen (Inhalt unverändert, nur ein Hinweis) von echten Schäden und nennt die Nummern der betroffenen Einträge.
- **Schnellerfassung, Schritt „Prüfen“:** Bezeichnungen und Werte überlagern sich nicht mehr; die Zusammenfassung steht in denselben Blöcken wie im Schritt „Angaben“ und nennt noch offene wichtige Angaben.

## 0.84.0 – Schnellerfassung versteht freiere Formulierungen

- **Erkennung im Gesprächstext:** Anschrift in beliebiger Reihenfolge („wohnte zuletzt in 28357 Bremen, Brandenweg 5a“, „Anschrift: Am Markt 3, 12345 Ort“), Sterbeort auch nach einem Datum und „zu Hause verstorben“, weitere Bestattungsarten (Seebestattung, Baumbestattung/FriedWald/RuheForst, Waldbestattung, Urnenübergabe an Angehörige), kleine Tippfehler in Schlüsselwörtern. Eine Anzahl Sterbeurkunden ohne Angabe gebührenfrei/-pflichtig führt zu einer gezielten Rückfrage.
- **Schritt „Angaben“ in Blöcken** wie beim Anlegen eines Falls, aber auf einer Seite; aus Gespräch oder Bogen übernommene Felder sind hervorgehoben.
- README: Abschnitt „Entstehung“.

## 0.83.3 – Erste öffentliche Fassung

Erste Veröffentlichung des Quellcodes unter der GNU Affero General Public License, Version 3 (AGPL-3.0-only). Funktionsumfang dieser Fassung:

- **Digitale Fallakte** mit Stammdaten, Kontakten, Aufgaben, Terminen, Dokumenten, Leistungen und Rechnungen; Fallübersicht, globale Nextcloud-Suche, Marker mit Notizen.
- **Schnellerfassung** eines Auftrags – auf Wunsch mit Texterkennung eines Erfassungsbogens und Spracherkennung über Nextcloud-Anbieter; jede Übernahme wird bestätigt.
- **Abläufe in 7 Phasen** mit Auslösern, Rollen (Nextcloud-Gruppen), Fristen und automatisch erzeugten Nextcloud-Aufgaben; Prüfhinweise nennen fehlende oder umbenannte Rollengruppen.
- **Termine und Ressourcen** mit Konfliktprüfung und Kalenderabgleich.
- **Dokumente** aus Vorlagen (DOCX/PDF), Dokumentarten, Abmeldungen mit Fallnummer als „Unser Zeichen“.
- **Abrechnung** mit Leistungskatalog, Kostenvoranschlag, Auftrag, Teil- und Schlussrechnungen, ZUGFeRD/XRechnung und EPC-Zahlcode, Nebenaufträge.
- **Paperless-ngx (optional)** – Belegeingang mit Zuordnungsvorschlägen, Archivkopien und Erfassungsbögen steuerbar.
- **Betrieb** – Systemprüfung, unveränderliches Audit-Log, Sicherung und Wiederherstellung (auch automatisch), Aufbewahrung, Einrichtungspakete, Update-Skript `bin/bestatter-update.sh` mit `occ bestatter:update-check`.
- **Oberfläche** – einklappbare Navigation links, Handbuch (HTML und PDF) und Bedienhilfe in der App.
