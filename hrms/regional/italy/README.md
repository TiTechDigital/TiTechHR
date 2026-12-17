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

## Novità del 17 dicembre 2026 (da far confermare dal consulente prima dell'uso)
Tutte le regole sono in *Italy Payroll Settings*; quelle con un dubbio di interpretazione sono **spente di serie** (interruttore "Check").
- **Quota INPS aggiuntiva** (1 % oltre la prima fascia pensionabile, soglia 2026 = 56.224 €): **accesa**, cumulata sull'anno con
  conguaglio a dicembre. Soglia e aliquota sono parametri.
- **Trattamento integrativo** (1.200 €): interruttore `ti_enabled`, **spento**. Fino a 15.000 € se l'imposta lorda supera la
  detrazione per lavoro dipendente; da 15.000 a 28.000 € per la differenza (max 1.200 €) se le altre detrazioni superano l'imposta lorda.
- **Detrazioni per familiari** (coniuge, figli di 21 anni o più, altri familiari): interruttore `fam_enabled`, **spento**. Campi sul
  dipendente; l'importo manuale "Altre detrazioni annue" continua a funzionare.
- **Acconto di addizionale comunale** (30 %, marzo-novembre, 9 rate): interruttore `acconto_comunale_enabled`, **spento**. Richiede
  le due aliquote separate sul dipendente (regionale e comunale); se c'è solo la somma, resta il comportamento di prima.
- **INAIL, altri contributi e INPS azienda per cliente**: campi sull'*azienda*; se compilati valgono al posto di quelli generali.
- **Straordinari**: componente *Straordinario* (tassato all'aliquota marginale, fuori dalla base della 13ª/14ª); l'importo (ore × paga oraria × maggiorazione)
  si inserisce con un *Additional Salary* perché dipende dal CCNL.
- **Trasferte esenti**: componente *Trasferta esente*: solo nel netto, fuori da INPS e IRPEF. Il limite di esenzione lo controlla chi inserisce l'importo.

## Cosa NON fa
Malattia, infortunio e maternità (integrazioni e indennità dipendono dal CCNL: si gestiscono con voci manuali e giorni di assenza non retribuiti),
calcolo automatico degli straordinari (ore × maggiorazione), limiti di esenzione delle trasferte, CCNL e livelli, massimale contributivo (solo un avviso).
L'assegno unico non passa dalla busta paga (lo paga l'INPS alla famiglia). **Non produce** LUL, UniEmens, F24, CU, modello 770:
sono invii ufficiali che richiedono software certificato; il consulente li produce a partire dai cedolini.

## Test
`test_engine.py` verifica il motore (funzioni pure, 21 test, compresa la simulazione di un anno intero). Comando: copiare `engine.py` e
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
