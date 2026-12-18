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
lavoro** prima di emettere cedolini veri: in particolare i contributi a carico azienda (dipendono da settore e CCNL), l'INAIL e,
per le assenze, le percentuali di integrazione del CCNL (0 = nessuna integrazione, non si inventano valori).

## Novità del 17 dicembre 2026
Le regole stanno in *Italy Payroll Settings* e sono state riscontrate su fonti ufficiali (vedi `VERIFICA_2026.md`).
- **Quota INPS aggiuntiva** (1 % oltre 56.224 € annui, cioè 4.685 € al mese): **accesa**. Cumulata sull'anno, con conguaglio a dicembre.
  Fonte: notizia INPS di febbraio 2026 sui limiti 2026.
- **Trattamento integrativo** (1.200 €, rapportato ai giorni): **acceso** (`ti_enabled`). Fino a 15.000 € se l'imposta lorda supera la detrazione
  per lavoro dipendente diminuita di 75 €; da 15.000 a 28.000 € per la differenza (max 1.200 €) se la somma delle detrazioni supera l'imposta lorda.
  Fonti: d.l. 3/2020 art. 1, l. 207/2024 art. 1 c. 3, circolare AdE 4/E del 16/05/2025. Se alla fine dell'anno non spetta, si recupera tutto nel
  conguaglio. Il recupero oltre 60 € si divide in 10 rate (circolare AdE 4/E 2025).
- **Detrazioni per familiari** (art. 12 TUIR): **accese** (`fam_enabled`). Coniuge, figli da 21 a meno di 30 anni (o oltre con disabilità), altri familiari.
  Campi sul dipendente, comprese le quote (figli 50 % di legge, altri familiari pro quota). Non gestite: maggiorazioni per figli con disabilità,
  sotto i 3 anni, oltre tre figli, comma 1-bis. L'importo manuale "Altre detrazioni annue" continua a funzionare.
- **Acconto di addizionale comunale** (30 %, aliquota e reddito dell'anno precedente, 9 rate da marzo): interruttore `acconto_comunale_enabled`,
  **spento**: la fonte consultata conferma il meccanismo per le pensioni, non lo schema per i dipendenti. Richiede aliquote regionale e comunale
  separate sul dipendente, più l'aliquota comunale dell'anno precedente.
- **INAIL, altri contributi e INPS azienda per cliente**: campi sull'*azienda*; se compilati valgono al posto di quelli generali.
- **Straordinari**: componente *Straordinario* (tassato all'aliquota marginale, fuori dalla base della 13ª/14ª). Si inseriscono le **ore** sul cedolino
  (sezione "Italy payroll: overtime…"): importo = retribuzione ordinaria / divisore orario × ore × (1 + maggiorazione). Divisore e maggiorazione del CCNL
  si scrivono sull'*azienda*; se mancano non si calcola nulla e compare un avviso. Resta possibile inserire l'importo con un *Additional Salary*.
- **Trasferte**: importo dell'indennità forfettaria, giorni in Italia/estero e eventuali pasti o alloggio pagati a parte sul cedolino: la parte entro il limite
  (46,48 € in Italia, 77,47 € all'estero, ridotto di un terzo o due terzi: art. 51 c. 5 TUIR) va in *Trasferta esente* (solo netto), l'eccedenza in
  *Trasferta (parte imponibile)* (INPS e IRPEF).

## Novità del 18 dicembre 2026
- **Detrazione 15.000–28.000 €**: 1.910 + 1.190 × (28.000 − R)/13.000 (circolare AdE 4/E 2025, tabella). Era 45 € per un errore di fonte secondaria.
  Il valore salta da 1.955 a ~3.100 € a 15.000 €: è la legge, non un errore di calcolo.
- **Base del bonus**: reddito di lavoro dipendente del mese, cioè imponibile fiscale (al netto dell'INPS del lavoratore); la percentuale si sceglie
  sul reddito annualizzato. **Conguaglio annuale** del bonus: se il reddito dell'anno supera 20.000 € o la percentuale cambia, la differenza si
  recupera; oltre 60 € in 10 rate (campi *Amount still to be recovered* e *Recovery instalment* sul cedolino, componente *Recupero bonus e trattamento
  integrativo*). Il limite dei 20.000 € è controllato sull'imponibile del lavoro dipendente: non vede gli altri redditi del dipendente.
- **Malattia, maternità, infortunio** (giorni sul cedolino): toglie la retribuzione dei giorni (*Trattenuta assenze*), aggiunge l'indennità
  INPS/INAIL anticipata (*Indennità INPS/INAIL anticipata*: imponibile IRPEF, senza INPS) e l'eventuale integrazione dell'azienda (*Integrazione assenze*,
  retribuzione ordinaria). Percentuali di legge: malattia 50 % dal 4° al 20° giorno e 66,66 % dal 21° al 180° (INPS); maternità 80 % (D.Lgs. 151/2001);
  infortunio: 100 % il giorno dell'infortunio e 60 % nei 3 giorni dopo a carico dell'azienda, poi INAIL 60 % fino al 90° giorno e 75 % dal 91°.
  Le integrazioni del CCNL (percentuale complessiva garantita) sono parametri a 0 finché il consulente non li indica. La retribuzione media giornaliera è
  semplificata (mensile / 30). Il conguaglio con l'INPS (UniEmens) resta al consulente.

## Secondo giro del 18 dicembre 2026
- **Giorni di malattia, maternità e infortunio dalle richieste di assenza**: se i campi del cedolino sono vuoti si leggono le *Leave Application* approvate
  (tipi *Malattia*, *Congedo di maternità*, *Infortunio sul lavoro*), in giorni di calendario (come conta l'INPS), con i giorni già trascorsi nello stesso evento
  (richieste consecutive). I valori scritti a mano sul cedolino hanno la precedenza.
- **Retribuzione media globale giornaliera (RMGG)**, come da circolare INPS 94/2009 (par. 3 A) e 30/2010: base = retribuzione teorica del mese prima dell'evento
  × mensilità annue / 12 (le mensilità aggiuntive entrano a rateo); **impiegati** diviso 30; **operai** diviso le giornate feriali del mese prima (giorni senza le
  domeniche: febbraio 2009 = 24); part-time verticale o misto: 26 (non gestito). L'indennità spetta per tutti i giorni certificati, domeniche e festivi compresi (pagina INPS
  sulla malattia). A tempo determinato i giorni indennizzabili sono quelli lavorati nei 12 mesi prima (minimo 30, massimo 180); a tempo indeterminato 180 nell'anno.
  Il calcolo usa la retribuzione del cedolino al posto di quella del mese prima dell'evento. La *Trattenuta assenze* è invece la retribuzione di un giorno senza ratei (mensile / 30).
- **Acconto di addizionale comunale** (30 %, aliquota e reddito dell'anno precedente, 9 rate da marzo): interruttore `acconto_comunale_enabled`,
  **spento**: la fonte consultata conferma il meccanismo per le pensioni, non lo schema per i dipendenti. Richiede aliquote regionale e comunale
  separate sul dipendente, più l'aliquota comunale dell'anno precedente.
- **INAIL, altri contributi e INPS azienda per cliente**: campi sull'*azienda*; se compilati valgono al posto di quelli generali.
- **Straordinari**: componente *Straordinario* (tassato all'aliquota marginale, fuori dalla base della 13ª/14ª). Si inseriscono le **ore** sul cedolino
  (sezione "Italy payroll: overtime…"): importo = retribuzione ordinaria / divisore orario × ore × (1 + maggiorazione). Divisore e maggiorazione del CCNL
  si scrivono sull'*azienda*; se mancano non si calcola nulla e compare un avviso. Resta possibile inserire l'importo con un *Additional Salary*.
- **Trasferte**: importo dell'indennità forfettaria, giorni in Italia/estero e eventuali pasti o alloggio pagati a parte sul cedolino: la parte entro il limite
  (46,48 € in Italia, 77,47 € all'estero, ridotto di un terzo o due terzi: art. 51 c. 5 TUIR) va in *Trasferta esente* (solo netto), l'eccedenza in
  *Trasferta (parte imponibile)* (INPS e IRPEF).

## Novità del 18 dicembre 2026
- **Detrazione 15.000–28.000 €**: 1.910 + 1.190 × (28.000 − R)/13.000 (circolare AdE 4/E 2025, tabella). Era 45 € per un errore di fonte secondaria.
  Il valore salta da 1.955 a ~3.100 € a 15.000 €: è la legge, non un errore di calcolo.
- **Base del bonus**: reddito di lavoro dipendente del mese, cioè imponibile fiscale (al netto dell'INPS del lavoratore); la percentuale si sceglie
  sul reddito annualizzato. **Conguaglio annuale** del bonus: se il reddito dell'anno supera 20.000 € o la percentuale cambia, la differenza si
  recupera; oltre 60 € in 10 rate (campi *Amount still to be recovered* e *Recovery instalment* sul cedolino, componente *Recupero bonus e trattamento
  integrativo*). Il limite dei 20.000 € è controllato sull'imponibile del lavoro dipendente: non vede gli altri redditi del dipendente.
- **Malattia, maternità, infortunio** (giorni sul cedolino): toglie la retribuzione dei giorni (*Trattenuta assenze*), aggiunge l'indennità
  INPS/INAIL anticipata (*Indennità INPS/INAIL anticipata*: imponibile IRPEF, senza INPS) e l'eventuale integrazione dell'azienda (*Integrazione assenze*,
  retribuzione ordinaria). Percentuali di legge: malattia 50 % dal 4° al 20° giorno e 66,66 % dal 21° al 180° (INPS); maternità 80 % (D.Lgs. 151/2001);
  infortunio: 100 % il giorno dell'infortunio e 60 % nei 3 giorni dopo a carico dell'azienda, poi INAIL 60 % fino al 90° giorno e 75 % dal 91°.
  Le integrazioni del CCNL (percentuale complessiva garantita) sono parametri a 0 finché il consulente non li indica. La retribuzione media giornaliera è
  semplificata (mensile / 30). Il conguaglio con l'INPS (UniEmens) resta al consulente.

## Secondo giro del 18 dicembre 2026
- **Giorni di malattia, maternità e infortunio dalle richieste di assenza**: se i campi del cedolino sono vuoti si leggono le *Leave Application* approvate
  (tipi *Malattia*, *Congedo di maternità*, *Infortunio sul lavoro*), in giorni di calendario (come conta l'INPS), con i giorni già trascorsi nello stesso evento
  (richieste consecutive). I valori scritti a mano sul cedolino hanno la precedenza.
- **Retribuzione media giornaliera**: impiegati = retribuzione mensile / 30 (circolari INPS 94/2009 e 55/2024). Per gli **operai** il divisore e le giornate
  indennizzabili sono diversi (26 convenzionale, circ. INPS 30/2010) e non li calcoliamo in automatico: sul cedolino compare un avviso. Campo *Worker category* sul dipendente.
- **Acconto di addizionale comunale**: ora **acceso** (30 % dell'addizionale con l'aliquota comunale e l'imponibile dell'anno precedente, 9 rate da marzo a novembre:
  Dipartimento Finanze e NoiPA). Vale solo per i dipendenti con aliquote regionale e comunale separate. Per chi è appena arrivato senza cedolini dell'anno scorso si
  usa il campo *Taxable income of the previous year (from the CU)*.
- **Prospetti per il consulente** (report, esportabili): *Italy F24 Summary* (ritenute IRPEF 1001, addizionale regionale 3802, comunale saldo 3848 e acconto 3847, per mese,
  con la scadenza del 16 del mese dopo) e *Italy CU Summary* (totali annui per dipendente da cui preparare la CU). **Non sono l'F24 né la CU e non le trasmettono.**
  I codici tributo vanno ricontrollati ogni anno sulle tabelle dell'Agenzia delle Entrate. I contributi INPS/INAIL si versano con gli importi dell'UniEmens,
  che non produciamo. Bonus e trattamento integrativo erogati compaiono come riga informativa da compensare (il codice credito lo conferma il consulente).
- **Profili CCNL come dati, non come codice**: il doctype *Italy CCNL Profile* contiene divisore orario, maggiorazioni dello straordinario (ordinario, oltre la soglia settimanale,
  festivo, notturno), integrazioni di malattia (con regole per evento dell'anno), infortunio e maternità, e la **fonte** da cui sono state lette. Ogni cliente ha un profilo (campo
  *Collective agreement profile* dell'azienda); chi usa un altro contratto ne crea uno nuovo. I valori propri dell'azienda o delle impostazioni vincono sul profilo; un campo vuoto
  significa «non indicato dalla fonte» e non viene inventato (le ore con maggiorazione mancante non sono pagate e il cedolino avvisa). Profili caricati: *Terziario Confcommercio* (dalla
  pagina ufficiale del contratto in vigore: straordinario 15/20/30/50 %, integrazioni sul netto) e *Metalmeccanica industria* (solo divisore 173 e 25 %, da sintesi pubbliche).
  Con `integr_netta` l'integrazione è calcolata in modo che indennità dell'ente al netto delle imposte + integrazione al netto raggiungano la percentuale garantita.
- **Part-time verticale o misto** (campo sul dipendente): per gli operai il divisore diventa 26 (circ. INPS 30/2010).
- **Verifica senza consulente**: i test usano gli **esempi numerici ufficiali** (circolare AdE 4/E 2025: bonus 106 € e 159 €; circolare INPS 94/2009: RMGG 54,17 € e 58,33 €; tabella della
  detrazione; limiti di legge delle trasferte). Ogni parametro ha la fonte in `VERIFICA_2026.md`. Il software calcola e documenta la fonte; la responsabilità legale sui cedolini e sugli
  invii resta comunque dell'azienda che li firma o di chi li trasmette per lei (vedi sotto).

## Invii ufficiali (in sviluppo, 18 dicembre 2026)
File nei formati ufficiali, generati dai cedolini confermati e controllati dove esiste uno strumento di controllo. Pagina **Italy payroll filings** (cerca nel menu).
- **F24** (`f24.py`): record A, M, V, Z di 1.900 caratteri secondo l'allegato tecnico dell'Agenzia delle Entrate: ritenute IRPEF (1001), addizionale regionale (3802), comunale saldo (3848) e acconto (3847),
  e riga INPS (DM10) con matricola e sede. Servono sull'azienda matricola INPS e sede INPS, sul dipendente codice regione e codice comune (catastale). I test verificano le posizioni di ogni campo usato.
  Non modellati: crediti in compensazione, codice ufficio/atto, altre sezioni. Le specifiche usate sono quelle dell'allegato al provvedimento del 9 marzo 2015: da riconfermare sull'ultima pubblicata.
- **UniEmens** (`uniemens.py`): flusso mensile controllato contro lo schema XSD ufficiale INPS (`schemi/`, 11 test). Copre: assunzione e cessazione nel mese, part-time orizzontale/verticale/misto
  (percentuale, ore contribuite, settimane utili), apprendisti (qualifica 5 e tipo APPA/APPB/APPC), malattia e maternità con il conguaglio dell'indennità anticipata (MalACredito, MatACredito), calendario
  settimanale (domenica-sabato, con il progressivo assoluto dell'anno) e giornaliero con gli eventi MAL/MA1/INF per periodi di almeno sette giorni, TFR di febbraio, mensilità in millesimi, orario in centesimi,
  tipo di trattamento retributivo in malattia (1 se il contratto integra). Il contributo esposto è quello **totale** del mese (quota azienda + quota lavoratore). I giorni retribuiti sono 26 per il mese intero
  (convenzione dell'INPS), in proporzione nei mesi parziali. I dati arrivano da cedolini confermati, richieste di assenza approvate e schede di dipendente e azienda: serve il **codice contratto INPS (o CNEL)**
  dell'azienda, che non si indovina. Non coperti: ANF, CIG e fondi di solidarietà, incentivi, arretrati e variabili, tipologie particolari (spettacolo, marittimi, edili), più posizioni contributive,
  assenze con eventi più brevi di sette giorni (non cambiano la copertura settimanale), indennità di infortunio (a carico INAIL). Verificato il 18/12/2026: lo zip dello schema di validazione sulla pagina INPS (UniEMENSind-xsd.zip) contiene ancora UniEMENSind-4180.xsd (4.18), quindi
  è lo schema ufficiale in uso; il documento tecnico 4.34 aggiunge solo elementi che questo file non genera (es. nuovo valore di TipoContribuzione). Il file è una bozza da far controllare dalla procedura INPS.
- **CU** (`cu.py`): record A, B, D, G, Z secondo l'Allegato A delle specifiche CU 2026 (parte posizionale e tabella da 75 elementi codice+valore): redditi di lavoro
  dipendente, giorni di detrazione, date del rapporto, ritenute IRPEF, addizionali, dati previdenziali INPS. Pagina degli invii: pulsante «Download CU file». Servono sul dipendente
  luogo e provincia di nascita, sull'azienda comune e provincia della sede. Non coperti: detrazioni dettagliate, oneri, familiari, TFR, annotazioni, conguagli 730-4.
  **Da controllare con la procedura di controllo dell'Agenzia delle Entrate (Desktop Telematico)** prima dell'invio; gli errori che segnala si correggono nel generatore.
- **LUL**: formato di stampa **Libro Unico Italia** sul cedolino confermato (azienda, lavoratore, presenze, retribuzione, contributi). La numerazione unica e progressiva, la conservazione
  per cinque anni e l'eventuale autorizzazione INAIL alla tenuta informatica restano a carico dell'azienda.
Sono bozze: l'invio lo fa l'azienda con le sue credenziali o un intermediario abilitato. Il primo invio va fatto con un'azienda pilota e confrontato con il suo consulente.

## Cosa NON fa
ANF, livelli e scatti dei CCNL (tabelle minime da inserire per contratto), massimale contributivo (solo un avviso), pignoramenti, cessioni del quinto, prestiti e anticipi.
L'assegno unico non passa dalla busta paga (lo paga l'INPS alla famiglia). **Non produce** LUL, UniEmens, F24, CU, modello 770:
sono invii ufficiali che richiedono software certificato; il consulente li produce a partire dai cedolini.

## Test
`test_engine.py` verifica il motore (funzioni pure, 40 test, compresa la simulazione di un anno intero). Comando: copiare `engine.py` e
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
