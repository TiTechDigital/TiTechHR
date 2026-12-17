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

## Riscontro su fonti ufficiali (17 dicembre 2026)
- **Art. 12 TUIR** (testo dell'Agenzia delle Entrate): coniuge (800 − 110 × R/15.000; 690; 690 × (80.000 − R)/40.000; maggiorazioni 10/20/30/20/10 € tra 29.000 e 35.200 €),
  figli (950 € × (95.000 − R)/95.000, con 95.000 aumentato "per tutti" di 15.000 € per ogni figlio dopo il primo), altri familiari (750 € × (80.000 − R)/80.000).
  Il PDF dell'Agenzia è la versione "in vigore dal 1/1/2013": per i figli vale in più il limite di età della circolare 4/E 2025 (da 21 a meno di 30 anni, o oltre con disabilità).
- **Circolare AdE 4/E del 16 maggio 2025** (legge di bilancio 2025): trattamento integrativo con margine di 75 € e regola della fascia 15.000–28.000 €.
- **INPS (notizia di febbraio 2026)**: massimale 122.295 € e aliquota aggiuntiva dell'1 % oltre 56.224 € annui (4.685 € mensili).
- **Finanze / INPS**: acconto di addizionale comunale = 30 % dell'addizionale calcolata con l'aliquota dell'anno precedente sul reddito imponibile dell'anno precedente.
- **Ancora da confermare con il consulente**: detrazione 15.000–28.000 € (45 € oppure 1.190 €), base del bonus cuneo, schema dell'acconto per i dipendenti.

## Messa in produzione (17 dicembre 2026)
- Build `202612171734` in produzione sul server HR; migrazione eseguita; componenti *Straordinario*, *Trasferta esente*, *Trattamento integrativo* creati.
- La migrazione NON aveva creato i campi personalizzati (Employee, Salary Slip, Company): creati a mano con `make_custom_fields()`. Dal commit successivo
  `after_migrate` li crea da solo. La prova su dati reali (calcolo senza scrivere) lo aveva scoperto.
- Impostazioni attive: quota INPS aggiuntiva (56.224 €, 1 %), trattamento integrativo (margine 75 €), detrazioni per familiari. Acconto comunale: spento.
- Prova di calcolo sul sito: RAL 14.000 € → trattamento integrativo 100 €/mese; RAL 22.000 € → 0; RAL 60.000 € → nessun bonus.

## Prova da dipendente su dati reali (17 dicembre 2026)
Utente demo con accesso temporaneo: 33 prove, tutte riuscite tranne una accettata (l'azienda è leggibile dai dipendenti per progetto di ERPNext: nome, partita IVA
e nome del conto predefinito, nessun IBAN). Trovati e corretti due difetti:
1. L'azienda non aveva le festività assegnate: senza, nessuno poteva chiedere ferie. Create le assegnazioni 2026-2028; ora le crea il setup Italia.
2. `get_employee_email` restituiva lo user id (un codice) invece dell'email: la richiesta di ferie non si salvava. Ora traduce l'utente nel suo indirizzo.
Prova di scrittura: ferie (propria creata, a nome altrui negata, oltre il saldo e sovrapposte rifiutate, auto-approvazione ignorata), timbrature entrata/uscita, richiesta di regolarizzazione.
Dopo la prova tutti i dati di prova sono stati cancellati e i conteggi sono tornati identici.
