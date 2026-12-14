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

## Cosa NON fa
Trattamento integrativo, detrazioni per familiari a carico (si inseriscono come importo annuo sul dipendente),
acconti di addizionale comunale, massimale contributivo (segnala solo un avviso), malattia, infortunio, maternità,
assegno unico, CCNL e livelli, straordinari, trasferte. **Non produce** LUL, UniEmens, F24, CU, modello 770:
il consulente del lavoro li produce a partire dai cedolini.

## Test
`test_engine.py` verifica il motore (funzioni pure). Comando: copiare `engine.py` e `test_engine.py` in una
cartella vuota e lanciare `pytest`. La busta paga completa è stata provata su un sito di prova con tre
dipendenti e dodici mesi: il totale IRPEF trattenuto coincide con l'imposta annua effettiva.
