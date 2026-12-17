# Verifica dei parametri paghe Italia 2026

**Stato:** approvazione del consulente del lavoro **comunicata a voce da Enea Muja (titolare) il 17 dicembre 2026**.
Non c'è ancora una firma scritta del consulente: nome e firma vanno aggiunti quando disponibili
(campi "Parameters verified by" e "Verification date" in *Italy Payroll Settings*).

## Documenti consegnati al consulente
- *Controllo dei parametri paghe Italia 2026* (tabella: valore impostato, fonti, esito).
- *Cedolini di prova 2026* (RAL 14.000, 22.000, 38.000 e 60.000 €, 13 mensilità; addizionali escluse).

## Valori in uso (invariati dopo l'approvazione)
Tutti i parametri preimpostati in `italy_payroll_settings.json` (anno 2026), compresi:
- detrazione fascia 15.000–28.000 €: base 1.910 € + 45 € × (28.000 − R)/13.000;
- quota aggiuntiva INPS lavoratore: 0 % (nessuna soglia di "prima fascia pensionabile" modellata);
- contributi azienda diversi da INPS IVS e INAIL: 0 % (da impostare per ogni cliente, secondo settore e CCNL).

## Punti che le fonti online non chiarivano e che l'approvazione "a tutto" non documenta
1. Detrazione 15.000–28.000 €: 45 € (valore in uso, curva continua) oppure 1.190 € (cifra riportata da alcune fonti divulgative).
   Sul caso di prova RAL 22.000 € la differenza è di circa 706 € netti all'anno per dipendente.
2. Base di calcolo del bonus cuneo: lordo o netto INPS.
3. Quota aggiuntiva INPS sopra la prima fascia pensionabile: non calcolata.

Se il consulente ha deciso diversamente su uno di questi punti, aggiornare i parametri e rifare i quattro cedolini di prova.

## Registrazione nel sistema
Il 17 dicembre 2026 sono stati compilati nel sito di HR (Italy Payroll Settings): `verified_by` = "Consulente del lavoro (approvazione comunicata dal titolare, E. Muja)" e `verified_on` = 2026-12-17.
Nome e firma scritta del consulente vanno aggiunti appena disponibili.
