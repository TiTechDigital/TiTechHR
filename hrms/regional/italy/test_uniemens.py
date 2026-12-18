"""Il flusso UniEmens deve passare lo schema ufficiale INPS (serve il pacchetto xmlschema: pip install xmlschema)."""
import importlib.util
import pathlib

HERE = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location("uniemens", HERE / "uniemens.py")
u = importlib.util.module_from_spec(spec)
spec.loader.exec_module(u)

MITT = {"tipo": 1, "cf_persona": "RSSMRA80A01H501U", "rag_soc": "Prova Srl", "cf": "02829190038", "cf_software": "02829190038"}
AZ = {"cf": "02829190038", "rag_soc": "Prova Società à Responsabilità Limitata", "matricola": "1234567890"}
LAV = [
	{"cf": "RSSMRA80A01H501U", "cognome": "Rossi", "nome": "Mario", "qualifica": "impiegato", "imponibile": 1537.4, "contributo_lavoratore": 141.29, "giorni": 26},
	{"cf": "VRDLGU85M01F205X", "cognome": "D'Angelo", "nome": "Maria Luisa", "qualifica": "operaio", "contratto": "determinato", "imponibile": 1200, "contributo_lavoratore": 110.28, "giorni": 22},
]


def _schema():
	import xmlschema

	return xmlschema.XMLSchema(str(next((HERE / "schemi").glob("UniEMENSind-*.xsd"))))


def test_flusso_valido_contro_lo_schema_inps():
	xml = u.costruisci("2026-11", MITT, AZ, LAV)
	errori = [str(e.reason)[:160] + " @ " + str(e.path) for e in _schema().iter_errors(xml)]
	assert not errori, errori


def test_importi_e_testi_nel_formato_dello_schema():
	assert u._virgola(141.29) == "141,29" and u._virgola(110.2) == "110,2" and u._virgola(0) == "0"
	assert u._euro_interi(1537.4) == "1537" and u._euro_interi(1537.5) == "1538"
	assert u._maiuscolo("Società à Responsabilità") == "SOCIETA A RESPONSABILITA"
	xml = u.costruisci("2026-11", MITT, AZ, LAV)
	assert "<NumLavoratori>2</NumLavoratori>" in xml and 'Composizione="CP"' in xml


def test_mese_non_valido():
	try:
		u.costruisci("2026-13", MITT, AZ, LAV)
	except ValueError:
		return
	raise AssertionError("doveva fallire")
