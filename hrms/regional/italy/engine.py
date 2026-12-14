"""Motore di calcolo della busta paga italiana (funzioni pure, senza Frappe).

Tutti i parametri (aliquote, scaglioni, soglie) arrivano da un dizionario `p`
che nel programma viene letto dal documento "Italy Payroll Settings"; qui non c'è
nessun valore fisso, così ogni anno basta aggiornare i parametri.

Metodo (come nei software paghe):
  - ogni mese: ritenuta sull'imponibile del mese annualizzato (scaglioni IRPEF
    meno detrazioni, riproporzionati ai giorni del periodo);
  - ultimo mese dell'anno (o cessazione): conguaglio sull'imponibile annuo effettivo,
    meno le ritenute già operate.

NON gestisce: trattamento integrativo, detrazioni per familiari a carico (si
inseriscono come importo annuo), acconti di addizionale comunale, massimale
contributivo, malattia/infortunio/maternità, assegni familiari, CCNL specifici.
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


def percentuale_bonus_cuneo(R: float, p: dict) -> float:
	"""Percentuale della somma esente da IRPEF e contributi per redditi bassi."""
	for lim, rate in (
		("cuneo_bonus_limit_1", "cuneo_bonus_rate_1"),
		("cuneo_bonus_limit_2", "cuneo_bonus_rate_2"),
		("cuneo_bonus_limit_3", "cuneo_bonus_rate_3"),
	):
		if R <= _f(p, lim):
			return _f(p, rate) / 100
	return 0.0


def imposta_annua_effettiva(R: float, giorni: float, p: dict, tempo_determinato=False, altre_detrazioni=0.0) -> float:
	"""Imposta netta su un reddito annuo effettivo R, con detrazioni riproporzionate ai giorni."""
	detr = detrazione_lavoro_dipendente(R, p, tempo_determinato) + ulteriore_detrazione_cuneo(R, p)
	detr = detr * min(giorni, 365) / 365 + altre_detrazioni * min(giorni, 365) / 365
	return max(0.0, irpef_lorda(R, p) - detr)


def imposta_mensile_annualizzata(imponibile: float, giorni: float, p: dict, tempo_determinato=False, altre_detrazioni=0.0):
	"""Ritenuta del mese: imponibile annualizzato, imposta riproporzionata ai giorni.

	Restituisce (imposta_mese, reddito_annualizzato).
	"""
	if giorni <= 0 or imponibile <= 0:
		return 0.0, 0.0
	Ra = imponibile * 365 / giorni
	detr = detrazione_lavoro_dipendente(Ra, p, tempo_determinato) + ulteriore_detrazione_cuneo(Ra, p)
	detr += altre_detrazioni
	imposta_annua = max(0.0, irpef_lorda(Ra, p) - detr)
	return imposta_annua * giorni / 365, Ra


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
) -> dict:
	"""Calcola una busta paga mensile.

	lordo: retribuzione lorda del mese (incluse eventuali mensilità aggiuntive).
	extra_lordo: parte del lordo che è mensilità aggiuntiva (13ª/14ª), tassata
	all'aliquota marginale invece di essere annualizzata.
	ytd_*: totali dei cedolini già emessi nello stesso anno.
	conguaglio: True nell'ultimo cedolino dell'anno o alla cessazione.
	"""
	lordo = max(0.0, lordo)
	inps_rate = (_f(p, "inps_employee_rate") + _f(p, "inps_employee_extra")) / 100
	inps_lav = lordo * inps_rate
	imponibile = lordo - inps_lav
	extra_imp = max(0.0, extra_lordo) * (1 - inps_rate)
	ordinario = imponibile - extra_imp

	warnings = []
	ceiling = _f(p, "inps_ceiling")
	if ceiling and giorni > 0 and (lordo - extra_lordo) * 365 / giorni > ceiling:
		warnings.append("Reddito annualizzato oltre il massimale contributivo: verificare con il consulente.")

	imposta_ord, Ra = imposta_mensile_annualizzata(ordinario, giorni, p, tempo_determinato, altre_detrazioni)
	imposta_extra = extra_imp * aliquota_marginale(Ra, p) if extra_imp > 0 else 0.0

	if conguaglio:
		R_anno = ytd_imponibile + imponibile
		g_anno = ytd_giorni + giorni
		imposta_anno = imposta_annua_effettiva(R_anno, g_anno, p, tempo_determinato, altre_detrazioni)
		irpef = imposta_anno - ytd_irpef
	else:
		R_anno = ytd_imponibile + imponibile
		g_anno = ytd_giorni + giorni
		irpef = imposta_ord + imposta_extra

	bonus_pct = percentuale_bonus_cuneo(Ra, p) if Ra else 0.0
	bonus = round(bonus_pct * ordinario, 2) if bonus_pct else 0.0

	# addizionali regionale+comunale: saldo dell'anno scorso in 11 rate (gen–nov); il saldo
	# dell'anno corrente si calcola a dicembre e viene trattenuto l'anno dopo
	rata_addizionali = 0.0
	if addizionali_saldo_precedente and 1 <= mese <= 11:
		rata_addizionali = addizionali_saldo_precedente / 11
	addizionali_anno = R_anno * addizionali_pct / 100 if conguaglio else 0.0

	tfr = lordo / _f(p, "tfr_divisor", 13.5) * (1 - _f(p, "tfr_fund_contribution") / 100)
	inps_az = lordo * _f(p, "inps_employer_rate") / 100
	altri_az = lordo * _f(p, "employer_other_rate") / 100
	inail = lordo * _f(p, "inail_rate") / 100

	return {
		"lordo": round(lordo, 2),
		"inps_lavoratore": round(inps_lav, 2),
		"imponibile_fiscale": round(imponibile, 2),
		"irpef": round(irpef, 2),
		"bonus_cuneo": round(bonus, 2),
		"rata_addizionali": round(rata_addizionali, 2),
		"addizionali_anno": round(addizionali_anno, 2),
		"netto": round(lordo - inps_lav - irpef - rata_addizionali + bonus, 2),
		"tfr": round(tfr, 2),
		"inps_azienda": round(inps_az, 2),
		"altri_contributi_azienda": round(altri_az, 2),
		"inail": round(inail, 2),
		"costo_azienda": round(lordo + inps_az + altri_az + inail + tfr, 2),
		"reddito_annualizzato": round(Ra, 2),
		"warnings": warnings,
	}
