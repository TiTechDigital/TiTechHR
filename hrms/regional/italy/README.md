# Paghe Italia (TiTech HR)

Calcolo del **cedolino mensile** per i dipendenti italiani, agganciato alla busta paga di TiTech HR
(`apply_regional_deductions` / `apply_regional_employer_contributions`, attivi quando il paese è Italia).

## Cosa calcola
- Retribuzione lorda dalla struttura salariale; **tredicesima** (dicembre) e **quattordicesima** (giugno)
  secondo le mensilità del dipendente (12/13/14), con i ratei per chi è assunto in corso d'anno.
- **INPS a carico del lavoratore**, **IRPEF** con scaglioni, **detrazione per lavoro dipendente**,
  **ulteriore detrazione e somma esente del taglio del cuneo**, ritenuta mensile sull'imponibile annualizzato
  e **conguaglio a dicembre** (o alla cessazione) sull'imponibile annuo effettivo.
- **Addizionali regionale e comunale**: saldo calcolato a dicembre, trattenuto in 11 rate gen–nov dell'anno dopo.
- Righe informative a carico azienda: **INPS azienda**, altri contributi, **INAIL**, **TFR** (accantonamento).

## Parametri
Tutti i valori (aliquote, scaglioni, soglie) stanno nel documento **Italy Payroll Settings** e si aggiornano ogni anno.
I valori preimpostati sono quelli 2026 noti allo sviluppo e **devono essere verificati e firmati dal consulente del
lavoro** prima di emettere cedolini veri: in particolare la maggiorazione della detrazione nella fascia 15.000–28.000 €
(le fonti consultate non concordano), i contributi a carico azienda (dipendono da settore e CCNL) e l'INAIL.

## Novità del 17 dicembre 2026
Le regole stanno in *Italy Payroll Settings* e sono state riscontrate su fonti ufficiali (vedi `VERIFICA_2026.md`).
- **Quota INPS aggiuntiva** (1 % oltre 56.224 € annui, cioè 4.685 € al mese): **accesa**. Cumulata sull'anno, con conguaglio a dicembre.
  Fonte: notizia INPS di febbraio 2026 sui limiti 2026.
- **Trattamento integrativo** (1.200 €, rapportato ai giorni): **acceso** (`ti_enabled`). Fino a 15.000 € se l'imposta lorda supera la detrazione
  per lavoro dipendente diminuita di 75 €; da 15.000 a 28.000 € per la differenza (max 1.200 €) se la somma delle detrazioni supera l'imposta lorda.
  Fonti: d.l. 3/2020 art. 1, l. 207/2024 art. 1 c. 3, circolare AdE 4/E del 16/05/2025. Se alla fine dell'anno non spetta, si recupera tutto nel
  conguaglio (la legge consente il recupero in otto rate oltre i 60 €: non implementato).
- **Detrazioni per familiari** (art. 12 TUIR): **accese** (`fam_enabled`). Coniuge, figli da 21 a meno di 30 anni (o oltre con disabilità), altri familiari.
  Campi sul dipendente, comprese le quote (figli 50 % di legge, altri familiari pro quota). Non gestite: maggiorazioni per figli con disabilità,
  sotto i 3 anni, oltre tre figli, comma 1-bis. L'importo manuale "Altre detrazioni annue" continua a funzionare.
- **Acconto di addizionale comunale** (30 %, aliquota e reddito dell'anno precedente, 9 rate da marzo): interruttore `acconto_comunale_enabled`,
  **spento**: la fonte consultata conferma il meccanismo per le pensioni, non lo schema per i dipendenti. Richiede aliquote regionale e comunale
  separate sul dipendente, più l'aliquota comunale dell'anno precedente.
- **INAIL, altri contributi e INPS azienda per cliente**: campi sull'*azienda*; se compilati valgono al posto di quelli generali.
- **Straordinari**: componente *Straordinario* (tassato all'aliquota marginale, fuori dalla base della 13ª/14ª); l'importo si inserisce con un *Additional Salary*.
- **Trasferte esenti**: componente *Trasferta esente*: solo nel netto, fuori da INPS e IRPEF.

## Cosa NON fa
Malattia, infortunio e maternità (integrazioni e indennità dipendono dal CCNL: si gestiscono con voci manuali e giorni di assenza non retribuiti),
calcolo automatico degli straordinari (ore × maggiorazione), limiti di esenzione delle trasferte, CCNL e livelli, massimale contributivo (solo un avviso).
L'assegno unico non passa dalla busta paga (lo paga l'INPS alla famiglia). **Non produce** LUL, UniEmens, F24, CU, modello 770:
sono invii ufficiali che richiedono software certificato; il consulente li produce a partire dai cedolini.

## Test
`test_engine.py` verifica il motore (funzioni pure, 24 test, compresa la simulazione di un anno intero). Comando: copiare `engine.py` e
`test_engine.py` in una cartella vuota e lanciare `pytest`. `test_slip.py` prova il collegamento con la busta paga usando un finto Frappe
(copiare `engine.py`, `slip.py` e `test_slip.py` nella stessa cartella). La busta paga completa è stata provata su un sito di prova con tre
dipendenti e dodici mesi: il totale IRPEF trattenuto coincide con l'imposta annua effettiva.

## Piano e limiti
Il documento **TiTech HR License** controlla il piano: *Free* (fino a 5 dipendenti attivi, limite modificabile) oppure
*Paid* (nessun limite, si fattura per dipendente attivo). Al raggiungimento del limite il programma blocca l'inserimento
di un nuovo dipendente attivo con un messaggio che rimanda a TiTech Digital. Il server di TiTech Digital è impostato su *Paid*.

## Lingue
Le stringhe del modulo paghe Italia (parametri, campi, riepilogo) sono tradotte in italiano (`locale/it.po`) e in albanese
(`locale/sq.po`, **da far rivedere a un madrelingua**). Il resto dell'interfaccia HRMS è in inglese: la traduzione italiana
completa dell'app non è stata fatta. Dopo il deploy si compilano con `bench compile-po-to-mo --app hrms --locale it` (e `sq`);
gli script `deploy/deploy.sh` e `deploy/rebuild_on_server.sh` lo fanno da soli.

## Ferie, permessi e festività
Alla creazione di un'azienda italiana si caricano i tipi di assenza (Ferie, Permessi ROL, Malattia, congedi, Legge 104,
permesso non retribuito) e le festività nazionali 2026–2028 (liste "Festività Italia"). Giorni e ore annui dipendono dal CCNL:
si assegnano con una Leave Policy o per dipendente. Il patrono locale non è incluso.

## Stampe e riepilogo
Formato di stampa **Cedolino Italia** (HTML/PDF) sulla busta paga e report **Italy Payroll Summary** (esportabile in CSV/Excel)
con lordo, INPS, imponibile, IRPEF, bonus cuneo, addizionali, netto e costi a carico azienda per il consulente.
