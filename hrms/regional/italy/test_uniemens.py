"""Il flusso UniEmens deve passare lo schema ufficiale INPS (serve il pacchetto xmlschema: pip install xmlschema)."""
import datetime
import importlib.util
import pathlib

HERE = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location("uniemens", HERE / "uniemens.py")
u = importlib.util.module_from_spec(spec)
spec.loader.exec_module(u)

MITT = {"tipo": 1, "cf_persona": "RSSMRA80A01H501U", "rag_soc": "Prova Srl", "cf": "02829190038", "cf_software": "02829190038"}
AZ = {"cf": "02829190038", "rag_soc": "Prova Società à Responsabilità Limitata", "matricola": "1234567890", "codice_contratto": "114"}
BASE = {"cf": "RSSMRA80A01H501U", "cognome": "Rossi", "nome": "Mario", "qualifica": "impiegato", "imponibile": 1537.4, "contributo": 508.9, "retrib_teorica": 1537,
	"mensilita": 13, "orario_settimanale": 40, "tipo_retr_mal": 1}
D = datetime.date


def _schema():
	import xmlschema

	return xmlschema.XMLSchema(str(next((HERE / "schemi").glob("UniEMENSind-*.xsd"))))


def _valido(lavoratori, mese="2026-11"):
	xml = u.costruisci(mese, MITT, AZ, lavoratori)
	errori = [str(e.reason)[:170] + " @ " + str(e.path) for e in _schema().iter_errors(xml)]
	assert not errori, errori
	return xml


def test_caso_ordinario():
	xml = _valido([BASE, dict(BASE, cf="VRDLGU85M01F205X", cognome="D'Angelo", nome="Maria Luisa", qualifica="operaio", contratto="determinato")])
	assert "<NumLavoratori>2</NumLavoratori>" in xml and 'Composizione="CP"' in xml and "<CodiceContratto>114</CodiceContratto>" in xml
	assert "<NumMensilita>13000</NumMensilita>" in xml and "<OrarioContrattuale>4000</OrarioContrattuale>" in xml and "<GiorniRetribuiti>26</GiorniRetribuiti>" in xml


def test_assunzione_e_cessazione_nel_mese():
	xml = _valido([dict(BASE, assunzione="2026-11-10"), dict(BASE, cf="VRDLGU85M01F205X", cognome="Verdi", nome="Luigi", cessazione="2026-11-20", tipo_cessazione="dimissioni")])
	assert "<GiornoAssunzione>10</GiornoAssunzione><TipoAssunzione>1</TipoAssunzione>" in xml
	assert "<GiornoCessazione>20</GiornoCessazione><TipoCessazione>1B</TipoCessazione>" in xml
	assert "<ForzaAziendale>1</ForzaAziendale>" in xml  # il cessato non è in forza a fine mese
	assert 'GG="9"' not in xml.split("<DenunciaIndividuale>")[1]  # prima dell'assunzione non ci sono giorni


def test_part_time_orizzontale_e_verticale():
	xml = _valido([dict(BASE, tempo_parziale={"tipo": "orizzontale", "percentuale": 50}, ore_contribuite=86.5, settimane_utili=2.16),
		dict(BASE, cf="VRDLGU85M01F205X", cognome="Verdi", nome="Luigi", tempo_parziale={"tipo": "verticale", "percentuale": 50, "percentuale_mese": 100}, ore_contribuite=173)])
	assert "<Qualifica2>P</Qualifica2>" in xml and "<Qualifica2>V</Qualifica2>" in xml and "<PercPartTime>5000</PercPartTime>" in xml
	assert "<PercPartTimeMese>10000</PercPartTimeMese>" in xml and "<OreContribuite>8650</OreContribuite>" in xml and "<SettimaneUtili>216</SettimaneUtili>" in xml


def test_apprendista():
	xml = _valido([dict(BASE, qualifica="apprendista", tipo_apprendistato="APPB")])
	assert "<Qualifica1>5</Qualifica1>" in xml and "<TipoApprendistato>APPB</TipoApprendistato>" in xml


def test_malattia_con_conguaglio_e_calendario():
	assenze = {D(2026, 11, g): "malattia" for g in range(9, 17)}  # 8 giorni consecutivi: evento lungo
	xml = _valido([dict(BASE, assenze=assenze, indennita_malattia=179.55)])
	assert "<Malattia><MalACredito><IndennitaMalattia>179,55</IndennitaMalattia></MalACredito></Malattia>" in xml
	assert "<CodiceEvento>MAL</CodiceEvento>" in xml and "<RispettoMinimale>N</RispettoMinimale>" in xml
	assert '<Giorno GG="10"><Lavorato>N</Lavorato><EventoGiorn><CodiceEventoGiorn>MAL</CodiceEventoGiorn></EventoGiorn></Giorno>' in xml
	assert "<TotaleACredito>180</TotaleACredito>" in xml


def test_malattia_breve_non_cambia_la_copertura_settimanale():
	xml = _valido([dict(BASE, assenze={D(2026, 11, 3): "malattia", D(2026, 11, 4): "malattia"}, indennita_malattia=10)])
	assert "<TipoCopertura>1</TipoCopertura>" not in xml and "<TipoCopertura>2</TipoCopertura>" not in xml


def test_maternita():
	assenze = {D(2026, 11, g): "maternita" for g in range(1, 31)}
	xml = _valido([dict(BASE, assenze=assenze, indennita_maternita=1200, imponibile=0, contributo=0)])
	assert "<Maternita><MatACredito><IndMat1Fascia>1200</IndMat1Fascia></MatACredito></Maternita>" in xml and "<CodiceEvento>MA1</CodiceEvento>" in xml


def test_tfr_solo_a_febbraio():
	assert "<TFR>8200</TFR>" in _valido([dict(BASE, tfr_31_12=8200)], mese="2026-02")
	assert "<TFR>" not in _valido([dict(BASE, tfr_31_12=8200)], mese="2026-03")


def test_id_settimana_dagli_esempi_dell_inps():
	# febbraio 2005: il 1° gennaio era sabato; il 1° febbraio cade nella settimana 6 e il 27-28 nella 10 (esempio 6-10 del documento tecnico)
	assert u.id_settimana(D(2005, 2, 1)) == 6 and u.id_settimana(D(2005, 2, 28)) == 10
	assert u.id_settimana(D(2026, 1, 1)) == 1


def test_importi_e_testi_nel_formato_dello_schema():
	assert u._virgola(141.29) == "141,29" and u._virgola(110.2) == "110,2" and u._virgola(0) == "0" and u._virgola(1200) == "1200" and u._virgola(100.0) == "100"
	assert u._euro_interi(1537.4) == "1537" and u._euro_interi(1537.5) == "1538"
	assert u._maiuscolo("Società à Responsabilità") == "SOCIETA A RESPONSABILITA"


def test_mese_non_valido():
	try:
		u.costruisci("2026-13", MITT, AZ, [BASE])
	except ValueError:
		return
	raise AssertionError("doveva fallire")
