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

## Verifica approfondita su fonti ufficiali (18 dicembre 2026)
Testo letto: circolare Agenzia delle Entrate **4/E del 16 maggio 2025** (PDF dell'Agenzia).
1. **Detrazione 15.000–28.000 €: risolto.** La tabella della circolare dà `1.910 + 1.190 × [(28.000 − reddito)/(28.000 − 15.000)]`. Il valore 45 € era sbagliato
   (fonte secondaria). Impostato 1.190. Effetto: per RAL 22.000 € la detrazione sale di circa 706 € l'anno rispetto al valore precedente.
2. **Base del bonus: risolto.** La legge (l. 207/2024 art. 1 c. 4) applica la percentuale al "reddito di lavoro dipendente"; per il sostituto è l'imponibile
   fiscale (al netto dell'INPS del lavoratore). La percentuale si sceglie sul reddito annualizzato. Il bonus spetta se il reddito complessivo non supera 20.000 €;
   nel conguaglio si verifica e, se non spetta, si recupera (oltre 60 € in 10 rate). Implementato.
3. **Acconto comunale per i dipendenti:** resta spento. È un'applicazione legittima del sostituto (30 % sull'imponibile dell'anno precedente, aliquota dell'anno
   precedente), ma richiede i dati dell'anno precedente per ogni dipendente; si accende per cliente quando il consulente conferma di volerlo.
4. **Recupero rate:** la circolare dice **10 rate** (non 8) oltre 60 €: implementato.
5. **Trasferte (art. 51 c. 5 TUIR):** 46,48 € Italia, 77,47 € estero; riduzione di un terzo con vitto o alloggio, di due terzi con entrambi (la fonte secondaria
   riportava 61,65 € per l'estero ridotto: è un refuso, un terzo in meno di 77,47 € è 51,65 €). Importi nei parametri.
6. **Malattia:** INPS 50 % dal 4° al 20° giorno, 66,66 % dal 21° al 180° (pagine INPS). **Maternità:** 80 % (D.Lgs. 151/2001 art. 22). **Infortunio** (pagina INAIL):
   60 % fino al 90° giorno, 75 % dal 91°, dal 4° giorno dopo l'infortunio; l'azienda paga il giorno dell'infortunio al 100 % e i 3 successivi al 60 %.
   Le integrazioni del CCNL non si conoscono: parametri a 0.
7. **Maggiorazione di 65 € (reddito 25.000–35.000 €):** presente in tutte le fonti secondarie, assente dalla tabella della circolare (che è uno schema): mantenuta.
   Da confermare dal consulente insieme al resto.

Cosa resta al consulente: nome e firma dell'approvazione, CCNL del cliente (divisore orario, maggiorazione straordinari, integrazioni di malattia/maternità/infortunio),
settore e voce INAIL, decisione sull'acconto comunale.

## Secondo giro (18 dicembre 2026): fonti e decisioni
- **Acconto comunale per i dipendenti**: confermato dal Dipartimento Finanze (30 % dell'imposta con l'aliquota comunale dell'anno precedente sul reddito dell'anno precedente)
  e da NoiPA (addizionali trattenute da marzo a novembre). Acceso. Il riferimento esatto al comma dell'art. 1 d.lgs. 360/1998 non è comparso nelle fonti: da citare dal testo su Normattiva.
- **Retribuzione media giornaliera**: impiegati mensile / 30 (INPS circ. 94/2009 e 55/2024). Operai: 26 convenzionale (circ. INPS 30/2010, che riguarda il part-time):
  non automatizzato, perché le giornate indennizzabili degli operai (domeniche e festivi) cambiano il calcolo. Da confermare con il consulente.
- **Codici tributo F24** (tabelle Agenzia delle Entrate): 1001 ritenute lavoro dipendente; 3802 addizionale regionale; 3848 addizionale comunale trattenuta, saldo; 3847 acconto
  (la fonte consultata riporta 3843 per l'acconto in autoliquidazione, non per la trattenuta del sostituto). Ricontrollare ogni anno.
- **CCNL**: nessuna scala di integrazioni è stata preimpostata, per mancanza di una fonte ufficiale completa raggiungibile.
- **Non prodotti** (richiedono software certificato o invii telematici): LUL ufficiale, UniEmens, F24 e CU in formato di invio, modello 770. Si producono i prospetti di lavoro.

## Terzo giro (18 dicembre 2026): INPS e Confcommercio letti direttamente
- **Correzione**: il divisore 26 per gli operai citato prima non vale per i lavoratori a tempo pieno. La circolare INPS 94/2009 (letta nel testo) dice: operai = giornate feriali
  del mese precedente (esempio: febbraio 2009, 24); impiegati = 30; base = retribuzione teorica × mensilità / 12. Il 26 vale solo per part-time verticale o misto (circ. 30/2010).
  Implementato; l'avviso per gli operai è stato tolto.
- **INPS, pagina malattia** (letta nel testo): indennità per tutti i giorni certificati; 50 % dal 4° al 20° giorno, 66,66 % dal 21° al 180°; a tempo determinato limite pari ai giorni
  lavorati nei 12 mesi prima (min 30, max 180); 80 % per pubblici esercizi e pasticcerie (parametro da cambiare per quei clienti); 2/3 per disoccupati e sospesi; 2/5 in degenza ospedaliera
  (non modellati).
- **Confcommercio** (pagina del contratto in vigore): maggiorazioni straordinario, integrazioni di malattia, infortunio e maternità riportate nel README e nel profilo Terziario.
  Il testo integrale in PDF era aperto solo per la versione 2015 (divisore 168 per 40 ore, quota giornaliera 26); per la versione in vigore va ricontrollato con il consulente.
- **Da confermare**: interpretazione di «retribuzione netta di fatto» (qui: netto di INPS e IRPEF della retribuzione ordinaria del mese), maggiorazioni oltre la prima fascia,
  mensilità aggiuntive nell'integrazione della maternità.
