"""Collegamento tra il motore paghe italiano e la busta paga di TiTech HR.

Le due funzioni sono registrate in `regional_overrides` (hooks.py) per l'Italia e
sostituiscono i punti di aggancio `apply_regional_deductions` e
`apply_regional_employer_contributions` della busta paga.
"""

import datetime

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

TRIMP = "Trasferta (parte imponibile)"  # eccedenza sul limite esente: variabile, soggetta a INPS e IRPEF
INDEN = "Indennità INPS/INAIL anticipata"  # malattia, maternità, infortunio: imponibile IRPEF, senza INPS
INTEG = "Integrazione assenze a carico azienda"  # parte pagata dall'azienda nei giorni di assenza: retribuzione ordinaria
TRATT = "Trattenuta assenze (malattia, maternità, infortunio)"  # toglie la retribuzione dei giorni di assenza
RECUP = "Recupero bonus e trattamento integrativo"  # somme non spettanti, in 10 rate se sopra 60 euro

MY_EARNINGS = (C13, C14, BONUS, TI, TRIMP, INDEN, INTEG)
EXEMPT = (TRASF,)
VARIABLE = (STRAO, TRIMP)
MY_DEDUCTIONS = (INPS, IRPEF, ADD, TRATT, RECUP)
MY_EMPLOYER = (E_INPS, E_ALTRI, E_INAIL, E_TFR)


def get_params() -> dict:
	s = frappe.get_cached_doc("Italy Payroll Settings")
	return {df.fieldname: s.get(df.fieldname) for df in s.meta.fields if df.fieldtype in ("Float", "Currency", "Int", "Check")}


# aliquote per cliente (azienda): se il campo dell'azienda è compilato vale al posto di quello generale
COMPANY_OVERRIDES = {
	"it_inps_azienda_rate": "inps_employer_rate",
	"it_altri_contributi_rate": "employer_other_rate",
	"it_inail_rate": "inail_rate",
	"it_divisore_orario": "overtime_divisor",
	"it_magg_straordinario": "overtime_surcharge_pct",
}


# chiavi del profilo CCNL (doctype Italy CCNL Profile) che entrano nei parametri
PROFILE_KEYS = (
	"overtime_divisor", "overtime_surcharge_pct", "overtime_pct_oltre", "overtime_pct_festivo", "overtime_pct_notturno", "integr_netta",
	"mal_integr_carenza_pct", "mal_carenza_eventi_max", "mal_integr_carenza_pct_ev3", "mal_integr_carenza_pct_ev4", "mal_integr_pct_1",
	"mal_integr_pct_2", "mat_integr_pct", "inf_integr_pct", "inf_integr_pct_2",
)


def params_for_company(company: str | None) -> dict:
	p = get_params()
	if not company:
		return p
	# se i campi dell'azienda non esistono ancora nel database (migrazione non fatta), si usano i valori generali
	meta = frappe.get_meta("Company")
	fields = [f for f in COMPANY_OVERRIDES if meta.has_field(f)]
	if meta.has_field("it_ccnl_profilo"):
		fields = fields + ["it_ccnl_profilo"]
	values = (frappe.db.get_value("Company", company, fields, as_dict=True) or {}) if fields else {}
	for field, key in COMPANY_OVERRIDES.items():
		v = flt(values.get(field))
		# un campo numerico lasciato vuoto è salvato come 0 nel database: 0 vuol dire "usa il valore generale", non "aliquota zero"
		if v:
			p[key] = v
	nome_profilo = values.get("it_ccnl_profilo")
	if nome_profilo and frappe.db.exists("Italy CCNL Profile", nome_profilo):
		profilo = frappe.get_cached_doc("Italy CCNL Profile", nome_profilo)
		for key in PROFILE_KEYS:
			v = profilo.get(key)
			# il valore proprio dell'azienda o delle impostazioni, se c'è, vince
			if v not in (None, "") and p.get(key) in (None, "", 0, 0.0):
				p[key] = flt(v)
				p["_profilo_ccnl"] = nome_profilo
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


def _amount(slip, component: str) -> float:
	return sum(flt(d.amount) for d in slip.get("earnings") if d.salary_component == component)


# tipo di richiesta di assenza (Leave Type) -> tipo di assenza indennizzata
LEAVE_TO_ABSENCE = {"Malattia": "malattia", "Congedo di maternità": "maternita", "Infortunio sul lavoro": "infortunio"}


def _days_from_leaves(slip) -> dict:
	"""Giorni di calendario di malattia, maternità e infortunio dalle richieste approvate (Leave Application) e giorni
	già trascorsi nello stesso evento (richieste consecutive), per ciascun tipo. L'INPS conta i giorni di calendario."""
	start, end = getdate(slip.start_date), getdate(slip.end_date)
	out = {}
	for leave_type, tipo in LEAVE_TO_ABSENCE.items():
		rows = frappe.db.sql(
			"""select from_date, to_date from `tabLeave Application`
			where employee=%s and leave_type=%s and docstatus=1 and status='Approved' and from_date<=%s
			order by from_date""",
			(slip.employee, leave_type, end),
		)
		days = set()
		intervals = []
		for a, b in rows:
			a, b = getdate(a), getdate(b)
			intervals.append((a, b))
			lo, hi = max(a, start), min(b, end)
			d = lo
			while d <= hi:
				days.add(d)
				d += datetime.timedelta(days=1)
		if not days:
			continue
		# l'evento comincia dove finisce la catena di richieste consecutive che arriva fino al primo giorno del periodo
		cursor = min(days)
		moved = True
		while moved:
			moved = False
			for a, b in intervals:
				if a < cursor <= b + datetime.timedelta(days=1) and a < cursor:
					cursor = a
					moved = True
		# numero dell'evento nell'anno: richieste consecutive formano un solo evento
		eventi = []
		for a, b in sorted(intervals):
			if eventi and a <= eventi[-1][1] + datetime.timedelta(days=1):
				eventi[-1][1] = max(eventi[-1][1], b)
			else:
				eventi.append([a, b])
		inizio = cursor
		n = sum(1 for a, _b in eventi if a.year == inizio.year and a <= inizio) or 1
		out[tipo] = {"giorni": len(days), "prec": max(0, (min(days) - cursor).days), "evento": n}
	return out


def _prepare_variable_rows(slip, p: dict) -> dict:
	"""Straordinari, trasferte e assenze indennizzate: crea le righe a partire dai campi del cedolino.

	Restituisce {"trattenuta": importo tolto dalla retribuzione, "avvisi": [...]}. Se un campo è vuoto la riga non c'è;
	i parametri mancanti non vengono inventati: si lascia un avviso invece di calcolare."""
	avvisi = []
	base = _gross_parts(slip)[0]  # solo la retribuzione ricorrente della struttura (le righe nostre sono escluse)

	ore = {
		"feriale": flt(slip.get("it_ore_straordinario")), "oltre": flt(slip.get("it_ore_straordinario_oltre")),
		"festivo": flt(slip.get("it_ore_festivo")), "notturno": flt(slip.get("it_ore_notturno")),
	}
	if any(h > 0 for h in ore.values()):
		div = flt(p.get("overtime_divisor"))
		magg = {
			"feriale": p.get("overtime_surcharge_pct"), "oltre": p.get("overtime_pct_oltre"),
			"festivo": p.get("overtime_pct_festivo"), "notturno": p.get("overtime_pct_notturno"),
		}
		magg = {k: flt(v) or None for k, v in magg.items()}  # vuoto è salvato come 0: maggiorazione non indicata, non "0 %"
		if p.get("_profilo_ccnl"):
			avvisi.append("Straordinario calcolato con i valori del profilo «%s»: confermarli con il testo del contratto." % p["_profilo_ccnl"])
		mancanti = [k for k, h in ore.items() if h > 0 and magg.get(k) is None]
		if div <= 0:
			avvisi.append("Straordinario non calcolato: nell'azienda mancano il divisore orario e la maggiorazione del CCNL.")
		else:
			if mancanti:
				avvisi.append("Straordinario: manca la maggiorazione per le ore %s (si compila nel profilo CCNL): quelle ore non sono pagate." % ", ".join(mancanti))
			_set_row(slip, "earnings", STRAO, engine.straordinario_scaglioni(base, div, ore, magg))

	importo = flt(slip.get("it_trasferta_importo"))
	rimborsi = TRASFERTA_RIMBORSI.get(slip.get("it_trasferta_rimborsi") or "", "")
	esente, imponibile = engine.trasferta(importo, flt(slip.get("it_giorni_trasferta_italia")), flt(slip.get("it_giorni_trasferta_estero")), p, rimborsi)
	if importo > 0 and not (flt(slip.get("it_giorni_trasferta_italia")) or flt(slip.get("it_giorni_trasferta_estero"))):
		avvisi.append("Trasferta: indicare i giorni in Italia o all'estero, altrimenti tutto l'importo è imponibile.")
	if importo > 0:
		_set_row(slip, "earnings", TRASF, esente)
	_set_row(slip, "earnings", TRIMP, imponibile)

	div_g = flt(p.get("ass_divisore")) or 30.0
	paga_g = base / div_g if div_g else 0.0  # retribuzione di un giorno, senza ratei: è quella che l'azienda non paga
	emp = frappe.get_cached_doc("Employee", slip.employee)
	mensilita = cint(emp.get("it_mensilita") or 13)
	operaio = (emp.get("it_qualifica") or "").startswith("Blue")
	trattenuta = indennita = integrazione = 0.0
	slip.it_indennita_malattia = slip.it_indennita_maternita = 0.0
	# se i giorni non sono scritti sul cedolino si prendono dalle richieste di assenza approvate
	da_richieste = _days_from_leaves(slip)
	for tipo, campo in (("malattia", "malattia"), ("maternita", "maternita"), ("infortunio", "infortunio")):
		if not flt(slip.get("it_giorni_" + campo)) and tipo in da_richieste:
			slip.set("it_giorni_" + campo, da_richieste[tipo]["giorni"])
			slip.set("it_giorni_%s_prec" % campo, da_richieste[tipo]["prec"])
			if tipo == "malattia" and not cint(slip.get("it_malattia_evento_n")):
				slip.set("it_malattia_evento_n", da_richieste[tipo]["evento"])
	start = getdate(slip.start_date)
	# rapporto netto/lordo e incidenza IRPEF della retribuzione ordinaria: servono quando il contratto garantisce una % della retribuzione netta
	m = engine.calcola_mese(p, lordo=base, giorni=365 / 12, mese=getdate(slip.end_date).month) if base > 0 else {}
	r_netto = (base - m.get("inps_lavoratore", 0.0) - m.get("irpef", 0.0)) / base if base > 0 else 1.0
	tau = m.get("irpef", 0.0) / base if base > 0 else 0.0
	for tipo, campo in (("malattia", "malattia"), ("maternita", "maternita"), ("infortunio", "infortunio")):
		g = flt(slip.get("it_giorni_" + campo))
		if g > 0:
			prec = flt(slip.get("it_giorni_%s_prec" % campo))
			# RMGG: la base è la retribuzione del mese prima dell'inizio dell'evento (qui si usa quella del cedolino);
			# per gli operai il divisore sono i giorni feriali di quel mese
			inizio_evento = start - datetime.timedelta(days=int(prec))
			mese_prec = (inizio_evento.replace(day=1) - datetime.timedelta(days=1))
			feriali = 26 if emp.get("it_part_time_verticale") else engine.giorni_feriali(mese_prec.year, mese_prec.month)
			rm = engine.rmgg(base, mensilita, operaio, div_g, feriali)
			pp = dict(p)
			if tipo == "malattia" and emp.get("it_tempo_determinato"):
				# a tempo determinato: giorni indennizzabili = giorni lavorati nei 12 mesi prima (minimo 30, massimo 180)
				joining = getdate(emp.date_of_joining) if emp.get("date_of_joining") else None
				lavorati = (inizio_evento - max(joining, inizio_evento - datetime.timedelta(days=365))).days if joining else 180
				pp["mal_max_giorni"] = max(30, min(180, lavorati))
			r = engine.assenza_indennizzata(tipo, g, prec, rm, pp, paga_trattenuta=paga_g,
				evento_n=cint(slip.get("it_malattia_evento_n")) or 1, r_netto=r_netto, tau=tau)
			if p.get("_profilo_ccnl") and (r["integrazione_azienda"] > 0):
				avvisi.append("Integrazione di %s calcolata con i valori del profilo «%s»: confermarli con il testo del contratto." % (tipo, p["_profilo_ccnl"]))
			trattenuta += r["trattenuta"]
			indennita += r["indennita_ente"]
			if tipo == "malattia":
				slip.it_indennita_malattia = round(r["indennita_ente"], 2)
			elif tipo == "maternita":
				slip.it_indennita_maternita = round(r["indennita_ente"], 2)
			integrazione += r["integrazione_azienda"]
	_set_row(slip, "earnings", INDEN, indennita)
	_set_row(slip, "earnings", INTEG, integrazione)
	return {"trattenuta": round(trattenuta, 2), "avvisi": avvisi}


TRASFERTA_RIMBORSI = {"Meals or lodging provided": "vitto_o_alloggio", "Meals and lodging provided": "vitto_e_alloggio"}


def _ytd(slip) -> dict:
	year_start = f"{getdate(slip.start_date).year}-01-01"
	res = frappe.db.sql(
		"""select coalesce(sum(it_imponibile_fiscale),0), coalesce(sum(it_irpef_trattenuta),0), coalesce(sum(it_giorni),0),
		coalesce(sum(it_lordo),0), coalesce(sum(it_trattamento_integrativo),0), coalesce(sum(it_acconto_comunale),0),
		coalesce(sum(it_bonus),0)
		from `tabSalary Slip`
		where employee=%s and docstatus<2 and name!=%s and start_date>=%s and start_date<%s""",
		(slip.employee, slip.name or "", year_start, slip.start_date),
	)[0]
	return {"imponibile": flt(res[0]), "irpef": flt(res[1]), "giorni": flt(res[2]), "lordo": flt(res[3]), "ti": flt(res[4]), "acconto": flt(res[5]), "bonus": flt(res[6])}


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


def _recupero_precedente(slip) -> tuple[float, float]:
	"""(residuo, rata) lasciati dall'ultimo cedolino precedente del dipendente (zero se non c'è nulla da recuperare)."""
	row = frappe.db.sql(
		"""select it_recupero_residuo, it_recupero_rata from `tabSalary Slip`
		where employee=%s and docstatus<2 and name!=%s and start_date<%s order by start_date desc limit 1""",
		(slip.employee, slip.name or "", slip.start_date),
	)
	return (flt(row[0][0]), flt(row[0][1])) if row else (0.0, 0.0)


def _saldo_prec_diviso(slip) -> tuple[float, float]:
	"""(regionale, comunale) del saldo addizionali dell'anno scorso, se i cedolini di dicembre li hanno registrati separati."""
	year = getdate(slip.start_date).year - 1
	row = frappe.db.sql(
		"""select coalesce(sum(it_addizionali_anno_reg),0), coalesce(sum(it_addizionali_anno_com),0) from `tabSalary Slip`
		where employee=%s and docstatus<2 and start_date>=%s and start_date<=%s""",
		(slip.employee, f"{year}-12-01", f"{year}-12-31"),
	)
	return (flt(row[0][0]), flt(row[0][1])) if row else (0.0, 0.0)


def calcola(slip, p: dict | None = None, variabili: dict | None = None) -> dict:
	p = p or params_for_company(slip.get("company"))
	variabili = variabili or {"trattenuta": 0.0, "avvisi": []}
	emp = frappe.get_cached_doc("Employee", slip.employee)
	mensilita = cint(emp.get("it_mensilita") or 13)
	joining = getdate(emp.date_of_joining) if emp.date_of_joining else None
	end = getdate(slip.end_date)

	ordinario, variabile, esente = _gross_parts(slip)
	variabile += _amount(slip, TRIMP)
	# retribuzione dei giorni di assenza indennizzata: tolta dalla base di INPS e IRPEF (le somme dell'ente e l'integrazione
	# aziendale rientrano con le loro righe)
	trattenuta = min(variabili["trattenuta"], ordinario)
	integrazione = _amount(slip, INTEG)
	indennita = _amount(slip, INDEN)
	ordinario = ordinario - trattenuta + integrazione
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
	rec_residuo, rec_rata = _recupero_precedente(slip)

	calc = engine.calcola_mese(
		p,
		lordo=ordinario + extra,
		extra_lordo=extra,
		esente=esente,
		indennita=indennita,
		ytd_bonus=ytd["bonus"],
		recupero_residuo=rec_residuo,
		recupero_rata=rec_rata,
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
		saldo_prec_reg=_saldo_prec_diviso(slip)[0],
		saldo_prec_com=_saldo_prec_diviso(slip)[1],
		# senza cedolini dell'anno scorso nel sistema (dipendente appena arrivato) si usa l'imponibile della sua CU
		imponibile_anno_precedente=_imponibile_anno_precedente(slip) or flt(emp.get("it_imponibile_anno_prec")),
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
	calc.update({"c13": round(c13, 2), "c14": round(c14, 2), "conguaglio": conguaglio, "giorni": _period_days(slip),
		"trattenuta_assenze": round(trattenuta, 2)})
	calc["warnings"] = list(calc["warnings"]) + list(variabili["avvisi"])
	return calc


def apply_regional_deductions(slip):
	"""Mensilità aggiuntive, INPS, IRPEF, bonus cuneo e addizionali."""
	if slip.docstatus == 2:
		return
	p = params_for_company(slip.get("company"))
	variabili = _prepare_variable_rows(slip, p)
	calc = calcola(slip, p, variabili)
	slip._it_calc = calc
	for w in calc["warnings"]:
		frappe.msgprint(w, indicator="orange", alert=True)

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
	_set_row(slip, "deductions", TRATT, calc["trattenuta_assenze"])
	_set_row(slip, "deductions", RECUP, calc["recupero_trattenuta"])

	slip.it_imponibile_fiscale = calc["imponibile_fiscale"]
	slip.it_irpef_trattenuta = calc["irpef"]
	slip.it_giorni = calc["giorni"]
	slip.it_addizionali_anno = calc["addizionali_anno"]
	slip.it_addizionali_anno_reg = calc["addizionali_anno_reg"]
	slip.it_addizionali_anno_com = calc["addizionali_anno_com"]
	# importi per l'F24 (codici 3802, 3848, 3847): solo se il dipendente ha aliquote regionale e comunale separate
	slip.it_f24_add_reg = calc["rata_addizionali_reg"]
	slip.it_f24_add_com_saldo = calc["rata_addizionali_com"]
	slip.it_f24_add_com_acconto = calc["acconto_comunale"]
	slip.it_lordo = calc["lordo"]
	# i totali con segno servono ai conguagli: quello che è stato dato meno quello da recuperare
	slip.it_trattamento_integrativo = calc["trattamento_integrativo_netto"]
	slip.it_bonus = calc["bonus_cuneo_netto"]
	slip.it_recupero_residuo = calc["recupero_residuo"]
	slip.it_recupero_rata = calc["recupero_rata"]
	slip.it_acconto_comunale = calc["acconto_comunale"]


def apply_regional_employer_contributions(slip):
	"""Contributi a carico azienda e TFR: righe informative, non entrano nel netto."""
	calc = getattr(slip, "_it_calc", None) or calcola(slip)
	_set_row(slip, "employer_contributions", E_INPS, calc["inps_azienda"])
	_set_row(slip, "employer_contributions", E_ALTRI, calc["altri_contributi_azienda"])
	_set_row(slip, "employer_contributions", E_INAIL, calc["inail"])
	_set_row(slip, "employer_contributions", E_TFR, calc["tfr"])
