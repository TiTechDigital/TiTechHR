"""Prova di get_employee_email senza Frappe: pytest hrms/utils/test_employee_email.py
Su alcuni siti i nomi utente sono codici casuali: la funzione non deve mai restituire un valore che non è un indirizzo email."""

import pathlib
import types

SRC = (pathlib.Path(__file__).parent / "__init__.py").read_text()
A = SRC.index("def get_employee_email")
FN = SRC[A : SRC.index("\n\n\n", A)]


def run(emp, user_email=None):
	fr = types.SimpleNamespace(
		db=types.SimpleNamespace(get_value=lambda dt, name, fields=None, as_dict=False: types.SimpleNamespace(**emp) if dt == "Employee" else user_email)
	)
	ns = {"frappe": fr}
	exec(FN, ns)
	return ns["get_employee_email"]("E1")


BASE = dict(prefered_email=None, user_id=None, company_email=None, personal_email=None)


def test_utente_con_nome_codificato_usa_l_email_dell_utente():
	assert run(dict(BASE, user_id="lhpt8goauj"), "demo@x.it") == "demo@x.it"


def test_utente_che_e_gia_una_email():
	assert run(dict(BASE, user_id="a@b.it")) == "a@b.it"


def test_preferita_valida_vince_e_codice_ignorato():
	assert run(dict(BASE, prefered_email="p@x.it", user_id="abc"), "u@x.it") == "p@x.it"
	assert run(dict(BASE, prefered_email="abc", user_id="u1"), "u@x.it") == "u@x.it"


def test_solo_email_aziendale_o_nessuna():
	assert run(dict(BASE, company_email="c@x.it")) == "c@x.it"
	assert run(dict(BASE, user_id="codice")) is None
