# Funktionskatalog

<!-- GENERIERT — nicht von Hand ändern. Quelle: src/lib/funktionsmodellCapabilities.ts
     neu erzeugen: `npm run funktionsmodell` -->

Was der Tracker kann — flach aufgelistet, nach Mechanik gruppiert. Für den Betrieb, nicht für
Endnutzer: die Spalte **Endpunkt** nennt die API-Route bzw. das MCP-Werkzeug dahinter.

124 Funktionen über 19 Mechaniken, davon 14 ohne jede Bedienung — sie laufen von selbst.

**Wer** ist der Auslöser, **Wo** die Oberfläche. Eine Funktion mit zwei Oberflächen ist EINE
Funktion: „Kontrolle anfordern" gibt es in der App und über den MCP, und beide Wege enden im
selben Vorgang — sie können also nicht auseinanderlaufen.

Vollständigkeit ist geprüft, nicht behauptet: jede API-Route und jedes MCP-Werkzeug muss hier
beansprucht oder ausdrücklich ausgenommen sein, sonst schlägt `npm test` fehl. Die Funktionen
ohne Endpunkt (Spalte „—") entziehen sich dieser Prüfung — für sie ist diese Liste die einzige.

## Einträge

Steckbrief: [15-eintraege.md](15-eintraege.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Ereignis erfassen** | Verschluss, Öffnen, Prüfung, Orgasmus oder Trage-Beginn/-Ende mit Zeitpunkt, Foto und Notiz anlegen. Der Vorgang, aus dem fast alles andere abgeleitet wird. <br>*Rückdatieren ist auf diesem Weg begrenzt — sonst datierte sich der Träger aus jeder Frist heraus.* | Sub | App (Träger) | `/api/entries` |
| **Eigenen Eintrag ändern oder löschen** | Korrigiert einen bereits erfassten Eintrag; alle abgeleiteten Zustände folgen automatisch. <br>*Löschen darf der Träger selbst nur einen Verschluss-Aufruf, der noch auf den Riegel wartet (Zurücknehmen); alles andere löscht die Keyholderin — sonst liesse sich eine Öffnung nach dem Ablesen des Bildersafe-Codes spurlos entfernen.* | Sub | App (Träger) | `/api/entries/[id]` |
| **Eintrag für einen Sub nachtragen** | Legt einen Eintrag im Namen des Trägers an — hier ist Rückdatieren erlaubt. <br>*Löst bewusst KEINE Reinigungs-Kontrolle aus: der Planer rechnet ab jetzt, nicht ab der Eintrags-Zeit. Beide Wege gehen durch `createEntryForUser`. Die KI kann kein Foto liefern: eine Trage-Kategorie mit Foto-Pflicht weist den Eintrag deshalb ab, eine Prüfung wird auch ohne angenommen — sie erfüllt auf diesem Weg ohnehin keine Anforderung.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/entries` `add_entry` |
| **Vergessene Pause nachtragen** | Trägt ein Öffnen samt Wiederverschluss in der Vergangenheit ein, mitten in einer Tragephase. <br>*Eigener Vorgang, weil ein einzelnes Öffnen oder Verschliessen mitten in einer Tragephase die Kette bricht (INVALID_ORDER / ALREADY_LOCKED); das Paar geht in EINER Transaktion hinein und die Kette wird am Ergebnis geprüft. Der heutige Stand bleibt: keine Sperrzeit-Freigabe, keine Erfüllung, keine Meldung. Beide Wege gehen durch `createEntryGapForUser`. Nur mit `ALLOW_ENTRY_GAP=true` in der .env des Betreibers, sonst aus.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/entries/gap` `add_missed_break` |
| **Vergessene Tragezeit nachtragen** | Trägt einen Verschluss samt Öffnung in der Vergangenheit ein, mitten in einer offenen Phase oder vor dem ersten Eintrag. <br>*Das Spiegelbild der vergessenen Pause: ein einzelner Verschluss mitten in einer offenen Phase stünde vor einem Verschluss (INVALID_ORDER), eine einzelne Öffnung dahinter hätte keinen Verschluss davor. Das Paar geht in EINER Transaktion hinein; der Verschluss trägt kein Gerät (`edit_entry` setzt es nach). Derselbe Dienst `createEntryGapForUser`, dieselbe Freischaltung `ALLOW_ENTRY_GAP=true`.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/entries/gap` `add_missed_session` |
| **Fremden Eintrag ändern oder löschen** | Korrigiert oder entfernt den Eintrag eines Trägers. <br>*Die Route ist `/api/entries/[id]` — ein Keyholder darf dort über `entryManageAccess` mitschreiben; `/api/admin/entries/[id]` ist etwas anderes (das Urteil über eine Kontrolle, `resolve_inspection`). Korrigierbar sind die GEPAARTEN Arten samt Öffnungsgrund; an Prüfung und Orgasmus hängen Foto und Urteil, die bleiben der Oberfläche. Löschen fragt nach dem Paar-Partner, statt eine gebrochene Kette zu hinterlassen.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/entries/[id]` `edit_entry` `delete_entry` |
| **Eintrag korrigieren (KI-Keyholderin)** | Stellt Gerät, Zeitpunkt oder Notiz eines erfassten Verschluss-/Öffnen- oder Trage-Eintrags richtig — der Griff daneben beim Erfassen, meist das falsch gewählte Gerät. <br>*Fotos, Kontrollcode und Verifikations-Status bleiben aussen vor: sie sind die Beweisführung. Still — der Träger bekommt keine Meldung, der Write steht im Action-Log.* | Keyholder (MCP) | MCP | `edit_entry` |
| **Roh-Einträge lesen** | Die unaufbereitete Eintragsliste für die Keyholder-KI. | Keyholder (MCP) | MCP | `list_entries` |
| **Foto hochladen und ausliefern** | Nimmt Bilder entgegen (Endungs-Whitelist, Magic-Byte-Prüfung, Grössenlimit) und liefert sie nur authentifiziert wieder aus. | Sub, Keyholder (UI) | App (Träger), App (Keyholder) | `/api/upload` `/api/uploads/[...path]` |
| **Bild an die Keyholder-KI geben** | Liefert ein hinterlegtes Foto an den MCP, damit die KI es selbst ansehen kann. | Keyholder (MCP) | MCP | `get_image` |

## Sessions/Statistik

Steckbrief: [15-eintraege.md](15-eintraege.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Auswertungen lesen** | Session mit Segmenten und Geräte-Aufschlüsselung, Geräte-Statistik, Rekorde, Perioden-Zusammenfassung, Enthaltsamkeits-Trend und Zeitleiste. | Keyholder (MCP) | MCP | `get_session` `device_stats` `records` `period_summary` `denial_trend` `timeline` |
| **Statistik-Seiten** | Kalender, Monatsübersicht und Zielerreichung — dieselbe Ansicht für den Träger und für den Keyholder. <br>*Server-Komponente ohne eigene Route.* | Sub, Keyholder (UI) | App (Träger), App (Keyholder) | — |

## Sperrzeit

Steckbrief: [10-sperrzeit.md](10-sperrzeit.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Einschliessen anfordern** | Fordert den Träger auf, sich bis zu einem Zeitpunkt einzuschliessen — wahlweise mit Mindest-Tragedauer oder festem Sperr-Ende. <br>*Mehrere dürfen offen sein; EIN Verschluss erfüllt alle, und die strengste Sperrzeit setzt sich durch.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/verschluss-anforderung` `request_lock` |
| **Anforderung ändern** | Verschiebt Frist, Dauer oder Zielgerät einer offenen Einschliess-Anforderung. | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/verschluss-anforderung/[id]` `edit_lock_request` |
| **Sperrzeit setzen** | Ordnet unmittelbar eine Sperrzeit an — befristet oder unbefristet, wahlweise mit Reinigungserlaubnis. <br>*Läuft über dieselbe Route wie die Anforderung; die Box hält daraufhin den Schlüssel fest.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `set_lock_period` |
| **Sperrzeit ändern** | Verlängert, verkürzt oder öffnet die Reinigung einer laufenden Sperrzeit. | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `edit_lock_period` |
| **Sofort aufschliessen** | Das Gegenstück zur Sperrzeit, in einem Griff: beendet eine laufende Sperrzeit, öffnet die Box und erfasst die Öffnung — wahlweise mit einem Orgasmus-Fenster. <br>*Die beendete Sperrzeit gilt als freigegeben, nicht als gebrochen — die Öffnung ist deshalb kein Vergehen.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/release-now` `release_now` |
| **Direktive zurückziehen** | Nimmt eine Sperrzeit, Anforderung, Kontrolle, Orgasmus-Direktive, Aufgabe oder ein notiertes Vergehen zurück. <br>*Ein Rückzug wird nie ein Vergehen. Bei Kontrollen gezielt per id, sonst trifft er auch ungesehene.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `withdraw` |

## Reinigung

Steckbrief: [20-reinigung.md](20-reinigung.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Reinigungs-Regeln setzen** | Erlaubnis, Höchstdauer je Pause, Anzahl pro Tag und die Tages-Zeitfenster. <br>*Historisiert: jede Öffnung wird nach der Fassung ihrer Zeit beurteilt. Die Fensterliste wird als Ganzes ersetzt.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]` `set_cleaning` |
| **Zur Reinigung öffnen** | Eine Öffnung mit dem Grund REINIGUNG — sie bricht die Sperrzeit nicht, sofern alle drei Bedingungen erfüllt sind. <br>*Zugleich der einzige Weg zum Gerätewechsel; verbraucht dessen Tageskontingent.* | Sub | App (Träger) | — |

## Kontrollen

Steckbrief: [30-kontrollen.md](30-kontrollen.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Kontrolle anfordern** | Verlangt ein Beweisfoto — vom Keuschheitsgürtel, von einer Trage-Kategorie oder von genau einem Gerät. <br>*Je Ziel darf nur eine laufen; eine zweite auf dasselbe Ziel wird abgelehnt.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/kontrolle` `request_inspection` |
| **Mögliche Kontroll-Ziele abfragen** | Nennt die Kategorien und Geräte, auf die gerade eine Kontrolle gestellt werden kann. <br>*Für die KI ist es keine eigene Abfrage: `keyholder_dashboard.wornNow` nennt alles, was gerade verschlossen oder getragen wird — und die Ziel-Menge IST das (`listInspectionTargets`). Zu nehmen ist `category` + `deviceDeclared`, NICHT `deviceName`: letzteres ist das per Bildabgleich EFFEKTIVE Gerät, und `request_inspection` prüft gegen das deklarierte — bei einem Bild-Konflikt endete der Aufruf sonst mit `INSPECTION_DEVICE_NOT_ACTIVE`.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/inspection-targets` `keyholder_dashboard` |
| **Kontroll-Verlauf einsehen** | Alle Kontrollen eines Trägers mit Status, Frist und dem erfüllenden Eintrag. <br>*Beide Seiten leiten Zustand, Ziel und Verifikation aus `buildKontrolleRows` ab — eine eigene Status-Rechnung im MCP wäre eine zweite Wahrheit über denselben Sachverhalt.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/kontrollen` `list_inspections` |
| **Kontrolle zurückziehen oder von Hand bestätigen** | Nimmt eine Kontrolle zurück oder erkennt ein Foto an, das die automatische Prüfung nicht bestätigen konnte. | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/kontrollen/[id]` `/api/admin/entries/[id]` `resolve_inspection` |
| **Frist einer Kontrolle verlängern** | Setzt die Frist einer offenen, zugestellten Kontrolle nach hinten, statt sie zurückzuziehen und neu zu stellen. <br>*Mahn-Stempel wird zurückgesetzt: beide Eskalationsstufen zählen ab der neuen Frist. Nur nach hinten und in die Zukunft.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/kontrollen/[id]` `edit_inspection` |
| **Kontrolle erfüllen** | Der Träger reicht das Foto ein — bei einem Gerät mit Code-Pflicht mit handschriftlichem Code im Bild. <br>*Erfüllt wird nur die Kontrolle desselben Ziels.* | Sub | App (Träger) | — |
| **Code im Foto erkennen** | Liest den handschriftlichen Kontroll-Code aus dem Bild und vergleicht ihn mit dem geforderten. <br>*Bei fehlgeschlagener Erkennung entsteht ein Grund-Code, kein stilles Scheitern.* | System | läuft von selbst | `/api/verify-kontrolle` |
| **Kontroll-Code erneut zustellen** | Schickt den Code einer offenen Kontrolle noch einmal als Push. | Sub | App (Träger) | `/api/kontrollen/code-push` `/api/kontrollen/[id]/code-push` |
| **Kontrollfrist mit Joker verschieben** | Der Träger verschiebt eine laufende Kontrollfrist selbst um den eingestellten Aufschub und verbraucht dabei einen Joker; die Keyholderin wird benachrichtigt. <br>*Nur vor Fristende und einmal je Kontrolle — ein späterer Einsatz erliesse das Vergehen. Nie für die Kontrolle nach einer Reinigungspause oder einem Verschluss.* | Sub | App (Träger) | `/api/kontrollen/[id]/joker` |
| **Offene Kontrollen abfragen** | Liefert Code und Frist der offenen Kontrollen des Subs als schmales JSON — für Geräte und Skripte, die den Code anzeigen, ohne das Dashboard zu lesen. <br>*Dieselbe Auswahl wie das Dashboard: geplante, noch nicht ausgelöste Kontrollen bleiben unsichtbar. Der Code ist null, wenn das Gerät keinen verlangt.* | Sub | Gegenstelle | `/api/kontrollen/open` |
| **Überfällige Kontrolle eskalieren** | Stufe 1 mahnt, Stufe 2 bucht die Öffnung bzw. das Ablegen selbst. <br>*Stufe 2 zählt ab dem Stempel von Stufe 1 — ohne Stufe 1 feuert sie nie. Eine Sperrzeit hebt sie nicht auf.* | System | läuft von selbst | — |
| **Eskalations-Stufen einstellen** | Ob und nach welcher Zeit gemahnt und die Abnahme gebucht wird, dazu Guthaben und Aufschub der Fristen-Joker. <br>*Zwei Stufen, eine Kette: die Mahnung ohne den Vermerk ist eine Erinnerung, der Vermerk ohne die Mahnung eine Falle.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]` `set_inspection_escalation` |

## Auto-Kontrollen

Steckbrief: [30-kontrollen.md](30-kontrollen.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Automatische Kontrollen einstellen** | Hauptschalter, Anzahl pro Tag, Schlaf-Fenster, Fristspanne, festes Auslöse-Fenster und die Beschränkung auf Sperrzeiten. | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]` `set_auto_inspections` |
| **Tagesplan würfeln und zustellen** | Zieht zur Mitternacht des Trägers eine Anzahl aus der Spanne, verteilt die Kontrollen überlappungsfrei über das Wach-Fenster und stellt sie bei Fälligkeit zu. <br>*Weder Auslösung noch Frist landen je im Schlaf-Fenster; reicht die Mindestfrist nicht, entfällt der Slot. Wird der Tag verspätet gewürfelt (die Instanz stand über die Mitternacht des Trägers), plant er anteilig in die Rest-Zeit, statt die vergangenen Zeitpunkte ersatzlos zu verlieren.* | System | läuft von selbst | — |
| **Kontrolle nach dem Wiederverschluss** | Nach jedem selbst erfassten Wiederverschluss aus einer Reinigungspause folgt selbsttätig eine Kontrolle. <br>*Feste Regel, keine Einstellung — nur der Hauptschalter der Automatik schaltet sie ab.* | System | läuft von selbst | — |

## Orgasmus

Steckbrief: [35-orgasmus.md](35-orgasmus.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Orgasmus-Fenster stellen** | Ein Zeitfenster als Pflicht (Anweisung) oder Erlaubnis (Gelegenheit), wahlweise mit vorgegebener Art und Öffnungserlaubnis. <br>*Es ist immer nur EINE Direktive aktiv; die Erfüllung passiert automatisch beim passenden Eintrag.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/orgasmus-anforderung` `request_orgasm` |
| **Orgasmus-Fenster zurückziehen** | Nimmt eine offene Direktive zurück. Die Route kennt nur diese eine Aktion. <br>*ÄNDERN gibt es für diese Direktive nirgends — weder in der App noch über den MCP. Anders wollen heisst zurückziehen und neu stellen; als einzige Direktive fehlt ihr das Gegenstück zu `edit_lock_period`, `edit_task` und `edit_training_goal`.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/orgasmus-anforderung/[id]` `withdraw` |

## Aufgaben

Steckbrief: [40-aufgaben.md](40-aufgaben.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Aufgabe stellen** | Text plus beliebig viele durchgehend zu haltende Bedingungen und Nachweis-Fotos, mit festem Ende oder als Haltedauer ab dem Anlegen. <br>*Meint man eine Tragezeit, ist die Haltedauer die richtige Form — bei festem Ende geht die Kulanzfrist davon ab.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/tasks` `create_task` |
| **Aufgabe ändern oder zurückziehen** | Verschiebt Frist und Text. <br>*Bedingungen, Nachweise und die Reihenfolge-Regel sind NICHT änderbar — sonst würde der Träger an etwas gemessen, das er nie bekam.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/tasks/[id]` `edit_task` |
| **Wiederkehrende Aufgabe stellen** | Eine Aufgaben-Vorlage samt Wiederhol-Regel (täglich/wöchentlich/monatlich, Intervall, Wochentage, n-ter/letzter Wochentag, bis-Datum, Ausnahmetage); der Poller erzeugt daraus je Termin eine normale Aufgabe. <br>*Bedingungen wie bei der Einzelaufgabe, aber je Termin. Nachweise stellt bisher nur der MCP-Weg.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/task-series` `create_task_series` |
| **Wiederkehrende Aufgabe ändern oder zurückziehen** | Ersetzt die vollständige Vorlage (Regel + Bedingungen + Nachweise) für KÜNFTIGE Termine, oder zieht die Serie zurück. <br>*Bereits erzeugte Aufgaben bleiben unberührt; nur künftige Termine folgen der Änderung. Das Ändern gibt es bisher nur über den MCP, das Zurückziehen auch in der Oberfläche.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/task-series/[id]` `edit_task_series` `withdraw_task_series` |
| **Aufgabe als erledigt melden** | Die Selbstmeldung des Trägers — bei Aufgaben mit Bedingungen zusätzlich zur Erfüllung nötig, ohne Bedingungen ist sie die Erfüllung. <br>*Bei Bedingungen erst nach Ablauf der Haltefrist möglich.* | Sub | App (Träger) | `/api/tasks/[id]` |
| **Nachweis einreichen** | Lädt ein Nachweis-Foto zu einer Aufgabe hoch. <br>*Massgeblich ist die Aufnahmezeit, nicht die Upload-Zeit.* | Sub | App (Träger) | `/api/tasks/proofs/[id]` |
| **Nachweis sichten** | Nimmt einen Nachweis an oder lehnt ihn ab — der einzige Ausweg aus dem Wartezustand. <br>*Eine Annahme heilt Verspätung, fehlende Aufnahmezeit und falsche Reihenfolge gleichermassen.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/tasks/proofs/[id]` `review_task_proof` |
| **Aufgaben auswerten und melden** | Leitet den Zustand jeder Aufgabe aus den Einträgen ab, stellt terminierte zu und meldet das Ergebnis an beide Seiten. <br>*Nichts daran ist gestempelt — ein nachgetragener Eintrag korrigiert die Aufgabe von selbst.* | System | läuft von selbst | — |

## Trainingsziele

Steckbrief: [45-trainingsziele.md](45-trainingsziele.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Trainingsziel setzen** | Mindest-Tragestunden je Tag, Woche, Monat und Jahr für eine Kategorie und einen Zeitraum. | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/vorgaben` `set_training_goal` |
| **Trainingsziel ändern oder löschen** | Ändert Zeitraum und Vorgaben; das Löschen ist ein Soft-Delete, die Zeile bleibt für die Historie. <br>*Ohne ausdrücklich gesetztes Enddatum überschreibt die automatische Verkettung es.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/vorgaben/[id]` `edit_training_goal` `delete_training_goal` |
| **Trainingsziele lesen** | Die Ziele eines Trägers samt gelöschter, wenn ausdrücklich verlangt. | Keyholder (MCP) | MCP | `list_training_goals` |

## Strafbuch

Steckbrief: [50-strafbuch.md](50-strafbuch.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Vergehen einsehen** | Die erkannten Vergehen mit Urteilsstand — sechzehn Arten, die meisten live aus den Einträgen abgeleitet. | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `get_offenses` |
| **Vergehen von Hand notieren** | Hält fest, was der Tracker nicht sehen kann — gebrochene Abmachung, Unhöflichkeit. <br>*Notieren ist noch kein Urteil. Ein Rückzug nimmt es aus dem Strafbuch, lässt es aber nachlesbar.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/offense` `record_offense` |
| **Stellungnahme zu einem Vergehen** | Der Träger schreibt, was er zu einem festgestellten Vergehen zu sagen hat — eine je Vergehen, änderbar bis zum Urteil. <br>*Sie steht an zwei Orten für ihn: an der Meldung im Posteingang, mit der er das Vergehen erfährt, und an der Vergehens-Karte in seinem Strafen-Block. Die Keyholderin liest sie an derselben Karte ihrer Sub-Übersicht, über dem Urteils-Feld im Strafbuch und in `get_offenses`; freigeschaltet wird sie je Träger über die Vergehens-Regeln. Die automatische Ahndung (`judgedBy: "system"`) sperrt sie NICHT: dort gibt es keinen Urteilsschritt, vor dem sie stehen könnte.* | Sub | App (Träger) | `/api/offense-statement` |
| **Strafe als erledigt melden** | Der Träger meldet eine verhängte Strafe als erledigt — sein Rückkanal zur Keyholderin, die sie danach abschliesst. <br>*Schliesst nichts: `erledigtAt` setzt weiterhin nur die Keyholderin. Sie sieht die Meldung an der Karte ihrer Sub-Übersicht, im Strafbuch und in `get_offenses` (`reportedDoneAt`); ein neues Urteil und „Wieder offen“ leeren sie.* | Sub | App (Träger) | `/api/penalty-done` |
| **Urteilen** | Verwerfen, bestrafen (Freitext oder als gestellte Aufgabe), erledigen oder wieder aufnehmen. <br>*Es gibt keine automatische Strafe und keinen Straftypen-Zoo. Eine erfüllte Strafaufgabe schliesst das Urteil selbst.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/strafe` `judge_offense` |
| **Vergehens-Regeln umlegen** | Legt je Art fest, ob sie zählt — aus, nur während einer Sperrzeit, oder immer. <br>*Historisiert: eine Änderung schreibt die Vergangenheit nicht um, sie wirkt nach vorn. `manual_offense` ist nicht schaltbar — eine selbst notierte Tat verwirft man mit dem Urteil, nicht mit der Regel.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/offense-rules` `set_offense_rules` |
| **Vergehen melden** | Stellt erkannte, bestrafte und verworfene Vergehen beiden Seiten in den Posteingang. <br>*Abgeleitete Vergehen erst ab dem Stichtag der Instanz — sonst kippte das erste Update die ganze Historie hinein.* | System | läuft von selbst | — |

## Geräte

Steckbrief: [55-geraete.md](55-geraete.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Geräte verwalten** | Anlegen, benennen, beschreiben, einer Kategorie zuordnen, innerhalb der Kategorie ordnen und archivieren. <br>*Die Code-Pflicht je Gerät darf nur der Keyholder umlegen.* | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `/api/devices` `/api/devices/[id]` `/api/devices/order` `get_devices` `upsert_device` |
| **Gerät wegräumen** | Löscht das Gerät hart, solange kein Eintrag daran hängt — sonst wird es nur archiviert, damit die Historie bleibt. <br>*Das harte Löschen nimmt Geräte- und Referenzfotos mit; die Vorschau sagt vorher, welcher der beiden Fälle eintritt.* | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `delete_device` |
| **Geräte-Beurteilung hinterlegen** | Sicherheitsstufe, Abstreif-Risiko und Lookalike-Cluster — Einordnungen für die Keyholder-Entscheidung. <br>*Ein Lookalike-Cluster rechnet die Geräte-Zuordnung historischer Sessions rückwirkend neu.* | Keyholder (MCP) | MCP | `set_device_meta` |
| **Referenzbilder pflegen** | Kuratiert das Bildmaterial, mit dem die Geräte-Erkennung arbeitet. <br>*Die KI sieht den Bestand und räumt Schlechtes weg; HOCHLADEN kann sie nicht (dafür braucht es eine Datei, siehe `upload`) — sie übernimmt stattdessen vorhandene Fotos (`import_device_references`). Die Bild-URL steht bewusst nicht in der Antwort: einen Pfad, den sie nicht öffnen kann, braucht sie nicht.* | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `/api/devices/[id]/references` `/api/devices/[id]/references/[refId]` `list_device_references` `delete_device_reference` |
| **Referenzbilder aus Einträgen übernehmen** | Übernimmt jüngere Verschluss-Fotos als Referenzbilder, als Dateikopie. <br>*Der einzige Weg, auf dem eine KI Bildmaterial beisteuern kann — die Fotos liegen schon da, nur die Datei kann sie nicht liefern. Idempotent über die Herkunfts-Id.* | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `/api/devices/[id]/references/import-recent` `import_device_references` |
| **Kategorien verwalten** | Anlegen, benennen, einfärben und sortieren. Die drei Regeln — Zeiterfassung, Pflichtfoto, Trainingsziele erlaubt — darf nur der Keyholder umlegen. <br>*Die eingebaute Kategorie lässt sich nicht löschen, und ihre drei Regeln sind für niemanden änderbar. Kategorien führen kein Versions-Token — hier gilt last write wins.* | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `/api/categories` `/api/categories/[id]` `/api/categories/order` `upsert_category` |
| **Kategorie löschen** | Entfernt eine Kategorie endgültig — nur, solange weder Geräte noch Trainingsziele darauf verweisen. <br>*Archivierte Geräte und soft-gelöschte Trainingsziele blockieren mit — sonst verlöre deren Historie still die Zuordnung.* | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `delete_category` |
| **Gerät im Foto vorschlagen** | Schlägt beim Erfassen anhand des Bildes das getragene Gerät vor. | Sub | App (Träger) | `/api/detect-device` |
| **Geräte-Abgleich beim Kontroll-Foto** | Vergleicht nach dem Einreichen das Bild mit den Referenzbildern des deklarierten Geräts. <br>*Beratend: ein Abweichen ist KEIN Vergehen — das entsteht nur aus einer Anforderung.* | System | läuft von selbst | — |

## Box

Steckbrief: [60-box.md](60-box.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Box-Zustand ansehen** | Verriegelung (Soll und Ist), Akku, Riegelstellung, letzter Kontakt und die Vorwarnungen der Failsafes. | Sub, Keyholder (UI), Keyholder (MCP) | App (Träger), App (Keyholder), MCP | `/api/box` `get_box_state` |
| **Verschluss an den Riegel binden** | Ob der Verschluss des Trägers erst gilt, wenn die Box „Riegel zu" meldet — bis dahin ist sein Eintrag nur der Aufruf. <br>*Vorgabe aus; sichtbar nur, wo eine Box gemeldet hat. Bei einer LockMeBox gilt der Riegel immer — der Schalter steht dort gesperrt auf „an", und Umlegen (auch über den MCP) tut nichts, auch kein Vollziehen eines wartenden Aufrufs. Das ABSCHALTEN vollzieht einen gerade wartenden Aufruf sofort — das ist zugleich der Ausweg, wenn die Box nicht mehr meldet. Details: docs/riegel-konzept.md.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]` `set_box` |
| **Box-Foto nach „Riegel zu" nachreichen** | Sobald die Box den Riegel als zu meldet, fordert das Dashboard ein Bild der Box mit sichtbarem Schlüssel an; es hängt am Verschluss. <br>*Der Verschluss-Dialog fragt das Foto nicht mehr ab: bei offener Box belegt es nichts, der Schlüssel liesse sich danach wieder entnehmen. Die Aufforderung bleibt, bis das Bild da ist oder erlassen wird; der Verschluss gilt auch ohne. Fällig wird es einmal je Verschluss, für LockMeBox und Heimdall. Ein Foto mit Aufnahmezeit vor „Riegel zu" wird angenommen, aber markiert. Kontrollen verlangen ihr Foto weiterhin. Seit 6.6.0 mit Frist (`User.boxPhotoDeadlineHours`, Vorgabe 2 h): kommt das Foto nicht rechtzeitig, zählt `box_photo_missing`, sofern die Regel scharf ist; ein Erlass oder eine Öffnung vor Fristende hebt es auf. Beim Anlegen des Verschlusses nimmt der Sub-Pfad kein Box-Foto mehr an.* | Sub, System | App (Träger), läuft von selbst | `/api/entries/[id]/box-photo` |
| **Fälliges Box-Foto erlassen** | Die Keyholderin streicht die Aufforderung, wenn das Bild nicht zu beschaffen ist (Kamera defekt, Schlüssel im Fenster nicht erkennbar). <br>*Notausgang, kein Bypass der Kontrolle. Der Verschluss bleibt unberührt.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/box-photo` `waive_box_photo` |
| **Box wieder verriegeln** | Löst das Verriegeln nach einer Reinigungspause aus. | Sub | App (Träger) | `/api/box/relock` |
| **Box nochmals öffnen** | Steht der Tracker auf offen, die Box meldet den Riegel aber zu, setzt der Träger den Öffnen-Befehl neu. <br>*Nicht nach einer Sperrbruch-Öffnung: dort bleibt die Box mit Absicht zu. Nur für die LockMeBox: bei Heimdall ist „Tracker offen, Box wartet auf den Knopf" der Normalfall. Ausgeführt wird der Befehl erst, wenn das Handy des Trägers sich an der Box verbindet.* | Sub | App (Träger) | `/api/box/reopen` |
| **LockMeBox per Bluetooth koppeln und bedienen** | Das Handy des Trägers — oder seiner Keyholderin in seinen Einstellungen — verbindet sich mit einer LockMeBox (Werks-Firmware) und reicht Status und Befehle zwischen Box und Tracker durch; der erste Kontakt koppelt sie dem Träger. <br>*Die Box folgt den Einträgen wie Heimdall, ausgeführt wird aber erst beim nächsten Verbinden an der Box — egal, wessen Handy verbindet. Nur mit BLE_BRIDGE_KEY. Details: docs/lockmebox.md.* | Sub, Keyholder (UI) | App (Träger), App (Keyholder) | `/api/box/ble` `/api/box/ble/diagnostic` |
| **LockMeBox auf Heimdall umstellen** | Der Träger spielt seiner offenen LockMeBox per Bluetooth die Heimdall-Firmware auf; die Box lädt sie über WLAN vom Heimdall-Server und meldet sich danach dort als Heimdall-Box an. <br>*Nur mit BLE_BRIDGE_KEY, HEIMDALL_SYNC_SECRET und HEIMDALL_BASE_URL. Löst zuerst die LockMeBox-Kopplung (Bedingungen wie „Box entfernen“). Details: docs/lockmebox.md.* | Sub | App (Träger) | `/api/box/ble/firmware` |
| **Box entfernen** | Der Träger entfernt seine Box, um eine andere zu koppeln — er führt genau eine. <br>*Nur wenn er offen ist, die Box nicht als zu gemeldet hat und weder Aufruf noch Kommando wartet. Eine zweite Kopplung lehnen beide Wege ab (Bluetooth und Heimdall-Sync). Details: docs/lockmebox.md.* | Sub | App (Träger) | `/api/box/[boxId]` |
| **Gegenstelle für die Box** | Liefert der Box ihre Konfiguration und nimmt Zustandsmeldungen und Ereignisse entgegen. <br>*Der Tracker konfiguriert die Box nicht — Schwellen und Failsafes kommen von dort.* | System | Gegenstelle | `/api/integration/box/config` `/api/integration/box/status` `/api/integration/box/event` |
| **Siegel im Foto erkennen** | Prüft, ob das Siegel auf dem Bild unversehrt und lesbar ist. | System | läuft von selbst | `/api/detect-seal` |

## Bildersafe

Steckbrief: [15-eintraege.md](15-eintraege.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Schlüsselbild versiegeln** | Legt das Foto des Schlüsselbox-Codes versiegelt ab, einmal pro Verschluss; für den Träger frei wird es erst, wenn danach eine Öffnung erfasst ist. <br>*Gespeichert wird nur, ob Ziffern lesbar waren — nie die Zahl selbst.* | Sub | App (Träger) | `/api/bildersafe/seal` |
| **Codewechsel beim Versiegeln prüfen** | Vergleicht das neue Code-Foto mit dem zuletzt versiegelten: derselbe Code fordert den Sub zum Verstellen auf, ein unsicherer oder trotzdem gleicher Vergleich geht als Meldung an die Keyholderin, mit beiden Fotos in einer Vergleichsansicht. <br>*Nur mit Vision-Provider; jedes Foto wird zweimal gelesen, „sicher" nur bei gleichen Lesungen. Blockiert nie den Verschluss. Gespeichert und gemeldet wird nur das Urteil, nie die Ziffern. Die Vergleichsansicht sieht nur die ZUGEORDNETE Keyholderin.* | Sub, System, Keyholder (UI), Keyholder (MCP) | App (Träger), läuft von selbst, App (Keyholder), MCP | `/api/bildersafe/code-check` `list_entries` |

## Nachrichten

Steckbrief: [70-nachrichten.md](70-nachrichten.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Posteingang des Trägers** | Lesen, als gelesen oder ungelesen markieren, löschen — einzeln oder als Stapel über die Auswahl. | Sub | App (Träger) | `/api/messages` `/api/messages/[id]` `/api/messages/[id]/read` `/api/messages/bulk` |
| **Posteingang beschneiden** | Löscht einmal täglich gelesene Meldungen jenseits der Aufbewahrungsfrist (Vorgabe ein Jahr, per MESSAGE_RETENTION_DAYS einstellbar, 0 = aus). <br>*Ungelesene Meldungen bleiben liegen, egal wie alt — eine nie gesehene Zustellung ist kein Altpapier. Die Frist hängt am Zustand, nicht nur am Alter.* | System | läuft von selbst | — |
| **Posteingang des Keyholders** | Dieselbe Liste für die Meldungen an die Keyholder — eine gemeinsame Zeile je Träger, mit eigenem Lesestand. <br>*Löschen trifft alle Keyholder — es gibt nur diese eine Zeile.* | Keyholder (UI) | App (Keyholder) | `/api/admin/messages` `/api/admin/messages/[id]` `/api/admin/messages/[id]/read` `/api/admin/messages/bulk` |
| **Rückmeldung senden** | Nimmt eine Nachricht aus der App entgegen. | Sub, Keyholder (UI) | App (Träger) | `/api/feedback` |

## Benachrichtigungen

Steckbrief: [75-benachrichtigungen.md](75-benachrichtigungen.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Eigene Benachrichtigungen einstellen** | Je Kanal (Mail, Push, Telegram) eine Stufe: alles, nur Wichtiges oder aus. Dazu der eigene Schalter der Wiege-Erinnerung. <br>*Die Stufe gehört dem EMPFÄNGER und gilt auch für Meldungen über seine Träger. Das frühere Raster am Sub, das die Meldungen an seine Keyholder steuerte, ist damit entfallen — wer was hören will, entscheidet jeder für sich.* | Sub | App (Träger) | `/api/settings/notify-levels` `/api/settings/notifications` |
| **Telegram verbinden** | Verknüpft den eigenen Telegram-Chat als dritten Kanal (Deep-Link + `/start`-Token) und koppelt ihn wieder ab. <br>*Selbstbedienung des Subs, kein Keyholder-Feld — deshalb kein MCP-Weg (die KI verknüpft keinen eigenen Chat). Wie laut der Kanal sein darf, sagt seine Stufe (`notify-prefs-sub`).* | Sub | App (Träger) | `/api/settings/telegram` |
| **Eigener Webhook** | Eigene Adresse, an die jede Meldung zusätzlich als JSON geht (z.B. Home Assistant), mit eigener Stufe und Testaufruf. Daneben eine Instanz-Adresse aus der `.env` für alle Nutzer. <br>*Nur, wenn der Betreiber `WEBHOOK_ALLOW_USER_URLS` setzt — auf Portal-Instanzen nie; interne Ziele zusätzlich nur mit `WEBHOOK_ALLOW_PRIVATE_URLS`. Selbstbedienung wie Telegram, deshalb kein MCP-Weg. Zählt nie als zugestellt für eine Frist.* | Sub | App (Träger) | `/api/settings/webhook` |
| **Telegram-Webhook** | Nimmt `/start <token>` des Bots entgegen und schreibt die Chat-ID an den Nutzer. <br>*Telegram ruft an, keine Session; über das `secret_token` im Header gesichert (in der Whitelist von `proxy.ts`).* | System | Gegenstelle | `/api/telegram/webhook` |
| **Push-Empfang einrichten** | Meldet Browser-Abonnements und Gerätetoken der App an und wieder ab. | Sub, Keyholder (UI) | App (Träger) | `/api/push/subscribe` `/api/push/native-subscribe` `/api/push/vapid-public-key` |
| **App-Nutzung melden** | Die iOS- und Android-App meldet beim Start Plattform, Version und Build; das Portal sieht, wer welche App nutzt, der Census zählt nur. | Sub, Keyholder (UI) | App (Träger) | `/api/native/app-seen` |
| **Terminierte Direktiven zustellen** | Der Minuten-Takt stellt Kontrollen, Sperrzeiten, Orgasmus-Fenster und Aufgaben zu, sobald sie wirksam werden. <br>*Bis dahin existiert die Direktive für den Träger nicht — keine Anzeige, keine laufende Frist.* | System | läuft von selbst | — |

## MCP

Steckbrief: [80-kontext.md](80-kontext.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Keyholder-Übersicht** | Die eine Abfrage, die den grössten Teil beantwortet: laufende Strecke gegen Bestwert, was gerade getragen wird, Nächstes, Ziele, offene Vergehen, Box und Gesundheits-Halt. | Keyholder (MCP) | MCP | `keyholder_dashboard` |
| **Regelstand lesen** | Reinigungs-Regeln, Auto-Kontroll-Einstellungen und die geltenden Vergehens-Regeln in einem Zug. | Keyholder (MCP) | MCP | `get_context` |
| **Modell-Referenz abrufen** | Erklärt der Keyholder-KI die Begriffe und ihre Zusammenhänge, ohne dass sie Code sehen muss. | Keyholder (MCP) | MCP | `explain_model` |
| **Notizen führen** | Private, versionierte Beobachtungen anlegen, suchen und an Objekte hängen. <br>*Supersession statt Löschen; der Träger sieht nichts davon.* | Keyholder (MCP) | MCP | `upsert_note` `query_notes` `link_note` |
| **Termine und wiederkehrende Kontexte pflegen** | Einmalige Termine und Wochen-Slots, jeweils mit der Angabe, ob sie Gerätefreiheit verlangen. | Keyholder (MCP) | MCP | `upsert_appointment` `upsert_recurring_context` |
| **Gesundheits-Halt setzen** | Setzt die Direktiven aus — die eine Bremse, die über allem steht. <br>*Solange er läuft: keine Zustellung (Kontrollen, Eskalation, terminierte Direktiven, Wiege-Erinnerung), eine Öffnung bricht keine Sperrzeit, und aus der Pausenzeit entsteht kein abgeleitetes Vergehen. Beim Setzen fallen die offenen Kontrollen, beim Aufheben rücken die Aufgaben-Fristen nach.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]/health-hold` `set_health_hold` |
| **Änderungen seit dem letzten Blick abfragen** | Sagt der Keyholder-KI für ein paar Bytes, ob und in welchen Bereichen sich seit ihrem letzten Aufruf etwas geändert hat, samt Uhrzeit. <br>*Zählt über Datenbank-Trigger jede Änderung, egal von wem; Register und Ausnahmen in `mcp/stateAreas.ts`. Nur diese Antwort trägt ein Token; eigene Writes erscheinen danach als Änderung.* | Keyholder (MCP) | MCP | `check_updates` |
| **Handlungsprotokoll lesen** | Jeder schreibende MCP-Aufruf mit Werkzeug, Handelndem, Pflicht-Begründung und betroffenem Objekt. | Keyholder (MCP) | MCP | `get_action_log` |
| **MCP-Endpunkt** | Die Gegenstelle, über die eine Keyholder-KI alle Werkzeuge erreicht. <br>*Die Werkzeugliste ist pro Verbindung gecacht — ein neuer Chat allein genügt nicht.* | Keyholder (MCP) | Gegenstelle | `/api/[transport]` |

## Zugang

Steckbrief: [85-zugang.md](85-zugang.md)

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Anmelden** | Benutzername und Passwort gegen den bcrypt-Hash, IP-begrenzt gegen Durchprobieren. | Sub, Keyholder (UI) | App (Träger) | `/api/auth/lockout` |
| **Passkey anlegen und damit anmelden** | Biometrische Anmeldung registrieren, verwenden, auflisten und entfernen. | Sub, Keyholder (UI) | App (Träger) | `/api/auth/passkey/register` `/api/auth/passkey/authenticate` `/api/auth/passkey/list` |
| **Passwort zurücksetzen** | Token per Mail anfordern und damit ein neues Passwort setzen — der einzige Weg ohne Sitzung. <br>*Bei einem Admin-Konto während laufender Sperrzeit entsteht daraus ein festgeschriebenes Vergehen.* | Sub, Keyholder (UI) | App (Träger) | `/api/auth/forgot-password` `/api/auth/reset-password` |
| **Passwort ändern** | Setzt ein neues Passwort; das alte wird bewusst nicht verlangt. | Sub, Keyholder (UI) | App (Träger) | `/api/settings/password` |
| **E-Mail-Adresse ändern** | Setzt die Zustelladresse des Kontos. | Sub | App (Träger) | `/api/settings/email` |
| **Darstellung einstellen** | Sprache, Startseite, das Ausblenden des eigenen Trackers, die Zusammenstellung des eigenen Dashboards und das Wegklicken des Hinweises zur Foto-Prüfung. | Sub | App (Träger) | `/api/settings/locale` `/api/settings/start-page` `/api/settings/hide-own-tracker` `/api/settings/dashboard-layout` `/api/settings/photo-analysis-notice-seen` |
| **Zeitzone setzen** | Die Wanduhr des Trägers. <br>*Mehr als Darstellung: Reinigungsfenster, Schlaf-Fenster und der Kalendertag des Kontingents rechnen darin.* | Sub | App (Träger) | `/api/settings/timezone` |
| **Konten verwalten** | Anlegen, bearbeiten, Rolle setzen, Passwort setzen und löschen. <br>*Dieselbe Route trägt auch die Reinigungs-, Auto-Kontroll- und Eskalations-Einstellungen.* | Keyholder (UI) | App (Keyholder) | `/api/admin/users` `/api/admin/users/[id]` |
| **Keyholder zuordnen** | Verknüpft ein KONTO mit einem Träger — die eigentliche Berechtigung. Das Konto braucht dafür keine Admin-Rolle: ein Keyholder ist im Normalfall `role: "user"` (siehe `keyholder.ts`). <br>*Ohne Zuordnung sieht das Konto überall leere Listen, nicht alle Träger. Auch ein Admin ist zuordenbar: er kontrolliert per Rolle alle Träger, liest aber das geteilte Tagebuch nur mit Zuordnung.* | Keyholder (UI) | App (Keyholder) | `/api/admin/users/[id]/keyholders` |
| **Fremdanwendung verbinden** | Registrierung, Freigabe, Token-Ausgabe und Widerruf nach OAuth mit PKCE — der Weg, auf dem eine Keyholder-KI Zugang bekommt. <br>*Gespeichert werden nur Hashes, nie die Token selbst.* | Keyholder (UI) | Gegenstelle | `/api/oauth/register` `/api/oauth/authorize` `/api/oauth/token` `/api/oauth/revoke` |
| **Anmeldung aus dem Portal** | Nimmt ein Einmal-Token des Portals an und meldet den Träger an. <br>*Die Token-Kennung wird festgehalten — dieselbe zweimal einzulösen scheitert.* | Portal | Gegenstelle | `/api/portal-login` |
| **Version und Bau-Datum melden** | Womit die App prüft, ob eine neue Fassung läuft. | System | Gegenstelle | `/api/version` |
| **Auf neue Fassung prüfen** | Liest den Changelog der veröffentlichten Fassung und meldet, wenn diese Instanz zurückliegt. | System | läuft von selbst | `/api/upstream-changelog` |
| **Lebenszeichen** | Der Takt, an dem die zeitgesteuerten Abläufe hängen. | System | läuft von selbst | `/api/heartbeat` |
| **App-Verknüpfung für iOS und Android** | Die Dateien, mit denen iOS und Android diese Instanz der App zuordnen (Passkeys in der App). | System | Gegenstelle | `/api/apple-app-site-association` `/api/assetlinks` |
| **Foto-Prüfung einrichten** | Wählt, ob und bei welchem Anbieter eingereichte Fotos automatisch geprüft werden (Anthropic, OpenAI, Gemini, Mistral, beliebiger kompatibler Dienst, eigener Server), samt eigenem API-Schlüssel und Modellen; testet die Einstellung an einem Beispielfoto. <br>*Überschreibt die `.env`. Der Schlüssel liegt verschlüsselt in `AppMeta` und wird nie ausgeliefert. Bei externem Anbieter bekommen alle Nutzer einen Hinweis.* | Keyholder (UI) | App (Keyholder) | `/api/admin/photo-analysis` `/api/admin/photo-analysis/test` |

## Gewicht

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Gewichts-Angaben pflegen** | Körpergrösse, Anzeige-Einheit und das eigene Zielgewicht. <br>*Nur erreichbar, solange die Keyholderin das Gewichtstracking für diesen Träger freigeschaltet hat — die Route prüft das selbst, nicht nur die Oberfläche.* | Sub | App (Träger) | `/api/settings/weight` |
| **Gewicht erfassen** | Eine Messung je Kalendertag — vom Träger selbst oder von der Keyholderin für ihn. <br>*Der Träger braucht einen Beleg (Foto oder Notiz), die Keyholderin nicht — sie steht nicht vor seiner Waage. Eine zweite Meldung desselben Tages ersetzt die erste.* | Sub, Keyholder (UI) | App (Träger), App (Keyholder) | `/api/weight` |
| **Gewichts-Reihe lesen (KI)** | Punkte, aktueller Wert samt BMI, Trend, Zielgewicht samt Fortschritt und Tage seit der letzten Meldung. <br>*Alle Werte metrisch. `daysSinceLastReport` ist die Zahl, an der die Meldepflicht hängt.* | Keyholder (MCP) | MCP | `weight_history` |
| **Gewicht eintragen (KI)** | Eine Messung je Kalendertag nachtragen — die Einstellungen liegen in `weight-keyholder`. <br>*Ihr Eintrag braucht keinen Foto-Beleg — sie steht nicht vor seiner Waage.* | Keyholder (MCP) | MCP | `log_weight` |
| **Waagen-Anzeige lesen** | Liest aus dem Foto der Waage die angezeigte Zahl und, wo ablesbar, die Einheit. <br>*Ein VORSCHLAG für das Formular, kein Messwert: der Mensch bestätigt oder korrigiert. Gespeichert wird die gelesene Zahl getrennt vom bestätigten Wert. Ohne Vision-Provider gibt es keine Erkennung — lokales OCR liest auf Sieben-Segment-Anzeigen zuverlässig Unsinn.* | Sub | App (Träger) | `/api/detect-weight` |
| **Gewichtstracking einrichten** | Freischaltung, Wiege-Fenster (Zeit, Dauer, Wochentage, Erinnerung) und ihr Zielgewicht. <br>*Ihr Zielgewicht gilt, seines bleibt sichtbar. Das Abschalten nimmt die Meldepflicht mit — sonst zählte die Aus-Zeit als lauter versäumte Meldungen.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]` `set_weight_tracking` |
| **Wiegung löschen** | Entfernt eine einzelne Messung samt Foto und Notiz. <br>*Nur der Keyholder — der Träger korrigiert eigene Zeilen nicht selbst, wie bei den Einträgen. Ein bereits geöffnetes Orgasmus-Fenster bleibt bestehen: es ist danach eine eigene Zeile mit eigenem Rückzugsweg, und eine Freigabe rückwirkend einzukassieren wäre die härtere Überraschung.* | Keyholder (UI) | App (Keyholder) | `/api/weight/[id]` |
| **Freigabe an das Gewicht knüpfen** | Eine Vorgabe, die den nächsten Orgasmus freigibt, sobald das MITTEL der letzten Tage eine Schwelle erreicht. Erfüllt sie sich, entsteht beim nächsten Wiegen ein Orgasmus-Fenster (Gelegenheit). <br>*Geprüft wird das Mittel, nicht der Tageswert — ein einzelnes Wiegen schwankt um ein bis zwei Kilo. Ausgewertet wird nur die ERSTE Messung eines Tages; wer nachwiegt, könnte sonst so lange wiegen, bis es passt. Die Vorgabe ist verbraucht, sobald sie ausgelöst hat; sie erzeugt NIE ein Vergehen — die Konsequenz ist Warten.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/weight-release` `set_weight_release` |

## Tagebuch

| Funktion | Was sie tut | Wer | Wo | Endpunkt |
|---|---|---|---|---|
| **Tagebuch schreiben** | Eigene Einträge anlegen, ändern und endgültig löschen: Text, optional Stimmung (1–5) und Leitfrage, rückdatierbar, je Eintrag eine Sichtbarkeit. <br>*Nur der Besitzer — auch die Keyholderin und der Admin bekommen für eine fremde id ein 404, wie für eine unbekannte. Es gibt keine Erinnerung, keine Meldung und keine Folge, wenn nichts geschrieben wird; ein Eintrag zählt nicht im Zustands-Signal `check_updates`, damit Privates nicht als Änderung sichtbar wird.* | Sub | App (Träger) | `/api/journal` `/api/journal/[id]` |
| **Tagebuch einstellen** | Standard-Sichtbarkeit neuer Einträge und Leitfragen an/aus. <br>*Eigene Tabelle, nicht am Konto: die Keyholderin sieht die Einstellungen nicht und kann sie nicht setzen.* | Sub | App (Träger) | `/api/settings/journal` |
| **Geteilte Tagebuch-Einträge lesen** | Die vom Sub freigegebenen Einträge samt Stimmung; bei „Stimmung zeigen" ohne Text und Leitfrage. <br>*Strenger als jede andere Keyholder-Sicht: nur wer dem Sub ZUGEORDNET ist, nicht schon die Admin-Rolle — auch für die KI (OAuth-Zugang des zugeordneten Kontos; der statische Token liest nichts). Private Einträge werden gar nicht geladen — kein Zähler, keine Lücke.* | Keyholder (UI), Keyholder (MCP) | App (Keyholder), MCP | `/api/admin/users/[id]/journal` `get_shared_journal` |

## Läuft von selbst

Dieselben Funktionen noch einmal beisammen — die, die niemand auslöst. Sie sind der häufigste
Grund für die Frage, welche Einstellung etwas verursacht hat: bei den meisten gibt es keine.

| Funktion | Mechanik | Was sie tut |
|---|---|---|
| **Code im Foto erkennen** | Kontrollen | Liest den handschriftlichen Kontroll-Code aus dem Bild und vergleicht ihn mit dem geforderten. |
| **Tagesplan würfeln und zustellen** | Auto-Kontrollen | Zieht zur Mitternacht des Trägers eine Anzahl aus der Spanne, verteilt die Kontrollen überlappungsfrei über das Wach-Fenster und stellt sie bei Fälligkeit zu. |
| **Kontrolle nach dem Wiederverschluss** | Auto-Kontrollen | Nach jedem selbst erfassten Wiederverschluss aus einer Reinigungspause folgt selbsttätig eine Kontrolle. |
| **Überfällige Kontrolle eskalieren** | Kontrollen | Stufe 1 mahnt, Stufe 2 bucht die Öffnung bzw. das Ablegen selbst. |
| **Aufgaben auswerten und melden** | Aufgaben | Leitet den Zustand jeder Aufgabe aus den Einträgen ab, stellt terminierte zu und meldet das Ergebnis an beide Seiten. |
| **Vergehen melden** | Strafbuch | Stellt erkannte, bestrafte und verworfene Vergehen beiden Seiten in den Posteingang. |
| **Geräte-Abgleich beim Kontroll-Foto** | Geräte | Vergleicht nach dem Einreichen das Bild mit den Referenzbildern des deklarierten Geräts. |
| **Box-Foto nach „Riegel zu" nachreichen** | Box | Sobald die Box den Riegel als zu meldet, fordert das Dashboard ein Bild der Box mit sichtbarem Schlüssel an; es hängt am Verschluss. |
| **Siegel im Foto erkennen** | Box | Prüft, ob das Siegel auf dem Bild unversehrt und lesbar ist. |
| **Codewechsel beim Versiegeln prüfen** | Bildersafe | Vergleicht das neue Code-Foto mit dem zuletzt versiegelten: derselbe Code fordert den Sub zum Verstellen auf, ein unsicherer oder trotzdem gleicher Vergleich geht als Meldung an die Keyholderin, mit beiden Fotos in einer Vergleichsansicht. |
| **Posteingang beschneiden** | Nachrichten | Löscht einmal täglich gelesene Meldungen jenseits der Aufbewahrungsfrist (Vorgabe ein Jahr, per MESSAGE_RETENTION_DAYS einstellbar, 0 = aus). |
| **Terminierte Direktiven zustellen** | Benachrichtigungen | Der Minuten-Takt stellt Kontrollen, Sperrzeiten, Orgasmus-Fenster und Aufgaben zu, sobald sie wirksam werden. |
| **Auf neue Fassung prüfen** | Zugang | Liest den Changelog der veröffentlichten Fassung und meldet, wenn diese Instanz zurückliegt. |
| **Lebenszeichen** | Zugang | Der Takt, an dem die zeitgesteuerten Abläufe hängen. |
