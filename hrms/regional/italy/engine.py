"""Motore di calcolo della busta paga italiana (funzioni pure, senza Frappe).

Tutti i parametri (aliquote, scaglioni, soglie) arrivano da un dizionario `p`
che nel programma viene letto dal documento "Italy Payroll Settings"; qui non c'è
nessun valore fisso, così ogni anno basta aggiornare i parametri.

Metodo (come nei software paghe):
  - ogni mese: ritenuta sull'imponibile del mese annualizzato (scaglioni IRPEF
    meno detrazioni, riproporzionati ai giorni del periodo);
  - ultimo mese dell'anno (o cessazione): conguaglio sull'imponibile annuo effettivo,
    meno le ritenute già operate.

Gestisce anche: trattamento integrativo, detrazioni per familiari, quota INPS aggiuntiva, acconto
di addizionale comunale (spento di default), bonus con conguaglio annuale e recupero in 10 rate,
straordinari, trasferte (limiti art. 51 c. 5 TUIR) e assenze indennizzate (malattia, maternità,
infortunio).

NON gestisce: assegni familiari/ANF, CCNL specifici (livelli, scatti, quattordicesime diverse),
calcolo automatico della retribuzione media giornaliera INPS (si usa mensile / divisore),
adempimenti e invii (LUL, UniEmens, F24, CU, 770), pignoramenti e cessioni del quinto.
"""

from __future__ import annotations


def _f(p, key, default=0.0):
	v = p.get(key)
	return float(default if v in (None, "") else v)


def irpef_lorda(R: float, p: dict) -> float:
	"""IRPEF lorda annua con tre scaglioni."""
	if R <= 0:
		return 0.0
	l1, l2 = _f(p, "irpef_limit_1"), _f(p, "irpef_limit_2")
	a1, a2, a3 = _f(p, "irpef_rate_1") / 100, _f(p, "irpef_rate_2") / 100, _f(p, "irpef_rate_3") / 100
	tax = min(R, l1) * a1
	if R > l1:
		tax += (min(R, l2) - l1) * a2
	if R > l2:
		tax += (R - l2) * a3
	return tax


def aliquota_marginale(R: float, p: dict) -> float:
	l1, l2 = _f(p, "irpef_limit_1"), _f(p, "irpef_limit_2")
	if R <= l1:
		return _f(p, "irpef_rate_1") / 100
	if R <= l2:
		return _f(p, "irpef_rate_2") / 100
	return _f(p, "irpef_rate_3") / 100


def detrazione_lavoro_dipendente(R: float, p: dict, tempo_determinato: bool = False) -> float:
	"""Detrazione per lavoro dipendente (art. 13 TUIR), importo annuo."""
	if R <= 0:
		return 0.0
	l1, l2, l3 = _f(p, "det_limit_1"), _f(p, "det_limit_2"), _f(p, "det_limit_3")
	if R <= l1:
		minimo = _f(p, "det_min_tempo_det") if tempo_determinato else _f(p, "det_min")
		return max(_f(p, "det_max"), minimo)
	if R <= l2:
		d = _f(p, "det_base") + _f(p, "det_extra") * (l2 - R) / (l2 - l1)
	elif R <= l3:
		d = _f(p, "det_base") * (l3 - R) / (l3 - l2)
	else:
		return 0.0
	if _f(p, "det_bonus_from") < R <= _f(p, "det_bonus_to"):
		d += _f(p, "det_bonus_amount")
	return d


def ulteriore_detrazione_cuneo(R: float, p: dict) -> float:
	"""Ulteriore detrazione per redditi medio-bassi (taglio del cuneo), importo annuo."""
	a, full_to, to = _f(p, "cuneo_detr_from"), _f(p, "cuneo_detr_full_to"), _f(p, "cuneo_detr_to")
	amount = _f(p, "cuneo_detr_amount")
	if R <= a or R > to or amount <= 0:
		return 0.0
	if R <= full_to:
		return amount
	return amount * (to - R) / (to - full_to)


def percentuale_bonus_cuneo(R: float, p: dict, senza_tetto: bool = False) -> float:
	"""Percentuale della somma esente da IRPEF e contributi per redditi bassi.

	`R` è il reddito di lavoro dipendente annuale (o annualizzato). Con `senza_tetto` la terza percentuale vale per ogni importo sopra la seconda soglia:
	la legge usa il reddito annualizzato solo per scegliere la percentuale e il limite di 20.000 € riguarda il reddito complessivo vero
	(l. 207/2024 art. 1 c. 4-5, circ. AdE 4/E 2025, esempi 1 e 2)."""
	for lim, rate in (
		("cuneo_bonus_limit_1", "cuneo_bonus_rate_1"),
		("cuneo_bonus_limit_2", "cuneo_bonus_rate_2"),
		("cuneo_bonus_limit_3", "cuneo_bonus_rate_3"),
	):
		if R <= _f(p, lim):
			return _f(p, rate) / 100
	return _f(p, "cuneo_bonus_rate_3") / 100 if senza_tetto else 0.0


def bonus_annuo(reddito_percepito: float, giorni_lavorati: float, reddito_complessivo: float, p: dict) -> float:
	"""Somma del bonus per l'anno (art. 1 c. 4-5 l. 207/2024): spetta se il reddito complessivo non supera il limite; la percentuale si sceglie sul reddito
	annualizzato (percepito / giorni × 365) e si applica al reddito di lavoro dipendente effettivamente percepito."""
	if reddito_percepito <= 0 or giorni_lavorati <= 0 or reddito_complessivo > _f(p, "cuneo_bonus_limit_3"):
		return 0.0
	teorico = reddito_percepito * 365 / min(giorni_lavorati, 365)
	return round(percentuale_bonus_cuneo(teorico, p, senza_tetto=True) * reddito_percepito, 2)


def quota_inps_aggiuntiva(p: dict, ytd_lordo: float, ytd_giorni: float, lordo: float, giorni: float) -> float:
	"""Aliquota aggiuntiva INPS a carico del lavoratore sulla parte di retribuzione oltre la
	"prima fascia di retribuzione pensionabile" (art. 3-ter D.L. 384/1992, L. 438/1992).

	Calcolo cumulato sull'anno: la soglia annua è riproporzionata ai giorni trascorsi, e il cedolino
	trattiene la differenza rispetto a quanto già dovuto fino al cedolino precedente (il conguaglio di
	dicembre chiude l'anno con la soglia intera). Soglia e aliquota stanno in Italy Payroll Settings.
	"""
	soglia, aliquota = _f(p, "inps_extra_threshold"), _f(p, "inps_extra_rate") / 100
	if soglia <= 0 or aliquota <= 0 or giorni <= 0:
		return 0.0

	def dovuto(l, g):
		return max(0.0, l - soglia * min(g, 365) / 365) * aliquota

	return max(0.0, dovuto(ytd_lordo + lordo, ytd_giorni + giorni) - dovuto(ytd_lordo, ytd_giorni))


def detrazioni_familiari(R: float, p: dict, coniuge: bool = False, figli_21: int = 0, altri: int = 0,
		figli_totali: int = 0, quota_figli: float = 100.0, quota_altri: float = 100.0) -> float:
	"""Detrazioni per familiari a carico (art. 12 TUIR), importo annuo. Spente se `fam_enabled` è 0.

	Coniuge (lett. a, b): 800 − 110 × R/15.000 fino a 15.000 €; 690 € fino a 40.000 €; 690 × (80.000 − R)/40.000 fino a
	80.000 €; più 10/20/30/20/10 € nelle fasce 29.000–35.200 €.
	Figli (lett. c): 950 € per ciascun figlio di 21 anni o più (meno di 30, o 30 e oltre con disabilità: l. 207/2024,
	circ. AdE 4/E 2025) × (S − R)/S, con S = 95.000 € + 15.000 € per ogni figlio dopo il primo (S aumenta "per tutti",
	nel numeratore e nel denominatore). `figli_totali` è il numero di tutti i figli a carico (anche sotto i 21 anni, che non
	danno detrazione ma contano per la soglia). `quota_figli` è la quota spettante a questo genitore (50 % di legge, 100 %
	per accordo o se l'altro genitore non ha diritto).
	Altri familiari (lett. d): 750 € × (80.000 − R)/80.000, da ripartire tra gli aventi diritto (`quota_altri`).
	NON gestiti: maggiorazioni per figli con disabilità, sotto i 3 anni, oltre tre figli, comma 1-bis.
	"""
	if not _f(p, "fam_enabled") or R <= 0:
		return 0.0
	d = 0.0
	if coniuge:
		if R <= 15000:
			d += 800 - 110 * R / 15000
		elif R <= 40000:
			d += 690
			for lo, hi, extra in ((29000, 29200, 10), (29200, 34700, 20), (34700, 35000, 30), (35000, 35100, 20), (35100, 35200, 10)):
				if lo < R <= hi:
					d += extra
		elif R <= 80000:
			d += 690 * (80000 - R) / 40000
	if figli_21 > 0:
		n = max(int(figli_totali or 0), int(figli_21))
		soglia = 95000 + 15000 * (n - 1)
		if R < soglia:
			d += figli_21 * 950 * (soglia - R) / soglia * quota_figli / 100
	if altri > 0 and R < 80000:
		d += altri * 750 * (80000 - R) / 80000 * quota_altri / 100
	return max(0.0, d)


def trattamento_integrativo_annuo(R: float, imposta_lorda: float, detrazione_lavoro: float, altre_detrazioni: float, p: dict, margine: float = 0.0) -> float:
	"""Trattamento integrativo (ex bonus Renzi / D.L. 3/2020), importo annuo. Spento se `ti_enabled` è 0.

	Fino a 15.000 €: spetta (1.200 €) se l'imposta lorda supera la detrazione per lavoro dipendente (art. 13 c. 1)
	diminuita di `margine` (75 €, rapportati al periodo: l. 207/2024 art. 1 c. 3, circ. AdE 4/E 2025).
	Da 15.000 a 28.000 €: spetta se la somma delle detrazioni (art. 12, art. 13 c. 1 e le altre detrazioni indicate dal
	d.l. 3/2020 art. 1 c. 1) supera l'imposta lorda, per la differenza e al massimo 1.200 €.
	"""
	if not _f(p, "ti_enabled") or R <= 0:
		return 0.0
	importo, l1, l2 = _f(p, "ti_amount"), _f(p, "ti_limit_1"), _f(p, "ti_limit_2")
	if R <= l1:
		return importo if imposta_lorda > detrazione_lavoro - margine else 0.0
	if R <= l2:
		diff = (detrazione_lavoro + altre_detrazioni) - imposta_lorda
		return min(importo, diff) if diff > 0 else 0.0
	return 0.0



def _altre(R, p, altre_detrazioni, famiglia):
	"""Altre detrazioni annue: importo inserito a mano più quelle calcolate per i familiari a carico."""
	fam = detrazioni_familiari(R, p, **famiglia) if famiglia else 0.0
	return altre_detrazioni + fam


def imposta_annua_effettiva(R: float, giorni: float, p: dict, tempo_determinato=False, altre_detrazioni=0.0, famiglia=None) -> float:
	"""Imposta netta su un reddito annuo effettivo R, con detrazioni riproporzionate ai giorni."""
	detr = detrazione_lavoro_dipendente(R, p, tempo_determinato) + ulteriore_detrazione_cuneo(R, p)
	detr = detr * min(giorni, 365) / 365 + _altre(R, p, altre_detrazioni, famiglia) * min(giorni, 365) / 365
	return max(0.0, irpef_lorda(R, p) - detr)


def imposta_mensile_annualizzata(imponibile: float, giorni: float, p: dict, tempo_determinato=False, altre_detrazioni=0.0, famiglia=None):
	"""Ritenuta del mese: imponibile annualizzato, imposta riproporzionata ai giorni.

	Restituisce (imposta_mese, reddito_annualizzato).
	"""
	if giorni <= 0 or imponibile <= 0:
		return 0.0, 0.0
	Ra = imponibile * 365 / giorni
	detr = detrazione_lavoro_dipendente(Ra, p, tempo_determinato) + ulteriore_detrazione_cuneo(Ra, p)
	detr += _altre(Ra, p, altre_detrazioni, famiglia)
	imposta_annua = max(0.0, irpef_lorda(Ra, p) - detr)
	return imposta_annua * giorni / 365, Ra


def _ti(R, giorni, p, tempo_determinato, altre_detrazioni, famiglia):
	"""Trattamento integrativo riproporzionato ai giorni (importo del periodo).

	Per il confronto con l'imposta lorda si usa la sola detrazione per lavoro dipendente (art. 13 c. 1), come nel testo di legge:
	l'ulteriore detrazione del taglio del cuneo non è nell'elenco.
	"""
	if not _f(p, "ti_enabled") or R <= 0:
		return 0.0
	g = min(giorni, 365)
	detr_lav = detrazione_lavoro_dipendente(R, p, tempo_determinato) * g / 365
	altre = _altre(R, p, altre_detrazioni, famiglia) * g / 365
	annuo = trattamento_integrativo_annuo(R, irpef_lorda(R, p) * g / 365, detr_lav, altre, p, margine=_f(p, "ti_margin") * g / 365)
	return annuo * g / 365 if g < 365 else annuo


def straordinario_scaglioni(ordinario_mensile: float, divisore: float, ore: dict, maggiorazioni: dict) -> float:
	"""Straordinario con più scaglioni: `ore` e `maggiorazioni` hanno le stesse chiavi (per esempio "feriale", "oltre", "festivo", "notturno").
	Ogni scaglione è pagato alla paga oraria × (1 + sua maggiorazione). Uno scaglione con ore ma senza maggiorazione indicata non si calcola."""
	return sum(
		straordinario(ordinario_mensile, h, divisore, maggiorazioni[k])
		for k, h in ore.items() if h > 0 and maggiorazioni.get(k) is not None
	)


def straordinario(ordinario_mensile: float, ore: float, divisore: float, maggiorazione_pct: float) -> float:
	"""Importo del lavoro straordinario: paga oraria (retribuzione ordinaria mensile / divisore orario del CCNL)
	× ore × (1 + maggiorazione). Divisore e maggiorazione dipendono dal CCNL: se mancano non si calcola nulla."""
	if ore <= 0 or divisore <= 0 or ordinario_mensile <= 0:
		return 0.0
	return ordinario_mensile / divisore * ore * (1 + max(0.0, maggiorazione_pct) / 100)


RIDUZIONE_TRASFERTA = {"": 1.0, "nessuno": 1.0, "vitto_o_alloggio": 2 / 3, "vitto_e_alloggio": 1 / 3}


def trasferta(importo: float, giorni_italia: float, giorni_estero: float, p: dict, rimborsi: str = "") -> tuple[float, float]:
	"""Indennità di trasferta forfettaria fuori dal comune (art. 51 c. 5 TUIR): (parte esente, parte imponibile).

	Limite giornaliero: 46,48 € in Italia, 77,47 € all'estero; ridotto di un terzo se vitto o alloggio sono forniti o
	rimborsati, di due terzi se lo sono entrambi. Gli importi stanno in Italy Payroll Settings."""
	if importo <= 0:
		return 0.0, 0.0
	f = RIDUZIONE_TRASFERTA.get(rimborsi or "", 1.0)
	limite = (max(0.0, giorni_italia) * _f(p, "trasf_italia") + max(0.0, giorni_estero) * _f(p, "trasf_estero")) * f
	esente = min(importo, limite)
	return esente, importo - esente


def assenza_indennizzata(tipo: str, giorni: float, giorni_prec: float, paga_giornaliera: float, p: dict, paga_trattenuta: float | None = None,
		evento_n: int = 1, r_netto: float = 1.0, tau: float = 0.0) -> dict:
	"""Malattia, maternità o infortunio: quanto toglie dalla retribuzione e quanto rimette l'ente (INPS o INAIL) o l'azienda.

	`giorni` sono i giorni di calendario dell'assenza nel mese; `giorni_prec` quelli già trascorsi nello stesso evento (per le
	fasce di percentuale e il limite). `paga_giornaliera` è la retribuzione media globale giornaliera (RMGG) su cui l'ente calcola
	l'indennità (circ. INPS 94/2009); `paga_trattenuta` la retribuzione di un giorno senza ratei, che l'azienda non paga nei
	giorni di assenza (se manca vale la RMGG).
	Restituisce {"trattenuta", "indennita_ente", "integrazione_azienda"}. L'indennità dell'ente è anticipata dall'azienda in
	busta e conguagliata con i contributi: è imponibile ai fini IRPEF, senza contributi INPS a carico del lavoratore.
	La percentuale `*_integr_*` è il trattamento complessivo garantito dal CCNL (0 = nessuna integrazione): l'azienda paga la
	differenza tra quella percentuale e quanto già coperto dall'ente. Per legge, in caso di infortunio, l'azienda paga il giorno
	dell'infortunio al 100 % e i tre giorni successivi al 60 %.

	Il CCNL può garantire una percentuale della retribuzione NETTA di fatto (parametro `integr_netta` = 1, come il Terziario): allora
	`r_netto` è il rapporto netto/lordo della retribuzione ordinaria e `tau` l'incidenza dell'IRPEF sul lordo; l'integrazione è
	calcolata in modo che indennità dell'ente (al netto delle imposte) + integrazione (al netto) raggiungano la percentuale garantita.
	`evento_n` è il numero dell'evento di malattia nell'anno, per le percentuali dei giorni di carenza che cambiano con gli eventi."""
	giorni = max(0.0, giorni)
	if giorni == 0 or paga_giornaliera <= 0:
		return {"trattenuta": 0.0, "indennita_ente": 0.0, "integrazione_azienda": 0.0}
	ente = integr = 0.0
	for n in range(int(giorni_prec) + 1, int(giorni_prec + giorni) + 1):
		quota_ente = quota_az = 0.0
		target = 0.0
		if tipo == "malattia":
			carenza = int(_f(p, "mal_carenza_giorni", 3))
			if n <= carenza:
				target = _f(p, "mal_integr_carenza_pct")
				massimo = int(_f(p, "mal_carenza_eventi_max"))
				if massimo and evento_n > massimo:
					target = 0.0
				# un campo vuoto è salvato come 0: vuol dire "non indicato", e allora vale la percentuale generale
				elif evento_n == 3 and _f(p, "mal_integr_carenza_pct_ev3"):
					target = _f(p, "mal_integr_carenza_pct_ev3")
				elif evento_n == 4 and _f(p, "mal_integr_carenza_pct_ev4"):
					target = _f(p, "mal_integr_carenza_pct_ev4")
			elif n <= int(_f(p, "mal_fine_fascia_1", 20)):
				quota_ente, target = _f(p, "mal_pct_1") / 100, _f(p, "mal_integr_pct_1")
			elif n <= int(_f(p, "mal_max_giorni", 180)):
				quota_ente, target = _f(p, "mal_pct_2") / 100, _f(p, "mal_integr_pct_2")
		elif tipo == "maternita":
			quota_ente, target = _f(p, "mat_pct") / 100, _f(p, "mat_integr_pct")
		elif tipo == "infortunio":
			if n == 1:
				quota_az = 1.0
			elif n <= int(_f(p, "inf_giorni_datore", 4)):
				quota_az = _f(p, "inf_pct_datore") / 100
			elif n <= int(_f(p, "inf_fine_fascia_1", 90)):
				quota_ente = _f(p, "inf_pct_1") / 100
			else:
				quota_ente = _f(p, "inf_pct_2") / 100
			target = _f(p, "inf_integr_pct_2") if (n > 20 and _f(p, "inf_integr_pct_2")) else _f(p, "inf_integr_pct")
		else:
			raise ValueError("tipo di assenza sconosciuto: %s" % tipo)
		ente += quota_ente * paga_giornaliera
		if target and _f(p, "integr_netta") and r_netto > 0:
			# percentuale della retribuzione netta di fatto: l'ente paga lordo e tassato, l'azienda paga retribuzione (netta r_netto)
			netto_garantito = target / 100 * r_netto
			netto_coperto = quota_ente * (1 - tau) + quota_az * r_netto
			extra = max(0.0, netto_garantito - netto_coperto) / r_netto
		else:
			coperto = quota_ente + quota_az
			extra = max(0.0, target / 100 - coperto) if target else 0.0
		integr += (quota_az + extra) * paga_giornaliera
	return {"trattenuta": giorni * (paga_trattenuta if paga_trattenuta is not None else paga_giornaliera), "indennita_ente": ente, "integrazione_azienda": integr}


def rmgg(retribuzione_mensile: float, mensilita: float, operaio: bool, divisore_impiegati: float = 30.0, giorni_feriali_mese: float = 0.0) -> float:
	"""Retribuzione media globale giornaliera per malattia e maternità (circ. INPS 94/2009, par. 3 A).

	Base = retribuzione teorica del mese prima dell'evento × mensilità annue / 12 (le mensilità aggiuntive entrano a rateo).
	Impiegati: divisa per 30. Operai: divisa per le giornate feriali del mese (giorni del mese senza le domeniche)."""
	base = retribuzione_mensile * mensilita / 12
	div = giorni_feriali_mese if operaio else divisore_impiegati
	return base / div if div > 0 else 0.0


def giorni_feriali(anno: int, mese: int) -> int:
	"""Giorni del mese esclusa la domenica (come nell'esempio della circ. INPS 94/2009: febbraio 2009 = 24)."""
	import calendar
	return sum(1 for g in range(1, calendar.monthrange(anno, mese)[1] + 1) if calendar.weekday(anno, mese, g) != 6)


def calcola_mese(
	p: dict,
	lordo: float,
	giorni: float,
	extra_lordo: float = 0.0,
	ytd_imponibile: float = 0.0,
	ytd_irpef: float = 0.0,
	ytd_giorni: float = 0.0,
	conguaglio: bool = False,
	tempo_determinato: bool = False,
	altre_detrazioni: float = 0.0,
	addizionali_pct: float = 0.0,
	addizionali_saldo_precedente: float = 0.0,
	mese: int = 1,
	ytd_lordo: float = 0.0,
	ytd_ti: float = 0.0,
	ytd_acconto: float = 0.0,
	addizionale_reg_pct: float = 0.0,
	addizionale_com_pct: float = 0.0,
	addizionale_com_pct_prec: float = 0.0,
	imponibile_anno_precedente: float = 0.0,
	famiglia: dict | None = None,
	esente: float = 0.0,
	indennita: float = 0.0,
	ytd_bonus: float = 0.0,
	recupero_residuo: float = 0.0,
	recupero_rata: float = 0.0,
	saldo_prec_reg: float = 0.0,
	saldo_prec_com: float = 0.0,
) -> dict:
	"""Calcola una busta paga mensile.

	lordo: retribuzione lorda del mese (incluse eventuali mensilità aggiuntive).
	extra_lordo: parte del lordo che non si annualizza (mensilità aggiuntive 13ª/14ª, straordinari e
	altre voci variabili): è tassata all'aliquota marginale invece di essere annualizzata.
	ytd_*: totali dei cedolini già emessi nello stesso anno (lordo, imponibile, IRPEF, giorni,
	trattamento integrativo, acconto di addizionale comunale).
	conguaglio: True nell'ultimo cedolino dell'anno o alla cessazione.
	addizionale_com_pct_prec: aliquota comunale dell'anno precedente, che serve per l'acconto (se 0 si usa quella dell'anno).
	addizionale_reg_pct / addizionale_com_pct: aliquote separate (se non indicate vale `addizionali_pct`,
	somma delle due, e non si calcola l'acconto comunale).
	famiglia: {"coniuge": bool, "figli_21": int, "altri": int} per le detrazioni per familiari.
	esente: importi esenti pagati nel mese (non entrano in INPS né IRPEF, solo nel netto).
	indennita: indennità INPS/INAIL anticipate dall'azienda (malattia, maternità, infortunio): imponibili IRPEF, senza INPS.
	ytd_bonus: bonus già erogato (con segno) nei cedolini precedenti dell'anno.
	recupero_residuo / recupero_rata: somme da recuperare ancora (dal conguaglio precedente) e rata mensile.

	Bonus (l. 207/2024 art. 1 c. 4): la percentuale si sceglie sul reddito annualizzato e si applica al reddito di lavoro
	dipendente del mese (imponibile fiscale, cioè al netto dell'INPS del lavoratore). Nel conguaglio si verifica sull'anno:
	se non spetta più (reddito sopra il limite) o spetta di meno, la differenza si recupera. Un recupero sopra 60 € si
	divide in 10 rate (circ. AdE 4/E 2025).
	"""
	lordo = max(0.0, lordo)
	inps_rate = (_f(p, "inps_employee_rate") + _f(p, "inps_employee_extra")) / 100
	inps_extra = quota_inps_aggiuntiva(p, ytd_lordo, ytd_giorni, lordo, giorni)
	inps_lav = lordo * inps_rate + inps_extra
	imponibile = lordo - inps_lav + max(0.0, indennita)
	extra_imp = max(0.0, extra_lordo) * (1 - inps_rate)
	ordinario = imponibile - extra_imp

	warnings = []
	ceiling = _f(p, "inps_ceiling")
	if ceiling and giorni > 0 and (lordo - extra_lordo) * 365 / giorni > ceiling:
		warnings.append("Reddito annualizzato oltre il massimale contributivo: verificare con il consulente.")

	imposta_ord, Ra = imposta_mensile_annualizzata(ordinario, giorni, p, tempo_determinato, altre_detrazioni, famiglia)
	imposta_extra = extra_imp * aliquota_marginale(Ra, p) if extra_imp > 0 else 0.0

	R_anno = ytd_imponibile + imponibile
	g_anno = ytd_giorni + giorni
	if conguaglio:
		imposta_anno = imposta_annua_effettiva(R_anno, g_anno, p, tempo_determinato, altre_detrazioni, famiglia)
		irpef = imposta_anno - ytd_irpef
	else:
		irpef = imposta_ord + imposta_extra

	limite_bonus = _f(p, "cuneo_bonus_limit_3")
	if conguaglio:
		R_teorico = R_anno * 365 / g_anno if g_anno > 0 else 0.0
		pct_anno = percentuale_bonus_cuneo(R_teorico, p, senza_tetto=True) if R_teorico else 0.0
		bonus_anno = round(pct_anno * R_anno, 2) if (pct_anno and R_anno <= limite_bonus) else 0.0
		bonus_diff = round(bonus_anno - ytd_bonus, 2)
	else:
		bonus_pct = percentuale_bonus_cuneo(Ra, p) if Ra else 0.0
		bonus_diff = round(bonus_pct * imponibile, 2) if bonus_pct else 0.0
	bonus = max(0.0, bonus_diff)
	recupero_bonus = max(0.0, -bonus_diff)

	# trattamento integrativo (spento se ti_enabled = 0): mensile sul reddito annualizzato, a dicembre
	# (o alla cessazione) conguaglio sull'anno effettivo
	ti = 0.0
	if _f(p, "ti_enabled"):
		if conguaglio:
			ti = _ti(R_anno, g_anno, p, tempo_determinato, altre_detrazioni, famiglia) - ytd_ti
		else:
			ti = _ti(Ra, giorni, p, tempo_determinato, altre_detrazioni, famiglia) if Ra else 0.0

	ti_diff = ti
	ti = max(0.0, ti_diff)
	recupero_ti = max(0.0, -ti_diff)
	# somme da recuperare: sopra 60 € in 10 rate, a partire da questo cedolino
	recupero_dovuto = round(recupero_bonus + recupero_ti, 2)
	if recupero_dovuto > 60:
		rata_nuova = round(recupero_dovuto / 10, 2)
		recupero_nuovo_residuo = round(recupero_dovuto - rata_nuova, 2)
	else:
		rata_nuova, recupero_nuovo_residuo = recupero_dovuto, 0.0
	rata_vecchia = min(max(0.0, recupero_residuo), max(0.0, recupero_rata) or max(0.0, recupero_residuo))
	recupero_trattenuta = round(rata_nuova + rata_vecchia, 2)
	recupero_residuo_finale = round(max(0.0, recupero_residuo) - rata_vecchia + recupero_nuovo_residuo, 2)
	recupero_rata_finale = rata_nuova if recupero_nuovo_residuo else (max(0.0, recupero_rata) if recupero_residuo_finale else 0.0)

	# addizionali: saldo dell'anno scorso in 11 rate (gen-nov); il saldo dell'anno corrente si calcola
	# a dicembre e viene trattenuto l'anno dopo. Acconto comunale (se attivo): rate di marzo-novembre.
	separate = bool(addizionale_reg_pct or addizionale_com_pct)
	tot_pct = (addizionale_reg_pct + addizionale_com_pct) if separate else addizionali_pct
	rata_addizionali = rata_reg = rata_com = 0.0
	if (saldo_prec_reg or saldo_prec_com) and 1 <= mese <= 11:
		# saldo dell'anno scorso già diviso tra regionale e comunale (serve a compilare l'F24)
		rata_reg, rata_com = saldo_prec_reg / 11, saldo_prec_com / 11
		rata_addizionali = rata_reg + rata_com
	elif addizionali_saldo_precedente and 1 <= mese <= 11:
		rata_addizionali = addizionali_saldo_precedente / 11
	acconto = 0.0
	if separate and _f(p, "acconto_comunale_enabled") and addizionale_com_pct and imponibile_anno_precedente > 0 and 3 <= mese <= 11:
		acconto = _f(p, "acconto_comunale_pct") / 100 * imponibile_anno_precedente * (addizionale_com_pct_prec or addizionale_com_pct) / 100 / 9
	addizionali_anno = anno_reg = anno_com = 0.0
	if conguaglio:
		addizionali_anno = max(0.0, R_anno * tot_pct / 100 - (ytd_acconto + acconto))
		if separate:
			anno_reg = max(0.0, R_anno * addizionale_reg_pct / 100)
			anno_com = max(0.0, R_anno * addizionale_com_pct / 100 - (ytd_acconto + acconto))
			addizionali_anno = anno_reg + anno_com

	tfr = lordo / _f(p, "tfr_divisor", 13.5) * (1 - _f(p, "tfr_fund_contribution") / 100)
	inps_az = lordo * _f(p, "inps_employer_rate") / 100
	altri_az = lordo * _f(p, "employer_other_rate") / 100
	inail = lordo * _f(p, "inail_rate") / 100

	return {
		"lordo": round(lordo, 2),
		"inps_lavoratore": round(inps_lav, 2),
		"inps_quota_aggiuntiva": round(inps_extra, 2),
		"imponibile_fiscale": round(imponibile, 2),
		"irpef": round(irpef, 2),
		"bonus_cuneo": round(bonus, 2),
		"trattamento_integrativo": round(ti, 2),
		"rata_addizionali": round(rata_addizionali, 2),
		"acconto_comunale": round(acconto, 2),
		"addizionali_anno": round(addizionali_anno, 2),
		"addizionali_anno_reg": round(anno_reg, 2),
		"addizionali_anno_com": round(anno_com, 2),
		"rata_addizionali_reg": round(rata_reg, 2),
		"rata_addizionali_com": round(rata_com, 2),
		"esente": round(esente, 2),
		"bonus_cuneo_netto": round(bonus_diff, 2),
		"trattamento_integrativo_netto": round(ti_diff, 2),
		"recupero_trattenuta": recupero_trattenuta,
		"recupero_residuo": recupero_residuo_finale,
		"recupero_rata": recupero_rata_finale,
		"indennita": round(max(0.0, indennita), 2),
		"netto": round(lordo - inps_lav - irpef - rata_addizionali - acconto - recupero_trattenuta + bonus + ti + esente + max(0.0, indennita), 2),
		"tfr": round(tfr, 2),
		"inps_azienda": round(inps_az, 2),
		"altri_contributi_azienda": round(altri_az, 2),
		"inail": round(inail, 2),
		"costo_azienda": round(lordo + inps_az + altri_az + inail + tfr, 2),
		"reddito_annualizzato": round(Ra, 2),
		"warnings": warnings,
	}
