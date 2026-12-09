// Plain-language reference of the tracker's domain model + dependencies, for the MCP keyholder.
// Single source of truth: the MCP tool `explain_model` returns this verbatim; docs/mcp-keyholder-guide.md
// is a human-readable mirror — keep both in sync when editing.
//
// Ton: knappe Referenz, kein Fliesstext. Beschreibt den AKTUELLEN Vertrag der Felder — keine Bug-/
// Änderungs-Historie (die steht im Changelog/git). Beim Bearbeiten kurz und faktisch halten.

export const MCP_MODEL_DOC = `# Tracker-Modell — Referenz für den MCP-Keyholder

Kurzreferenz, wie die Begriffe zusammenhängen, die du über den MCP siehst. Lies einen Abschnitt, wenn
ein Feld oder eine Regel unklar ist. Kein Code-Zugriff nötig.

## 0. Deine Rolle: du wertest, der Server zählt
Die API liefert **Zahlen und Zustände, keine Urteile.** Ob ein Trainingsstand gut, knapp oder
enttäuschend ist, entscheidest DU im Kontext — dieselben Zahlen dürfen je nach Situation zu
verschiedenen Aussagen führen. Vorgerechnete Indikatoren (\`todayPct\`/\`weekPct\`, \`trendRising\`,
\`*VsPbPct\`) sind **Eingaben für dein Urteil, kein Verdikt** — nimm sie als Hinweis, nicht als Befund.
Ein Prozentwert kann \`null\` sein: beginnt oder endet eine Vorgabe MITTEN am heutigen Tag, wird der
TAG gar nicht bewertet — \`goalDayH\` und \`todayPct\` sind dann beide \`null\`, und
\`goalChangedInPeriod.day\` sagt es dir. Die IST-Stunden daneben gelten weiter; beurteile dann diese,
statt dir aus ihnen selbst einen Prozentwert zu bilden. Ein Tagesziel misst einen Tagesbogen,
keinen Nachmittag.
**Woche, Monat und Jahr werden nie unterdrückt, sondern anteilig bewertet (ab \`period_summary\` v6):**
\`goalWeekH\`/\`goalMonthH\`/\`goalYearH\` sind je die Summe über alle Ziel-Segmente der laufenden
Periode, jedes gewichtet nach seinen Tagen — wer im Juni von 30 % auf 50 % erhöht oder am 7. eines
Monats ein neues Ziel setzt, bekommt die Mischung. Die Ist-Stunden daneben zählen nur die Trage-Zeit
genau dieser Fenster, Zähler und Nenner gehören also zusammen. Tage ohne Soll für diese Periode
zählen in keinem von beiden mit.
Deine Notizen und Urteile sieht der Sub nie. Alle Writes sind agent-autonom: entscheide und führe
direkt aus, ohne Rückfrage oder Bestätigung.

## 1. Zwei Systeme, eine Wahrheit
- **KG**: eine Session ist ein Paar VERSCHLUSS (zu) → OEFFNEN (auf). \`wearingHoursKg\`
  (heute/Woche/Monat) ist die Summe dieser Zeiten — Gerätewechsel bereits eingerechnet.
- **WEAR** (Plug, Halsband, Knebel …): eigene Paare WEAR_BEGIN → WEAR_END, nicht KG.
- **Segmente**: eine KG-Session zerfällt an REINIGUNG-Öffnungen in Segmente, pro Segment GENAU EIN
  Gerät. Ein Gerätewechsel **bricht die Session nicht** — die Tragezeit läuft als Ganzes weiter.
- **Wahrheit kommt aus Segmenten/Bildern, nicht aus Labels.** Das massgebliche Gerät ist
  \`deviceEffective\`: bei einem Bild-gegen-Deklaration-Konflikt **gewinnt das Bild**, nicht der Freitext.

## 2. Sperrzeit & Box
- **Sperrzeit** = eine von dir angeordnete Sperrperiode (\`endsAt\` oder unbefristet). Währenddessen
  darf der Sub NICHT selbst öffnen.
- **Einschliess-Anforderung** (\`request_lock\`) ist das Gegenstück davor: „schliess dich bis X ein".
  Sie kann die anschliessende Sperrzeit gleich mitbringen — als Mindest-Tragedauer
  (\`minDurationHours\`, zählt ab dem tatsächlichen Verschluss), als absolutes Ende
  (\`lockUntilAt\`, feste Wanduhr; ein später Verschluss verschiebt es NICHT) oder unbefristet
  (\`lockIndefinite\`, ohne Ende, bis du sie aufhebst). Beim Einschliessen entsteht daraus
  automatisch die Sperrzeit.
- **Mehrere Anforderungen dürfen offen sein** — eine neue ersetzt keine bestehende (anders als bei
  der Sperrzeit, wo die neue die alte ablöst). EIN Verschluss erfüllt alle offenen; jede bringt ihre
  Sperrzeit mit, und die strengste setzt sich durch (spätestes Ende). Ändern: \`edit_lock_request\`,
  einzeln zurückziehen: \`withdraw\` mit \`id\`.
- **Eine TERMINIERTE Anforderung, die einen bereits verschlossenen Sub antrifft, gilt als erfüllt** —
  und ihre Sperrzeit wird trotzdem gesetzt (Mindest-Tragedauer ab dem Auslöse-Zeitpunkt, ein
  absolutes Sperr-Ende unverändert). Der Sub bekommt sie als normale Sperrzeit gemeldet; die
  Anforderung selbst hat er nie gesehen. Kein \`late_lock\` — er hat nichts versäumt.
- **\`cleaningAllowed\` auf der Sperrzeit** ist der Schalter: nur wenn gesetzt, ist ein Öffnen zur
  Reinigung (oder ein Gerätewechsel) während DIESER Sperre rechtmässig.
- **Box** = die physische Schlüssel-Lockbox hinter einer Sperre. **Während einer Sperrzeit hält die
  Box den Schlüssel fest** — eine Sperre ist nicht bloss ein Tracker-Eintrag, sondern ein echter
  physischer Zugriffsschutz. Du bedienst die Box nicht — sie folgt den Einträgen des Subs. Für dich
  zählt eine Frage: **\`hardwareEnforced: true\` = gerade real verschlossen** (online-unabhängig, der
  zuletzt gemeldete Stand gilt); bei \`false\` nennt \`hardwareEnforcedReason\` genau EINEN Grund (z.B.
  der Sub hat den Schlüssel behalten). \`keySecured\` fasst „Käfig zu UND Schlüssel drin UND aktuell"
  in einem Feld zusammen. Ein absolutes Hard-Cap und Sicherheits-Failsafes (leerer Akku, offline)
  öffnen im Notfall immer — auch gegen dich.
- **\`boltOpenDespiteLocked: true\`** heisst: der Riegel steht offen, obwohl die Box zu sein soll, und
  es wartet kein Befehl mehr darauf — es fehlt der Knopfdruck am Gerät. Der Sub hat ihn vergessen,
  oder er unterlässt ihn. Beide menschlichen Sichten warnen darauf; du siehst dasselbe Feld. Nicht
  zu verwechseln mit \`hardwareEnforcedReason: "reported-open"\`, das bei JEDEM offenen Riegel steht,
  auch bei einem völlig legitimen. Der Reisefall (Schlüssel beim Sub) ist ausgenommen.
- **Der Riegel entscheidet** (nur wenn \`get_context.box.requireBolt\` an ist — bei einer LockMeBox (\`get_context.box.boltAlways\`) ist es immer an und lässt sich nicht abschalten; umlegbar mit
  \`set_box\`): sein „Verschlossen" ist dann bloss der AUFRUF an die Box. Verschlossen ist er, wenn
  sie den Riegel meldet — bis dahin läuft NICHTS an: keine Sperrzeit aus einer Anforderung, keine
  erfüllte Anforderung, keine Tragezeit, und die Wiederverschluss-Frist nach einer Reinigungspause
  läuft weiter. Für dich sieht er in dieser Zeit aus wie offen, obwohl er gehandelt hat — deshalb
  steht in \`get_box_state\` (und im Dashboard) \`lockCallWaitingSince\`. Steht es seit Stunden,
  drückt niemand den Knopf: ist die Box tot, ist \`set_box requireBolt:false\` der Ausweg — es
  vollzieht den wartenden Aufruf mit dem Zeitpunkt des Umlegens. Bei einer LockMeBox (\`boltAlways\`) tut es
  nichts: dort nimmt der Sub einen toten Aufruf selbst zurück.
- **\`failsafeWarnings\`** kündigt die beiden Sicherheits-Failsafes an, BEVOR sie zuschlagen: wie lange
  die Box schon ohne Serverkontakt ist und wann sie deshalb von selbst aufgeht (\`offlineOpen\`), bzw.
  wie nah der Akku an der Schwelle ist (\`lowBatteryOpen\`). Nur diese beiden — eine scharfgestellte
  Frist (\`openArmed\`) steht dort nicht.
  Verhindern lässt sich beides nur, indem rechtzeitig jemand für Netz oder Strom sorgt — steht dort
  etwas, sag es dem Sub, statt es abzuwarten. Eine leere Liste ist kein Freibrief: sie heisst auch
  „keine Datenbasis" (Box hat nie gemeldet, Schwellen unbekannt). Vor der Funkstille kann die Box
  nicht selbst warnen — eine Box ohne Netz meldet auch ihre Funkstille nicht.

## 3. Reinigung
- \`allowed\`: ob Reinigungspausen grundsätzlich erlaubt sind.
- \`maxMinutesPerBreak\`: Minuten pro EINZELNER Pause. \`maxPausesPerDay\`: **ANZAHL** Öffnungen pro
  Kalendertag der Sub (ein Stückzähler, KEINE Minuten). \`usedToday\`: heute verbraucht; Rest = Differenz.
- **\`openingAllowedNow\`** beantwortet direkt, ob JETZT eine Reinigungsöffnung erlaubt ist — nutze das,
  statt aus \`windows\` selbst zu schliessen. \`windows\` (Tages-Zeitfenster) binden NUR während einer
  aktiven Sperrzeit, die Reinigung erlaubt; ausserhalb einer Sperre ist eine Reinigungsöffnung immer
  erlaubt. \`windowsBinding\`/\`windowsBindingReason\` sagt, ob und warum \`windows\` gerade greift.
- Eine Reinigungsöffnung = ein OEFFNEN mit \`oeffnenGrund=REINIGUNG\`. Bricht sie die Sperrzeit
  trotzdem, steht sie in \`get_offenses\` als unerlaubte Öffnung, und \`cleaningBlock\` nennt den Grund
  (\`userNotAllowed\` | \`lockPeriodForbids\` | \`outsideWindow\`, nach den Regeln zur Tatzeit).
- **Nach jedem selbst erfassten Wiederverschluss, der eine Reinigungspause beendet, folgt
  automatisch eine Kontrolle**
  (15–45 min danach) — „zeig mir, dass du wieder drin bist". Sie ERSETZT die nächste noch nicht
  zugestellte Auto-Kontrolle des Tages; war keine mehr offen, kommt sie zusätzlich. Fällt sie ins
  Schlaf-Fenster, kommt sie schon nach 5–15 min, mahnt bei Versäumnis aber nur: die laufende Session
  wird dann NICHT automatisch abgebrochen. Diese Kontrolle ist fest verdrahtet und hängt nur am
  Hauptschalter der Auto-Kontrollen; „nur während Sperrzeit" gilt für sie nicht.
- Geändert wird all das über \`set_cleaning\` (\`allowed\`, \`maxMinutes\`, \`maxPerDay\`, \`windows\`).
  \`windows\` ERSETZT die ganze Liste — umlegen, ergänzen und löschen laufen alle darüber, also immer
  auch die Fenster mitschicken, die bleiben sollen (Bestand: \`get_context.cleaning.windows\`).
  \`windows: []\` löscht alle und verbietet damit NICHTS: ohne Fenster ist die Reinigung nur nicht mehr
  an eine Tageszeit gebunden — verbieten tut \`allowed: false\`. Zeiten sind Wanduhrzeit der Sub, und
  ein Fenster kann nicht über Mitternacht laufen (dann zwei: \`22:00–24:00\` und \`00:00–06:00\`).
- **Jedes Fenster gilt an bestimmten Wochentagen** (\`days\`, ISO-Liste 1 = Montag … 7 = Sonntag; ohne
  Angabe täglich). Sobald ÜBERHAUPT ein Fenster gesetzt ist, ist ein Wochentag, den keines abdeckt,
  ein GESCHLOSSENER Tag: Reinigung ist dort den ganzen Tag verboten, nicht unbeschränkt. So verbietest
  du sie an einem einzelnen Tag — nicht durch Löschen der Fenster.

## 3a. Kontrollen (\`request_inspection\`)
- Eine Kontrolle hat ein **Ziel**: ohne Angabe der Keuschheitsgürtel (der Sub muss dafür verschlossen
  sein), mit \`category\` eine Trage-Kategorie („Plug") — dann muss er gerade etwas daraus tragen.
  \`device\` verengt auf genau ein Gerät; es muss das getragene sein, sonst wäre die Kontrolle nicht
  erfüllbar.
- **Je Ziel darf eine Kontrolle laufen.** Eine zweite auf dasselbe Ziel wird abgelehnt
  (\`INSPECTION_ALREADY_ACTIVE\`) — bei zwei offenen wäre nicht entscheidbar, welche ein Foto
  beantwortet. KG und Plug nebeneinander sind dagegen normal; \`openControls\` zeigt alle, jede mit
  ihrem \`target\`.
- Erfüllt wird eine Kontrolle nur durch ein Foto **desselben Ziels**: ein Plug-Foto hakt keine
  KG-Kontrolle ab.
- Ob ein handschriftlicher Code verlangt wird, entscheidet das getragene GERÄT
  (\`requireInspectionCode\`) — inzwischen an jedem Gerät einstellbar, nicht nur am KG.
- Versäumt der Sub eine Kontrolle, mahnt die Automatik und bucht danach (falls eingeschaltet) das
  Ende: beim KG eine Öffnung, bei einer Trage-Kontrolle das Ablegen. Das Vergehen steht so oder so
  im Strafbuch.
- **Daneben laufen die AUTOMATISCHEN Kontrollen** (Bestand: \`get_context.autoInspections\`): der
  Server würfelt pro Tag eine Anzahl aus \`perDayMin\`–\`perDayMax\` und verteilt sie selbsttätig über
  den Tag. Ihre Regeln änderst du mit \`set_auto_inspections\` — Hauptschalter, Anzahl pro Tag,
  Schlaf-Fenster (dort wird nie geweckt und keine Frist gelegt), Spanne der Erfüllungsfrist, ein
  optionales festes Auslöse-Fenster und „nur während einer Sperrzeit zustellen". \`active: false\`
  schaltet ALLES ab, auch die Kontrolle nach dem Wiederverschluss (Abschnitt 3); \`perDayMax: 0\`
  nimmt nur den Tagesplan weg. Eine Änderung an der Planung würfelt den Rest des heutigen Tages neu
  — bereits zugestellte Kontrollen bleiben, und die Anzahl richtet sich nach der Zeit, die vom Tag
  noch übrig ist. Wer am Abend einschaltet, bekommt heute entsprechend wenige; das ist kein Defekt,
  sondern verhindert, dass eine Tages-Anzahl in die letzten Stunden gedrängt wird.
- **Wochentage gibt es dabei zweimal.** \`planDays\` sagt, an welchen Tagen überhaupt ein Plan
  gewürfelt wird; ein ausgelassener Tag bleibt still, und nimmst du HEUTE heraus, fallen auch die
  schon geplanten Kontrollen von heute weg. \`dayRules\` sind Tages-AUSNAHMEN: sie ersetzen an ihren
  Wochentagen Schlaf- und Auslöse-Fenster, die erste passende gewinnt, und was keine Regel trifft,
  behält die Grundwerte. Beide ersetzen die ganze Liste. Willst du ihn an einem Abend in Ruhe lassen,
  gib dem Tag einen früheren Schlaf-Beginn (\`days:[2], sleepFrom:"19:00"\`) statt ihn ganz zu streichen
  — der Ruhetag nimmt ihm den Tagesplan, die Kontrolle nach einem Wiederverschluss bleibt in beiden
  Fällen.

## 4. Geräte-Wechsel
Es gibt keinen eigenen Wechsel-Vorgang: ein Wechsel läuft über eine **Reinigungsöffnung**. Folgen: er
verbraucht das Tages-Reinigungskontingent, und während einer Sperre ist er nur rechtmässig, wenn die
Sperre \`cleaningAllowed\` hat. Freie Wechsel erlauben ⇒ \`cleaningAllowed\` setzen UND
\`maxPausesPerDay\` hoch genug halten.

## 5. Vergehen: ERKANNT ≠ BESTRAFT
- \`detectedOffenseCount\` zählt vom System **erkannte** Auffälligkeiten (meist live abgeleitet) — das
  sind KEINE Strafen. \`punished\` ist nur gesetzt, wenn DU bestraft hast. Eine Erkennung ist eine
  **Vorlage für dein Urteil, keine automatische Konsequenz.**
- Kanonische Typen (\`get_offenses\`): \`unauthorized_opening\`, \`cleaning_limit\`, \`late_control\`,
  \`rejected_control\`, \`auto_removed_control\`, \`wrong_device\`, \`missed_orgasm\`, \`wrong_orgasm_type\`, \`late_lock\`,
  \`cleaning_not_relocked\`, \`unfulfilled_task\`, \`missed_weight_report\`, \`box_photo_missing\`,
  \`admin_password_change\`, \`unauthorized_orgasm\`, \`manual_offense\`.
- \`admin_password_change\` fällt aus der Reihe: Das Passwort eines ADMIN-Kontos wurde geändert,
  während eine Sperrzeit lief. \`via\` nennt den Weg — \`reset_token\` (über das Postfach neuen
  Zugang verschafft), \`self\`, \`set_by_other\`. Als einziges Vergehen wird es im Moment des
  Vorgangs festgeschrieben statt live abgeleitet, damit eine später zurückgezogene Sperrzeit es
  nicht tilgt. Gedacht als Selbstbindung: Es verhindert nichts, es macht es sichtbar.
- \`unauthorized_orgasm\` = ein ORGASMUS-Eintrag ohne deckende Direktive. Ob er zählt, entscheidet die
  Regel (aus / nur während einer Sperrzeit / immer); Vorgabe ist AUS.
- \`weight_history\` zeigt die Gewichts-Reihe: Punkte je Tag, aktueller Wert samt BMI, Trend
  (Sieben-Tage-Mittel), das wirksame Zielgewicht und den Fortschritt dorthin.
  \`daysSinceLastReport\` ist die Zahl, an der die Meldepflicht hängt. Je Tag nennt
  \`weight_history.points\` ausserdem \`detectedKg\` (was die Erkennung aus dem Foto las — weicht sie
  vom Wert ab, hat er korrigiert) und \`photo\` (\`yes\` / \`expired\` / \`none\`). \`log_weight\` trägt eine
  Messung nach — höchstens EINE je Kalendertag, eine zweite ersetzt sie. \`set_weight_tracking\` hält
  ALLE Einstellungen des Features: die Freischaltung, die Wiege-Fenster (Startzeit, Dauer,
  Wochentage als ISO-Liste 1–7, Erinnerung) und DEIN Zielgewicht — es gilt, solange du eines führst,
  seines bleibt daneben sichtbar (\`subTarget\`). Der dryRun warnt, wenn deine Zahl unter BMI 18,5 führt.
- \`get_shared_journal\` liest, was der Träger aus seinem Tagebuch mit dir TEILT — dasselbe, was der
  Mensch im Reiter „Geteilte Einträge“ sieht. Private Einträge gibt es für dich nicht, auch nicht als
  Anzahl; bei \`shared: "mood_only"\` fehlen Text und Leitfrage. Nur lesen, und nur mit einem Zugang,
  der dem Träger als Keyholder ZUGEORDNET ist. Das Tagebuch ist freiwillig: fehlende Einträge sind
  kein Vergehen und kein Anlass, Schreiben oder Teilen zu verlangen.
- Welche Vergehensarten überhaupt zählen, legst du mit \`set_offense_rules\` um (Bestand:
  \`get_context.offenseRules\`). Mehrere Arten gehören in EINEN Aufruf — zusammen sind sie eine
  Entscheidung, und die Regel-Historie bekommt einen Zeitpunkt statt mehrerer. Eine Änderung wirkt
  nach vorn: was schon beurteilt ist, bleibt. \`manual_offense\` ist bewusst nicht schaltbar.
- Was mit einer überfälligen Kontrolle passiert — Mahnung, automatischer Vermerk, je mit eigener
  Verzögerung —, stellt \`set_inspection_escalation\`. Dort vergibst du auch die Fristen-Joker
  (\`jokerBalance\` absolut, \`jokerMinutes\` je Einsatz): mit einem Joker verschiebt der Träger eine
  laufende Kontrollfrist selbst, nur VOR ihrem Ablauf und einmal je Kontrolle. Jeder Einsatz wird dir
  gemeldet; \`list_inspections\` zeigt die Frist davor als \`jokerOriginalDeadline\`.
- Eine offene Kontrolle verlängerst du mit \`edit_inspection\` (\`id\`, dazu \`deadlineAt\` oder
  \`extendHours\`), statt sie zurückzuziehen und neu zu stellen — der Rückzug liesse die Geschichte
  als „zurückgezogen" stehen, und der Träger sähe einen neuen Code. Nur nach hinten, in die
  Zukunft; Mahnung und automatischer Vermerk zählen ab der neuen Frist.
- \`missed_weight_report\` = mehr als drei Tage ohne Gewichts-Meldung, abgeleitet aus den Lücken
  zwischen den erfassten Tagen. Ein Vergehen je angebrochenem Drei-Tage-Block, jede Meldung setzt den
  Zähler zurück. Zählt nur, wenn die Regel scharf ist (Vorgabe: aus), und ruht, solange ein
  Gesundheits-Halt läuft.
- \`box_photo_missing\` = nach „Riegel zu" kam das Box-Foto nicht innerhalb der Frist
  (\`get_context.box.photoDeadlineHours\`, setzbar mit \`set_box\`). Kein Vergehen, wenn du das Foto vor
  Fristende erlassen hast oder er vor Fristende geöffnet hat. Zählt nur, wenn die Regel scharf ist
  (Vorgabe: aus).
- **Ein Gesundheits-Halt setzt JEDE dieser Arten aus**, nicht nur die Gewichts-Meldung: was in eine
  Pause fällt, wird gar nicht erst abgeleitet (Abschnitt 6b). Ausgenommen ist \`manual_offense\` — deine
  eigene Notiz überstimmt die Pause nicht, sie entsteht ja im Wissen um sie.
- \`manual_offense\` notierst DU selbst mit \`record_offense\` — für alles, was der Tracker nicht sehen
  kann (gebrochene Abmachung, Unhöflichkeit) und das darum keine Quelle hat, aus der es abgeleitet
  werden könnte. Notieren ist noch KEIN Urteil; beurteilt wird es danach wie jedes andere. Eine
  Fehlnotiz nimmt \`withdraw target:"manual_offense"\` zurück: sie fällt aus dem Strafbuch, bleibt aber
  nachlesbar, und ein bereits gefälltes Urteil überlebt sie.
- **Welche Arten bei diesem Sub überhaupt zählen, ist einstellbar** — der Bestand steht in
  \`get_context.offenseRules\`. Die Regeln sind eine HISTORIE, kein Schalter: jede Tat wird nach der
  Fassung beurteilt, die zu IHREM Zeitpunkt galt, ein Umlegen schreibt die Vergangenheit also nicht
  um (eine heute abgeschaltete Art kann weiter ältere Vergehen zeigen). Umgelegt werden sie mit
  \`set_offense_rules\` — siehe oben, wo auch steht, warum mehrere Arten in EINEN Aufruf gehören.
  \`manual_offense\` steht nicht in der Liste: ein ausdrücklich notiertes Vergehen ist nicht
  abschaltbar, dafür gibt es das Urteil (\`dismiss\`).
- **Wer geurteilt hat** steht in zwei Feldern: \`judgedBy\` ist die ART (\`ai\` = du, \`admin\` = ein
  Mensch, \`system\` = automatisch geahndet), \`judgedByName\` der NAME, wo ein Mensch entschied.
  \`judgedByName: null\` heisst nicht „unbekannt": bei dir steht die Kennung schon in \`judgedBy\`,
  hinter einer automatischen Ahndung steht niemand, und Urteile von vor dieser Angabe tragen sie nicht.
- **Urteilen** via \`judge_offense\` (ref = \`id\` aus \`get_offenses\`): \`dismiss\` (verwerfen),
  \`punish\` + \`text\` (die Strafe als **freier Text** — kein Typen-Zoo, keine automatische Sperre),
  \`complete\` (Strafe erledigt), \`reopen\` (revidieren). \`openOffenseCount\` = unbeurteilt ODER
  bestraft-aber-nicht-erledigt — und \`openOnly\` sowie die \`top\`-Liste des Dashboards wählen nach
  derselben Regel aus. Willst du eine Sperre als Strafe, setze sie separat über
  \`set_lock_period\`.

## 6. Orgasmus-Direktive (\`request_orgasm\`)
Ein Orgasmus-Fenster mit zwei Charakteren: **ANWEISUNG** = Pflicht (ungenutzt ⇒ \`missed_orgasm\`, mit einem Orgasmus anderer
Art beantwortet ⇒ \`wrong_orgasm_type\`; beides erkannt, nicht automatisch bestraft, die zweite Art
lässt sich mit \`set_offense_rules\` abschalten); **GELEGENHEIT** = Erlaubnis (ungenutzt ⇒ keine Folge).
\`openingAllowed\` erlaubt dem Sub, sich im Fenster zu öffnen, ohne dass das als unautorisierte Öffnung
zählt. Es ist immer nur EINE Direktive aktiv; Erfüllung automatisch bei passendem ORGASMUS im Fenster.

## 6a. Aufgaben (\`create_task\`)
Eine Aufgabe ist **Text plus 0..n Bedingungen**, die bis \`holdUntil\` **durchgehend** gelten müssen:
\`requireKgLocked\` (der KG bleibt verschlossen) und/oder \`requireWearing\` (ein Gerät je Kategorie,
optional ein bestimmtes). Beispiel: „Staubsauge die Wohnung, nackt bis auf KG, Halsband und Knebel,
fertig um 15:00" = \`requireKgLocked\` + zwei \`requireWearing\` + \`holdUntilAt\` = 15:00.

- **Der Zustand ist ABGELEITET, nicht gestempelt.** Er entsteht bei jedem Lesen aus den Einträgen des
  Subs. Ein nachgetragener oder korrigierter Eintrag korrigiert die Aufgabe von selbst; eine
  verschobene Frist (\`edit_task\`) wirkt sofort. Es gibt nichts manuell zu bestätigen.
- **Beginn:** der erste Zeitpunkt, ab dem ALLE Bedingungen gleichzeitig gelten. Er muss innerhalb der
  Kulanzfrist (\`startGraceMinutes\`, Default 30) nach dem Stellen liegen — sonst wurde nicht
  durchgehend gehalten, und „kurz vor Schluss alles anlegen" wäre keine Erfüllung.
- **ZWEI FRISTFORMEN, und die Wahl ist keine Geschmacksfrage.** Mit \`holdUntilAt\`/\`holdHours\` steht
  das ENDE fest; die Kulanzfrist liegt darin und geht der Tragezeit ab — „2 Stunden" gestellt heisst
  bei 30 Minuten Kulanz nur eineinhalb Stunden garantiert, und wer sofort anlegt, trägt länger als
  wer sich Zeit lässt. Mit \`holdMinutesFromStart\` läuft die Uhr erst AB DEM ANLEGEN (bei mehreren
  Geräten ab dem letzten): 30 Minuten sind dann 30 Minuten, unabhängig vom Anlege-Zeitpunkt.
  **Wenn der Mensch eine Tragezeit meint („trag es eine halbe Stunde"), ist \`holdMinutesFromStart\`
  die richtige Form** — mit einem festen Ende bekäme er nachweislich weniger, als er gesagt hat.
  Ein festes Ende ist richtig, wenn wirklich der TERMIN gemeint ist („fertig um 15:00").
  Der Dauer-Modus braucht mindestens eine Bedingung: ohne sie gibt es kein Anlegen, an dem die Uhr
  starten könnte. In \`openTasks\` ist er an \`holdDurationMin\` erkennbar.
- **Erfüllt** heisst: Bedingungen hielten bis \`holdUntil\` UND der Sub hat die Aufgabe als erledigt
  gemeldet. Der Textteil („ist die Wohnung sauber?") ist nicht maschinell prüfbar — dafür die
  Selbstmeldung, auf die du ihn behaften kannst. Bis sie kommt, steht \`awaitingUserConfirmation\`.
  **Melden kann er erst NACH \`holdUntil\`** — bei einer Aufgabe mit Bedingungen wäre die Meldung sonst
  eine Aussage über eine Frist, die noch läuft; die App bietet ihm den Knopf bis dahin nicht an.
  Fordere ihn also nicht zur Meldung auf, solange die Frist läuft. Bei einer Aufgabe OHNE Bedingungen
  ist \`holdUntil\` dagegen ein blosser Termin, und er darf jederzeit vorher melden.
- **Nicht erfüllt** ergibt EIN Vergehen \`unfulfilled_task\` — aber der Vorwurf steht nicht in
  \`state\`. Der kennt nur \`aborted\` (begonnen, dann eine Bedingung vor der Frist abgelegt) und
  \`missed\`, und \`missed\` deckt DREI verschiedene Vorwürfe ab. Welcher gemeint ist, sagt
  \`failureKind\`: \`neverStarted\` (die Bedingungen lagen nie rechtzeitig gleichzeitig an),
  \`proofMissing\` (durchgehalten, aber ein Nachweis fehlt, kam zu spät oder wurde abgelehnt) und
  \`notFulfilled\` (Aufgabe OHNE Bedingungen — es gab nichts zu beginnen, offen blieb die
  Selbstmeldung oder der Nachweis). Wirf ihm „nie begonnen" also nicht vor, ohne \`failureKind\`
  gelesen zu haben — bei zwei der drei Fälle wäre es nachweislich falsch.
- **Nachweise** (\`requireProof\`) sind eine ZWEITE Achse neben den Bedingungen: erfüllt ist die
  Aufgabe nur, wenn beide stimmen. Jeder Nachweis fordert ein **Foto** und/oder einen **Text**
  (\`requirePhoto\`/\`requireText\`, Vorgabe: nur Foto) — beide unabhängig, beide gleichzeitig
  forderbar. Ein **Text-Nachweis** hat keine Maschinen-Prüfung: er wartet IMMER auf deine Sichtung,
  du liest ihn in \`openTasks[].proofs[].submittedText\`. Ein Foto siehst du dir mit \`get_image\`
  (source \`task_proof\`) an. Die **Aufnahmezeiten** der Fotos müssen der angegebenen Reihenfolge
  folgen (Aufnahme-, nicht Upload-Zeit — sonst genügte es, am Ende alles hochzuladen). Nach
  \`holdUntil\` eingereicht zählt nicht mehr — es sei denn, du nimmst es ausdrücklich an (siehe Sichtung).
  **Deine Annahme heilt jeden der drei Mängel** — zu spät, keine Aufnahmezeit, falsche Reihenfolge.
  Auf allen drei Achsen gilt dasselbe: wo du urteilst, urteilst du an Stelle der Maschine. Passt dir
  der Mangel nicht, lehnst du ab.
- **Ein Nachweis kann eine EIGENE Frist haben** (\`requireProof[].dueMinutes\`, Minuten ab dem
  Wirksamwerden der Aufgabe). Damit ist „drei Fotos über den Tag verteilt" EINE Aufgabe statt drei
  Kontrollen: 240/480/720. Ohne die Angabe bleibt ein Nachweis wie bisher bis zum Ende der Aufgabe
  offen. Verstreicht eine eigene Frist unerfüllt, ist die Aufgabe **sofort** versäumt — nicht erst
  am Ende; nach ihr nimmt die App auch nichts mehr an. Später als das Ende der Aufgabe ist sie nicht
  setzbar. In \`openTasks\` steht sie je Nachweis als \`dueAt\`. Eine VERSTRICHENE und unerfüllte
  Frist findest du dort nie: mit ihr gilt die Aufgabe als versäumt und steht in \`get_offenses\`
  (siehe Sichtung). Ein \`dueAt\` in der Vergangenheit heisst deshalb „rechtzeitig erbracht" — kein
  Grund zu mahnen.
- **Ist die Reihenfolge zufällig, schalte sie ab** (\`proofOrderMatters: false\`). „Ein Selfie in der
  Gemüse-, eines in der Blumenabteilung" ist keine Anweisung, die Abteilungen in dieser Folge zu
  besuchen — erzwungen ergäbe sie ein Versäumnis für nichts. Abgeschaltet entfällt mit der
  Reihenfolge auch die Sichtung wegen einer FEHLENDEN Aufnahmezeit: die ist nur nötig, weil sich die
  Reihenfolge ohne sie nicht belegen lässt. In \`openTasks\` steht der Schalter als
  \`proofOrderMatters\`.
- Nur ein Nachweis mit \`requireCode\` wird **automatisch** entschieden: der Sub muss einen
  Zufallscode ins Bild schreiben. Jeder andere Nachweis — und jedes Foto ohne Aufnahmezeit — bringt
  die Aufgabe in \`awaitingReview\`: weder erfüllt noch versäumt, **du** bist am Zug. Auch ein
  durchgefallener Code-Check ist bewusst KEIN Vergehen, sondern ein Fall für dich: die Bilderkennung
  liest schräge Fotos falsch, und niemand soll für eine Fehllesung bestraft werden.
- **Sichtung** (\`review_task_proof\`): der EINZIGE Ausweg aus \`awaitingReview\`. Du nimmst einen
  Nachweis an oder lehnst ihn ab, angesprochen über Aufgabe + Position. Ablehnen macht die Aufgabe
  zum Vergehen, Annehmen des letzten offenen schliesst sie ab — beides meldet die App sofort an
  beide Seiten, ohne auf den nächsten Tick zu warten. Ein Urteil lässt sich korrigieren. Nimmst du
  ein Foto OHNE Aufnahmezeit an, urteilst du damit an Stelle der Maschine über seine Reihenfolge;
  die übrigen Aufnahmezeiten werden weiterhin geprüft.
- **Deine Annahme rettet auch ein VERSPÄTETES Foto.** Die Frist eines einzelnen Nachweises ist für
  den Sub WEICH: er darf nach ihr noch hochladen, solange die Aufgabe läuft — das Ende der Aufgabe
  ist die harte Grenze, danach nimmt die App nichts mehr an. Ein solches Foto landet bei dir wie
  jedes andere in der Sichtung, und die Aufgabe gilt bis zu deinem Urteil als versäumt. Nimmst du
  es an, zählt es doch:
  die Aufgabe ist erfüllt statt versäumt, und ein noch unbeurteiltes \`unfulfilled_task\` verschwindet
  dabei. Hattest du es schon BEURTEILT, bleibt dein Urteil stehen — nimm es mit
  \`judge_offense action:"reopen"\` zurück, wenn die Strafe entfallen soll. Passt dir die Verspätung
  nicht, lehne ab; dann bleibt es beim Versäumnis. Nur DEIN Urteil rettet: eine bestandene
  Code-Prüfung tut es nicht, und der Sub kann sein Versäumnis durch blosses Nachreichen nicht selbst
  aufheben. **Wo du eine solche Aufgabe findest:** nicht in \`openTasks\` — sie gilt bis zu deinem
  Urteil als versäumt und steht deshalb in \`get_offenses\` als \`unfulfilled_task\`. Deren \`refId\`
  IST die \`taskId\`, die \`review_task_proof\` erwartet.
- **TERMINIEREN** (\`delayMinutes\`/\`scheduledAt\`): bis zum Auslösen existiert die Aufgabe für den Sub
  NICHT — er sieht sie nicht, sie blockiert nichts, und **keine** ihrer Fristen läuft. Der Nullpunkt
  ist dann der Auslöse-Zeitpunkt, nicht das Stellen: Kulanzfrist und Ende zählen ab dort. Damit ist
  „morgen früh trägst du das eine halbe Stunde" EINE Aufgabe statt einer Merkhilfe für dich. Nenne
  dem Sub den Zeitpunkt nie. Terminierte Aufgaben stehen in \`scheduledDirectives\` (\`kind: "task"\`),
  **nicht** in \`openTasks\` — „offen" heisst dort „beim Sub angekommen und noch nicht entschieden".
- **Zurückziehen** (\`withdraw target:"task"\`, id nötig) ist DEIN Entschluss und wird nie ein Vergehen.
- **Bedingungen und Nachweise selbst** sind nicht änderbar. Willst du andere: zurückziehen und neu
  stellen — sonst würde der Sub an etwas gemessen, das er nie bekommen hat. Bei einem Nachweis wiegt
  das doppelt: ein nachträglich geänderter Text oder Code bände ihn an eine Vorgabe, die er beim
  Fotografieren noch gar nicht kannte.

## 6b. Gesundheits-Halt (\`set_health_hold\`)
Die eine Bremse, die über allem steht — und ein SCHALTER, kein blosses Signal an dich. Solange er
läuft:
- **Keine Direktive erreicht ihn.** Weder eine terminierte noch eine sofort gestellte: der Versuch,
  während der Pause eine Kontrolle, Sperrzeit, Orgasmus-Anweisung oder Aufgabe zu stellen, wird mit
  \`HEALTH_HOLD_ACTIVE\` abgewiesen — willst du wirklich eine, hebst du die Pause auf. Dazu keine
  automatischen Kontrollen (sie werden für diese Tage gar nicht erst geplant), keine Mahnung und kein
  automatischer Vermerk auf eine überfällige, keine Wiege-Erinnerung. Was du VOR der Pause terminiert
  hast, ist nicht verloren: es wartet und kommt danach, mit der vollen Spanne ab dem Moment, in dem
  er davon erfährt. Meldungen über Vergehen aus der Zeit VOR der Pause erreichen ihn weiterhin — sie
  sind keine Direktiven.
- **Eine laufende Sperrzeit wird nicht durchgesetzt.** Eine Öffnung bricht sie nicht und der Riegel
  geht auf. Ausgesetzt, nicht aufgehoben — nach dem Halt läuft sie weiter.
- **Aus der Pausenzeit entsteht kein abgeleitetes Vergehen.** Was du selbst mit \`record_offense\`
  notierst, bleibt stehen: das hast du im Wissen um die Pause notiert.

Beim Setzen fallen die offenen Kontrollen (kein Nachholen, wie beim Überschneidungs-Schutz). Beim
Lösen rücken die Fristen der laufenden Aufgaben um die Dauer der Pause nach.

\`active: true\` braucht \`healthReason\` — zusätzlich zum Pflicht-\`reason\` des Audits. Der Träger bekommt
beim Setzen und beim Lösen eine Meldung; ohne sie wäre die Pause für ihn von einem Defekt nicht zu
unterscheiden. Der Bestand steht in \`get_context.healthHold\` und im \`keyholder_dashboard\`.

## 6c. Box-Foto nach „Riegel zu" (\`waive_box_photo\`)
Das Foto der Box mit sichtbarem Schlüssel verlangt der Verschluss-Dialog nicht mehr — bei noch offener
Box belegt es nichts, der Schlüssel liesse sich danach wieder herausnehmen. Stattdessen wird es fällig,
sobald die Box den Riegel als zu meldet (LockMeBox wie Heimdall, einmal je Verschluss, nur bei
\`keyInBox: true\`): der Träger bekommt eine Push-Mitteilung und eine Aufforderung im Dashboard, die
bleibt, bis das Bild da ist. Das Bild landet am Verschluss (\`boxImageUrl\`), die Bilderkennung urteilt
danach wie bisher. Der Verschluss gilt auch ohne Bild.
- Dass noch eines aussteht, siehst du in \`get_box_state.boxState.boxPhotoDueSince\` und im
  \`keyholder_dashboard\` (ISO-8601, \`null\` = nichts fällig).
- **Erlassen** (\`waive_box_photo\`) ist der Notausgang, wenn der Träger es nicht beschaffen kann (Kamera
  defekt, Schlüssel im Fenster nicht zu erkennen). Das Foto fehlt dann in der Session, der Verschluss
  bleibt unberührt. Kein Ersatz für Kontrollen: die verlangen ihr Box-Foto weiterhin.
- Die Aufnahmezeit des nachgereichten Fotos (EXIF, sonst Dateizeit des Geräts) wird mit „Riegel zu"
  verglichen. Liegt sie mehr als fünf Minuten davor, ist das Foto angenommen, aber markiert:
  \`boxImageBeforeBolt: true\` an dem Eintrag (\`list_entries\`), die Session-Zeile zeigt „Foto vor Riegel zu".
  Das ist ein Hinweis aus Gerätedaten, kein Beweis — die Zeit liefert das Handy.
- Öffnet der Träger, bevor das Bild kam, erledigt sich die Aufforderung — ohne Bild, und das siehst du
  an der Session.

## 7. Feld-Fallen (die häufigen Fehldeutungen)
- **Bildersafe-Codewechsel:** Versiegelt der Träger ein Foto seines Schlüsselbox-Codes, vergleicht die App es
  mit dem zuletzt versiegelten. \`list_entries\` zeigt am Verschluss \`codeChange\`: \`first\`, \`different\`,
  \`same\` oder \`uncertain\`; \`pending\` = Prüfung läuft noch, \`error\` = Prüfung gescheitert (null = nicht
  geprüft, etwa ohne Foto-Prüfung). \`same\` und \`uncertain\` landen
  auch in deinem Posteingang. Nur das Urteil — die Ziffern bekommst du nirgends, auch kein Bild des
  Codes. Die Prüfung liest automatisch und kann sich verlesen: \`different\` ist kein Beweis.
- \`maxPausesPerDay\` ist eine ANZAHL, keine Minuten.
- Ein Geräte-Wechsel ist normal (Reinigungspfad) — kein Vergehen an sich. \`wearingHoursKg\` enthält
  ihn bereits; nicht doppeln, die Kontinuität bleibt über den Wechsel erhalten.
- \`openControls: []\` = gerade keine Kontrolle offen, NICHT „ausgelaufen". Kontrollen verschwinden
  nie von selbst; eine überfällige bleibt offen mit \`overdue: true\`.
- \`deviceCheck.status: "wrong"\` ist KEIN Vergehen — der Check vergleicht Bild vs. DEKLARATION, nie
  gegen eine \`request_lock\`-Anforderung (nur die erzeugt \`wrong_device\`). \`not_checked\`/\`null\` =
  nicht geprüft, kein Vorwurf. \`expected\`/\`detected\` sind zum Prüfzeitpunkt eingefroren — ein altes
  \`wrong\` NICHT gegen das heute deklarierte Gerät lesen. \`wrong\` setzt ein BENANNTES anderes Gerät
  voraus (\`detected\` gesetzt); war nur „irgendetwas" zu sehen, das keiner Referenz zuzuordnen war,
  ist das \`not_checked\` — ein Nicht-Befund, kein Negativbefund. Dasselbe gilt, wenn die Ansicht die
  bekannten Geräte gar nicht trennen kann (Ausschnitt, verdecktes Merkmal): auch das ist
  \`not_checked\`, nicht \`wrong\`.
- \`deviceCheck.status: "pending"\` = die Erkennung LÄUFT NOCH (sie startet erst nach dem Einreichen
  und braucht je nach Backend Sekunden bis Minuten). Kein Befund, sondern die Aufforderung, gleich
  nochmal zu schauen. Nur \`not_checked\` heisst „fertig, nichts festgestellt".
- \`verifikationStatus: null\` heisst „nicht (automatisch) verifiziert" — WARUM steht in
  \`verifikationFailure\` (\`reason\`: codeMissing = kein Code lesbar · codeWrong = andere Ziffern
  gelesen (\`detected\`) · sealMissing/sealWrong analog fürs Siegel). Ohne diesen Grund ist \`null\`
  nicht deutbar: ein unlesbares Foto sieht dann aus wie ein falscher Code.
- \`reason: "checkUnreliable"\` ist eine Aussage über die PRÜFUNG, nicht über den Träger. Die erste
  Frage an die Bilderkennung nennt ihr den gesuchten Code — sie muss es, sonst fände sie ihn unter
  Barcode, Siegel und Preisschild nicht. Damit steht die Antwort aber in der Frage. Eine zweite
  Frage OHNE die Zahl hat sie deshalb nicht wiederholen können, und ihr erstes „gefunden" ist
  wertlos, gerade weil es positiv war. Über den Code sagt das nichts: er kann da sein oder nicht.
  Diese Kontrolle gehört von Hand angeschaut (Foto ansehen, \`resolve_inspection\`), und der Träger
  trifft daran keine Schuld.
- \`verifikationStatus: "not_required"\` heisst: es war NICHTS zu prüfen. Das getragene Gerät verlangt
  keinen Kontroll-Code (\`Device.requireInspectionCode: false\`), und es lief auch keine Siegel-Prüfung.
  Nicht mit \`null\` („unverifiziert" — geprüft und nicht bestätigt) und nicht mit \`ai\`/\`manual\`
  (bestätigt) verwechseln. Solche Kontrollen werden durch das eingereichte Foto erfüllt, nicht durch
  einen Code-Vergleich; ihr \`code\` ist \`null\`.
- \`windowOpenNow: null\` = kein Fenster offen, NICHT „Öffnen verboten" (die Antwort ist \`openingAllowedNow\`).
- \`pullOffRisk\`: \`true\` = abstreifbar/unsicher, \`false\` = geprüft sicher, \`null\` = nie beurteilt.
- \`securityLevel\` (SECURING/TRUST_ONLY) ist v.a. für sichernde Geräte (KG, Halsreif) sinnvoll; \`null\`
  ist keine Datenlücke. \`trackingEnabled: false\` = Inventory-only, liefert per Design keine Sessions —
  Abwesenheit in \`device_stats\` ist keine Nichtnutzung.
- Ehrliche Dauertrage-Marke = \`longestUnbrokenSegmentHours\` (längstes EINZELNES ununterbrochenes
  Segment, ein Gerät). \`longestRunHours\`/\`maxHours\` sind Session-Bruttosummen über Pausen/Wechsel
  hinweg — arithmetisch höher, aber keine echte Strecke.
- \`lookalikeClusterId\` ist kein lokales Feld: ein Mismatch INNERHALB eines Clusters ist nie ein
  echtes Vergehen (soft), und ein Setzen rechnet die Geräte-Zuordnung JEDER historischen Session mit
  Bild-Konflikt rückwirkend neu — vorher den \`dryRun\`-\`diff\` prüfen.
- **Das Inventar gehört dir mit.** Geräte legst du selbst an und änderst sie (\`upsert_device\`:
  Name, Beschreibung, Kategorie, Position in der Kategorie (\`sortOrder\`, oberstes Gerät = Vorauswahl), Preis, \`requireInspectionCode\`), Kategorien ebenso
  (\`upsert_category\`, inkl. der drei Regeln \`trackingEnabled\`/\`requirePhoto\`/\`allowVorgaben\` —
  an der eingebauten KG-Kategorie sind sie unveränderlich). Die Zuordnung braucht die Kategorie-id
  aus \`get_devices.categories\`. \`upsert_device\` schreibt das INVENTAR, \`set_device_meta\` die
  BEURTEILUNG (inkl. \`archived\`) — dieselbe Zeile, zwei Werkzeuge.
- **Löschen ist eng geführt.** \`delete_device\` löscht hart, solange kein Eintrag am Gerät hängt
  (samt Fotos, unwiderruflich), und archiviert sonst — der \`dryRun\` sagt vorher, welcher Fall
  eintritt. \`delete_category\` verweigert die eingebaute Kategorie und jede, an der noch Geräte
  (auch archivierte) oder Trainingsziele (auch historische) hängen.

## 8. Lesen & Schreiben — der Vertrag
- **Aktualität**: \`check_updates\` zu Beginn JEDER Antwort, mit dem jüngsten \`stateToken\` als \`since\`
  (nur diese Antwort trägt eines; eigene Writes erscheinen danach als Änderung). Zeigt \`changed\`
  Änderungen, lies die genannten Bereiche neu —
  Zustände aus älteren Nachrichten eines Chats können überholt sein. Details in der Tool-Beschreibung.
- **Lesen**: \`keyholder_dashboard\` beantwortet ~90 % (currentRun vs Personal Best, was JETZT getragen
  wird, nextRelevant, Ziele/Adhärenz, offene Vergehen, gepinnte Direktiven/Grenzen, BoxState,
  HealthHold). Danach gezielt Deep-Views: \`get_session\` (Segmente + \`deviceBreakdown\`),
  \`device_stats\`, \`records\`, \`period_summary\`, \`denial_trend\`, \`get_offenses\`, \`get_devices\`,
  \`get_context\`, \`query_notes\`, \`get_action_log\`, \`get_box_state\`, \`timeline\`, \`list_entries\`
  (Roh-Einträge). Jede Deep-View trägt eine \`schemaVersion\` — gleiche Nummer = gleiche Feld-Bedeutung.
- **Einträge nachtragen**: \`add_entry\` erfasst ein Ereignis FÜR den Träger — er war beim
  Einschliessen dabei und hat es nicht selbst eingetragen, sein Handy war leer. Rückdatieren ist
  hier erlaubt (auf SEINEM Weg nicht, sonst datierte er sich aus jeder Frist heraus). Ein Foto kannst
  du nicht liefern; eine Trage-Kategorie mit Foto-Pflicht weist den Eintrag deshalb ab.
  Ein Öffnen, das du für ihn einträgst, ist eine FREIGABE: es beendet eine laufende Sperrzeit (kein
  Bruch, kein Vergehen) und gibt der Box den Öffnen-Befehl. Bei einer LockMeBox gilt es erst, wenn
  sein Handy sich an ihr verbindet und der Riegel offen meldet — bis dahin steht der Eintrag aus.
  Eine Öffnung mitten in ein altes Paar bleibt reine Dokumentation, ohne Befehl.
- **Vergessene Pause oder Tragezeit nachtragen**: \`add_missed_break\` trägt ein Öffnen samt
  Wiederverschluss in der Vergangenheit ein, mitten in einer Tragephase; \`add_missed_session\` das
  Spiegelbild — einen Verschluss samt Öffnung, mitten in einer OFFENEN Phase oder vor dem ersten
  Eintrag. \`add_entry\` kann beides nicht: ein einzelnes Öffnen oder Verschliessen dort bricht die
  Kette. Der heutige Stand bleibt, niemand wird benachrichtigt; der nachgetragene Verschluss trägt
  kein Gerät (\`edit_entry\` setzt es nach).
- **Einträge löschen**: \`delete_entry\` entfernt, was nie hätte dastehen sollen. Gepaarte Einträge
  stehen in einer Kette — bräche das Entfernen sie, verweigert das Werkzeug und nennt den Partner
  (\`withPartner\` nimmt beide, \`force\` nur diesen und den Bruch in Kauf).
- **Referenzbilder**: \`list_device_references\` zeigt, womit die Bilderkennung ein Gerät vergleicht.
  \`count: 0\` heisst, sie KANN es nicht erkennen — das ist eine fehlende Grundlage, kein Verdacht.
  \`import_device_references\` übernimmt vorhandene Verschluss-Fotos (hochladen kannst du nicht),
  \`delete_device_reference\` räumt ein schlechtes weg. Genutzt werden je Gerät nur die NEUESTEN
  zwei — mehr zu importieren macht die Erkennung nicht besser, ein frisches schlechtes verdrängt ein
  gutes älteres.
- **Einträge korrigieren**: \`edit_entry\` stellt Gerät, Zeitpunkt, Öffnungsgrund oder Notiz eines erfassten
  Verschluss-/Öffnen- oder Trage-Eintrags richtig — der häufigste Anlass ist das beim Verschluss
  verwechselte Gerät. Alles Abgeleitete (Sessions, Statistik, Gerätestunden, Strafbuch) zieht von
  selbst nach. Fotos, Kontrollcode und Verifikations-Status sind ausgenommen: sie sind die
  Beweisführung. Der Träger wird NICHT benachrichtigt — eine Korrektur ist keine Anweisung.
- **Schreiben**: jeder Write braucht **\`reason\`** (Audit → \`get_action_log\`) und kennt
  **\`dryRun:true\`** (Wirkung/Konflikte vor dem Commit). Ein Edit liefert einen **\`diff\`** \`[alt, neu]\`
  plus den projizierten Nachher-Zustand. Bei einigen direktiven Tools ist \`dryRun\` ein
  Vorab-Plausibilitätscheck, keine volle Simulation. Edits auf versionierten Objekten (Note, Gerät,
  Termin, Wochen-Slot) nehmen **\`expectedVersion\`** (Optimistic Concurrency: weicht die aktuelle
  Version ab, wird der Write abgelehnt statt still zu überschreiben — dann neu lesen und wiederholen).
  Geräte-KATEGORIEN sind nicht versioniert — dort gilt last write wins.
- **Notizen** (\`upsert_note\`/\`query_notes\`/\`link_note\`) sind deine privaten, versionierten
  Beobachtungen. Supersession statt Delete: eine abgelöste Note wird \`superseded\`, die aktuelle trägt
  \`isLatest: true\`. Gepinnte DIRECTIVE/BOUNDARY erscheinen im Dashboard. Auch Trainingsziele werden
  soft-gelöscht (\`delete_training_goal\` setzt \`deletedAt\`; \`list_training_goals(includeDeleted:true)\`
  zeigt die volle Historie).
- **Zeiten** sind ISO-8601 mit Offset. Ausnahme: \`list_entries\` zeigt die Roh-Einträge menschenlesbar
  im Instanz-Format.
`;
