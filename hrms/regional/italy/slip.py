"""Collegamento tra il motore paghe italiano e la busta paga di TiTech HR.

Le due funzioni sono registrate in `regional_overrides` (hooks.py) per l'Italia e
sostituiscono i punti di aggancio `apply_regional_deductions` e
`apply_regional_employer_contributions` della busta paga.
"""

import frappe
from frappe.utils import cint, date_diff, flt, get_last_day, getdate

from hrms.regional.italy import engine

# nomi dei componenti creati da setup.py
RB = "Retribuzione base"
C13 = "Tredicesima"
C14 = "Quattordicesima"
BONUS = "Bonus cuneo fiscale (somma esente)"
INPS = "INPS lavoratore"
IRPEF = "IRPEF"
ADD = "Addizionali regionale e comunale"
E_INPS = "INPS azienda"
E_ALTRI = "Altri contributi azienda"
E_INAIL = "INAIL"
E_TFR = "TFR (accantonamento)"
TI = "Trattamento integrativo"
STRAO = "Straordinario"  # voce variabile: tassata all'aliquota marginale, non entra nella base della 13ª/14ª
TRASF = "Trasferta esente"  # importo esente da INPS e IRPEF: va solo nel netto

MY_EARNINGS = (C13, C14, BONUS, TI)
EXEMPT = (TRASF,)
VARIABLE = (STRAO,)
MY_DEDUCTIONS = (INPS, IRPEF, ADD)
MY_EMPLOYER = (E_INPS, E_ALTRI, E_INAIL, E_TFR)


def get_params() -> dict:
	s = frappe.get_cached_doc("Italy Payroll Settings")
	return {df.fieldname: s.get(df.fieldname) for df in s.meta.fields if df.fieldtype in ("Float", "Currency", "Int", "Check")}


# aliquote per cliente (azienda): se il campo dell'azienda è compilato vale al posto di quello generale
COMPANY_OVERRIDES = {
	"it_inps_azienda_rate": "inps_employer_rate",
	"it_altri_contributi_rate": "employer_other_rate",
	"it_inail_rate": "inail_rate",
}


def params_for_company(company: str | None) -> dict:
	p = get_params()
	if not company:
		return p
	# se i campi dell'azienda non esistono ancora nel database (migrazione non fatta), si usano i valori generali
	meta = frappe.get_meta("Company")
	fields = [f for f in COMPANY_OVERRIDES if meta.has_field(f)]
	values = (frappe.db.get_value("Company", company, fields, as_dict=True) or {}) if fields else {}
	for field, key in COMPANY_OVERRIDES.items():
		v = values.get(field)
		if v not in (None, ""):
			p[key] = flt(v)
	return p


def _set_row(slip, table: str, component: str, amount: float, default_amount=None):
	"""Imposta (o sostituisce) la riga di un componente, senza duplicarla."""
	slip.set(table, [d for d in slip.get(table) if d.salary_component != component])
	if not flt(amount) and not flt(default_amount):
		return
	comp = frappe.get_cached_doc("Salary Component", component)
	row = slip.append(table)
	row.salary_component = component
	row.abbr = comp.salary_component_abbr
	row.amount = flt(amount, 2)
	row.default_amount = flt(default_amount if default_amount is not None else amount, 2)
	row.depends_on_payment_days = 0
	row.do_not_include_in_total = 0
	row.statistical_component = 0


def _period_days(slip) -> float:
	"""Giorni del periodo per il calcolo fiscale.

	Un mese intero vale 365/12 giorni, così la ritenuta è uguale tutti i mesi (come nei
	software paghe); un mese parziale (assunzione o cessazione) vale i giorni effettivi.
	"""
	start = getdate(slip.start_date)
	end = getdate(slip.end_date)
	full_month = start.day == 1 and end == getdate(get_last_day(start))
	joining = getdate(slip.joining_date) if slip.joining_date else None
	relieving = getdate(slip.relieving_date) if slip.relieving_date else None
	if joining and joining > start:
		start = joining
		full_month = False
	if relieving and relieving < end:
		end = relieving
		full_month = False
	if full_month:
		return 365 / 12
	return float(max(0, date_diff(end, start) + 1))


def _months_worked_in_year(slip, joining) -> int:
	end = getdate(slip.end_date)
	if joining and joining.year == end.year:
		return max(1, min(12, end.month - joining.month + 1))
	return 12


def _gross_parts(slip) -> tuple[float, float, float]:
	"""(ordinario, variabile, esente) del periodo: righe della struttura, senza i componenti aggiunti da noi.

	Ordinario: voci ricorrenti (annualizzate, base della 13ª/14ª). Variabile: straordinari e simili (tassati
	all'aliquota marginale, fuori dalla base della 13ª/14ª). Esente: solo nel netto, fuori da INPS e IRPEF.
	"""
	ordinario = variabile = esente = 0.0
	for d in slip.get("earnings"):
		if d.salary_component in MY_EARNINGS or d.do_not_include_in_total:
			continue
		amount = flt(slip.get_amount_based_on_payment_days(d)[0])
		if d.salary_component in EXEMPT:
			esente += amount
		elif d.salary_component in VARIABLE:
			variabile += amount
		else:
			ordinario += amount
	return ordinario, variabile, esente


def _ordinary_gross(slip) -> float:
	return _gross_parts(slip)[0]


def _ytd(slip) -> dict:
	year_start = f"{getdate(slip.start_date).year}-01-01"
	res = frappe.db.sql(
		"""select coalesce(sum(it_imponibile_fiscale),0), coalesce(sum(it_irpef_trattenuta),0), coalesce(sum(it_giorni),0),
		coalesce(sum(it_lordo),0), coalesce(sum(it_trattamento_integrativo),0), coalesce(sum(it_acconto_comunale),0)
		from `tabSalary Slip`
		where employee=%s and docstatus<2 and name!=%s and start_date>=%s and start_date<%s""",
		(slip.employee, slip.name or "", year_start, slip.start_date),
	)[0]
	return {"imponibile": flt(res[0]), "irpef": flt(res[1]), "giorni": flt(res[2]), "lordo": flt(res[3]), "ti": flt(res[4]), "acconto": flt(res[5])}


def _imponibile_anno_precedente(slip) -> float:
	year = getdate(slip.start_date).year - 1
	val = frappe.db.sql(
		"""select coalesce(sum(it_imponibile_fiscale),0) from `tabSalary Slip`
		where employee=%s and docstatus<2 and start_date>=%s and start_date<=%s""",
		(slip.employee, f"{year}-01-01", f"{year}-12-31"),
	)[0][0]
	return flt(val)


def _addizionali_saldo_precedente(slip) -> float:
	year = getdate(slip.start_date).year - 1
	val = frappe.db.sql(
		"""select coalesce(sum(it_addizionali_anno),0) from `tabSalary Slip`
		where employee=%s and docstatus<2 and start_date>=%s and start_date<=%s""",
		(slip.employee, f"{year}-12-01", f"{year}-12-31"),
	)[0][0]
	return flt(val)


def calcola(slip) -> dict:
	p = params_for_company(slip.get("company"))
	emp = frappe.get_cached_doc("Employee", slip.employee)
	mensilita = cint(emp.get("it_mensilita") or 13)
	joining = getdate(emp.date_of_joining) if emp.date_of_joining else None
	end = getdate(slip.end_date)

	ordinario, variabile, esente = _gross_parts(slip)
	extra = 0.0
	c13 = c14 = 0.0
	if end.month == 12 and mensilita >= 13:
		c13 = ordinario * _months_worked_in_year(slip, joining) / 12
	if end.month == 6 and mensilita >= 14:
		c14 = ordinario * (12 if not joining or (end.year - joining.year) >= 1 else max(1, end.month - joining.month + 1)) / 12
	extra = c13 + c14 + variabile

	relieving = getdate(slip.relieving_date) if slip.relieving_date else None
	conguaglio = end.month == 12 or bool(relieving and relieving <= end)
	ytd = _ytd(slip)

	calc = engine.calcola_mese(
		p,
		lordo=ordinario + extra,
		extra_lordo=extra,
		esente=esente,
		giorni=_period_days(slip),
		ytd_imponibile=ytd["imponibile"],
		ytd_irpef=ytd["irpef"],
		ytd_giorni=ytd["giorni"],
		conguaglio=conguaglio,
		tempo_determinato=bool(emp.get("it_tempo_determinato")),
		altre_detrazioni=flt(emp.get("it_altre_detrazioni")),
		addizionali_pct=flt(emp.get("it_addizionali_pct")),
		addizionale_reg_pct=flt(emp.get("it_addizionale_regionale_pct")),
		addizionale_com_pct=flt(emp.get("it_addizionale_comunale_pct")),
		addizionale_com_pct_prec=flt(emp.get("it_addizionale_comunale_pct_prec")),
		addizionali_saldo_precedente=_addizionali_saldo_precedente(slip),
		imponibile_anno_precedente=_imponibile_anno_precedente(slip),
		mese=end.month,
		ytd_lordo=ytd["lordo"],
		ytd_ti=ytd["ti"],
		ytd_acconto=ytd["acconto"],
		famiglia={
			"coniuge": bool(emp.get("it_coniuge_a_carico")),
			"figli_21": cint(emp.get("it_figli_21_a_carico")),
			"altri": cint(emp.get("it_altri_familiari_a_carico")),
			"figli_totali": cint(emp.get("it_figli_totali_a_carico")),
			"quota_figli": flt(emp.get("it_quota_figli_pct")) if emp.get("it_quota_figli_pct") not in (None, "") else 50.0,
			"quota_altri": flt(emp.get("it_quota_altri_pct")) if emp.get("it_quota_altri_pct") not in (None, "") else 100.0,
		},
	)
	calc.update({"c13": round(c13, 2), "c14": round(c14, 2), "conguaglio": conguaglio, "giorni": _period_days(slip)})
	return calc


def apply_regional_deductions(slip):
	"""Mensilità aggiuntive, INPS, IRPEF, bonus cuneo e addizionali."""
	if slip.docstatus == 2:
		return
	calc = calcola(slip)
	slip._it_calc = calc

	_set_row(slip, "earnings", C13, calc["c13"])
	_set_row(slip, "earnings", C14, calc["c14"])
	_set_row(slip, "earnings", BONUS, calc["bonus_cuneo"])
	_set_row(slip, "earnings", TI, calc["trattamento_integrativo"])
	# il lordo comprende ora anche mensilità aggiuntive e somma esente
	slip.gross_pay = slip.get_component_totals("earnings", depends_on_payment_days=1)
	slip.base_gross_pay = flt(flt(slip.gross_pay) * flt(slip.exchange_rate), slip.precision("base_gross_pay"))

	_set_row(slip, "deductions", INPS, calc["inps_lavoratore"])
	_set_row(slip, "deductions", IRPEF, calc["irpef"])
	_set_row(slip, "deductions", ADD, calc["rata_addizionali"] + calc["acconto_comunale"])

	slip.it_imponibile_fiscale = calc["imponibile_fiscale"]
	slip.it_irpef_trattenuta = calc["irpef"]
	slip.it_giorni = calc["giorni"]
	slip.it_addizionali_anno = calc["addizionali_anno"]
	slip.it_lordo = calc["lordo"]
	slip.it_trattamento_integrativo = calc["trattamento_integrativo"]
	slip.it_acconto_comunale = calc["acconto_comunale"]


def apply_regional_employer_contributions(slip):
	"""Contributi a carico azienda e TFR: righe informative, non entrano nel netto."""
	calc = getattr(slip, "_it_calc", None) or calcola(slip)
	_set_row(slip, "employer_contributions", E_INPS, calc["inps_azienda"])
	_set_row(slip, "employer_contributions", E_ALTRI, calc["altri_contributi_azienda"])
	_set_row(slip, "employer_contributions", E_INAIL, calc["inail"])
	_set_row(slip, "employer_contributions", E_TFR, calc["tfr"])
