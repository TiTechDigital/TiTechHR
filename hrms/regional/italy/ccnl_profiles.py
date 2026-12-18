"""Profili dei contratti collettivi (CCNL) caricati all'installazione, senza dipendenze da Frappe.

Ogni profilo ha: le clausole usate dal calcolo (divisore orario, maggiorazioni dello straordinario, integrazioni di malattia, infortunio e maternità)
e la FONTE da cui sono state lette. Chi usa un altro contratto crea un nuovo *Italy CCNL Profile* e lo collega all'azienda: nessun valore è fisso nel codice.
Solo ciò che una fonte ufficiale dice in modo esplicito è compilato; un campo vuoto (None) significa «non indicato dalla fonte».
"""

SEEDS = {
	"Terziario Confcommercio (40 ore settimanali)": {
		"source_url": "https://www.confcommercio.it/approfondimenti/contratto-nazionale-commercio-terziario",
		"source_note": "Pagina Confcommercio sul contratto in vigore fino al 31/03/2027 (letta il 18/12/2026): straordinario fino alla 48ª ora 15 %, oltre 20 %, festivo o domenicale 30 %, "
			"notturno non in turni 50 %. Malattia: integrazione fino a 100 % (giorni 1-3: 100 % per i primi 2 eventi, 66 % il 3°, 50 % il 4°, nessuna dal 5°), 75 % (4°-20°), "
			"100 % dal 21°, della retribuzione netta di fatto. Infortunio: 100 % (1°), 60 % (2°-4°), 90 % (5°-20°), 100 % dal 21°. Maternità: integrazione al 100 % della retribuzione "
			"mensile netta nei primi 5 mesi. Divisore 168 per 40 ore settimanali: testo del contratto 2015 (art. sulla quota oraria), da riconfermare sul testo vigente.",
		"overtime_divisor": 168, "overtime_surcharge_pct": 15, "overtime_pct_oltre": 20, "overtime_pct_festivo": 30, "overtime_pct_notturno": 50,
		"integr_netta": 1,
		"mal_integr_carenza_pct": 100, "mal_carenza_eventi_max": 4, "mal_integr_carenza_pct_ev3": 66, "mal_integr_carenza_pct_ev4": 50,
		"mal_integr_pct_1": 75, "mal_integr_pct_2": 100, "mat_integr_pct": 100, "inf_integr_pct": 90, "inf_integr_pct_2": 100,
	},
	"Metalmeccanica industria (Federmeccanica)": {
		"source_url": "https://ilccnl.it/contratto/ccnl/metalmeccanica---industria",
		"source_note": "Sintesi pubbliche (non il testo ufficiale): divisore orario 173; straordinario 25 % per le prime due ore. Altre maggiorazioni e integrazioni non confermate: "
			"da compilare sul testo del contratto.",
		"overtime_divisor": 173, "overtime_surcharge_pct": 25,
	},
}
