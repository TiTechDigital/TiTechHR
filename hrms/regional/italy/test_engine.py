"""Test del motore paghe italiano (senza Frappe): pytest hrms/regional/italy/test_engine.py"""

import importlib.util
import pathlib

spec = importlib.util.spec_from_file_location("engine", pathlib.Path(__file__).with_name("engine.py"))
e = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e)

P = dict(
	irpef_limit_1=28000, irpef_rate_1=23, irpef_limit_2=50000, irpef_rate_2=33, irpef_rate_3=43,
	det_limit_1=15000, det_limit_2=28000, det_limit_3=50000, det_max=1955, det_min=690, det_min_tempo_det=1380,
	det_base=1910, det_extra=45, det_bonus_amount=65, det_bonus_from=25000, det_bonus_to=35000,
	cuneo_bonus_limit_1=8500, cuneo_bonus_rate_1=7.1, cuneo_bonus_limit_2=15000, cuneo_bonus_rate_2=5.3,
	cuneo_bonus_limit_3=20000, cuneo_bonus_rate_3=4.8,
	cuneo_detr_from=20000, cuneo_detr_full_to=32000, cuneo_detr_to=40000, cuneo_detr_amount=1000,
	inps_employee_rate=9.19, inps_employee_extra=0, inps_employer_rate=23.81, employer_other_rate=0, inail_rate=0,
	inps_ceiling=122295, tfr_divisor=13.5, tfr_fund_contribution=0.5,
)


def near(a, b, tol=0.01):
	assert abs(a - b) <= tol, (a, b)


def test_irpef_scaglioni():
	near(e.irpef_lorda(0, P), 0)
	near(e.irpef_lorda(28000, P), 6440)
	near(e.irpef_lorda(30000, P), 6440 + 2000 * 0.33)
	near(e.irpef_lorda(60000, P), 6440 + 22000 * 0.33 + 10000 * 0.43)


def test_detrazione_lavoro_dipendente():
	near(e.detrazione_lavoro_dipendente(10000, P), 1955)
	near(e.detrazione_lavoro_dipendente(15000, P), 1955)
	near(e.detrazione_lavoro_dipendente(10000, P, tempo_determinato=True), 1955)
	near(e.detrazione_lavoro_dipendente(28000, P), 1910 + 65)
	near(e.detrazione_lavoro_dipendente(40000, P), 1910 * 10000 / 22000)
	near(e.detrazione_lavoro_dipendente(50000, P), 0)
	near(e.detrazione_lavoro_dipendente(60000, P), 0)


def test_detrazione_continua_alle_soglie():
	near(e.detrazione_lavoro_dipendente(15000.01, P), e.detrazione_lavoro_dipendente(15000, P), 0.1)
	near(e.detrazione_lavoro_dipendente(20000.0, P), 1910 + 45 * 8 / 13)


def test_cuneo():
	near(e.percentuale_bonus_cuneo(8000, P), 0.071)
	near(e.percentuale_bonus_cuneo(12000, P), 0.053)
	near(e.percentuale_bonus_cuneo(19000, P), 0.048)
	near(e.percentuale_bonus_cuneo(21000, P), 0)
	near(e.ulteriore_detrazione_cuneo(20000, P), 0)
	near(e.ulteriore_detrazione_cuneo(28000, P), 1000)
	near(e.ulteriore_detrazione_cuneo(36000, P), 500)
	near(e.ulteriore_detrazione_cuneo(40000, P), 0)


def test_mese_ordinario():
	r = e.calcola_mese(P, 2500, 30)
	near(r["inps_lavoratore"], 2500 * 0.0919)
	near(r["imponibile_fiscale"], 2500 - 229.75)
	assert 0 < r["irpef"] < r["imponibile_fiscale"]
	near(r["netto"], r["lordo"] - r["inps_lavoratore"] - r["irpef"] + r["bonus_cuneo"])
	near(r["tfr"], 2500 / 13.5 * 0.995)
	near(r["inps_azienda"], 2500 * 0.2381)


def test_bonus_cuneo_redditi_bassi():
	r = e.calcola_mese(P, 1000, 30)  # circa 12.000 annui
	assert r["bonus_cuneo"] > 0
	assert e.calcola_mese(P, 3000, 30)["bonus_cuneo"] == 0


def test_conguaglio_riallinea_a_imposta_annua():
	"""Dodici mesi uguali: la somma delle ritenute con conguaglio a dicembre = imposta annua effettiva."""
	lordo, ytd_imp, ytd_irpef, ytd_g = 2500.0, 0.0, 0.0, 0.0
	for m, giorni in zip(range(1, 13), [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]):
		r = e.calcola_mese(P, lordo, giorni, ytd_imponibile=ytd_imp, ytd_irpef=ytd_irpef, ytd_giorni=ytd_g,
			conguaglio=(m == 12), mese=m)
		ytd_imp += r["imponibile_fiscale"]; ytd_irpef += r["irpef"]; ytd_g += giorni
	atteso = e.imposta_annua_effettiva(ytd_imp, 365, P)
	near(ytd_irpef, atteso, 0.05)


def test_tredicesima_tassata_ad_aliquota_marginale():
	r = e.calcola_mese(P, 5000, 31, extra_lordo=2500)
	senza = e.calcola_mese(P, 2500, 31)
	assert r["irpef"] > senza["irpef"]


def test_addizionali_rate():
	r = e.calcola_mese(P, 2500, 31, addizionali_saldo_precedente=550, mese=3)
	near(r["rata_addizionali"], 50)
	assert e.calcola_mese(P, 2500, 31, addizionali_saldo_precedente=550, mese=12)["rata_addizionali"] == 0
	dic = e.calcola_mese(P, 2500, 31, ytd_imponibile=25000, addizionali_pct=2.0, conguaglio=True, mese=12)
	near(dic["addizionali_anno"], (25000 + dic["imponibile_fiscale"]) * 0.02)
