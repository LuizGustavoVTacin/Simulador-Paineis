# Gera js/navdb-brasil.js: base de navegação do Brasil, relevo e declinação magnética, a partir de dados públicos.
#
# Uso (os arquivos de entrada não ficam no repositório; baixe-os antes):
#   python ferramentas/gerar-navdb.py <pasta com airports.csv, runways.csv, navaids.csv> <etopo.csv> <WMM.COF>
#
# Fontes (todas gratuitas e de domínio público):
#  - OurAirports, https://ourairports.com/data/ (airports.csv, runways.csv, navaids.csv).
#  - ETOPO1 (NOAA/NCEI), relevo de 1 minuto de arco, lido com passo de 0,1° pelo serviço ERDDAP
#    (ex.: https://gcoos5.geos.tamu.edu/erddap/griddap/etopo180.csv?altitude[(-34.5):6:(6.0)][(-74.5):6:(-28.0)]).
#  - WMM2025 (NOAA/NCEI e NGA), https://www.ncei.noaa.gov/products/world-magnetic-model (arquivo WMM.COF).
#
# Regra 1 do CLAUDE.md: SBSJ, SBGP, SDBK, qualquer aeródromo com "EMBRAER" no nome e as estações associadas a
# eles (ou a menos de 3 NM deles) ficam de fora.
import csv, sys, os, math, base64, json, datetime
sys.path.insert(0, os.path.dirname(__file__))
from wmm import ler_cof, declinacao

pasta, etopo, cof_arq = sys.argv[1:4]
saida = os.path.join(os.path.dirname(__file__), '..', 'js', 'navdb-brasil.js')
EXCLUIDOS = {'SBSJ', 'SBGP', 'SDBK'}
ANO = 2027.0  # época da declinação (o simulador é de 2026–2027)
cof = ler_cof(cof_arq)

def dist_nm(la1, lo1, la2, lo2):
    f1, f2 = math.radians(la1), math.radians(la2)
    a = math.sin((f2 - f1) / 2) ** 2 + math.cos(f1) * math.cos(f2) * math.sin(math.radians(lo2 - lo1) / 2) ** 2
    return 2 * 3440.065 * math.asin(min(1, math.sqrt(a)))

def destino(lat, lon, rumo, d):
    f1, l1, t, dr = math.radians(lat), math.radians(lon), math.radians(rumo), d / 3440.065
    f2 = math.asin(math.sin(f1) * math.cos(dr) + math.cos(f1) * math.sin(dr) * math.cos(t))
    l2 = l1 + math.atan2(math.sin(t) * math.sin(dr) * math.cos(f1), math.cos(dr) - math.sin(f1) * math.sin(f2))
    return math.degrees(f2), math.degrees(l2)

ler = lambda n: list(csv.DictReader(open(os.path.join(pasta, n), encoding='utf-8')))
num = lambda v, d=None: float(v) if v not in ('', None) else d
r5 = lambda v: round(v, 5)

# ---------- Aeroportos ----------
aps = {r['ident']: r for r in ler('airports.csv') if r['iso_country'] == 'BR'}
pistas = {}
for r in ler('runways.csv'):
    if r['airport_ident'] in aps and r['closed'] != '1': pistas.setdefault(r['airport_ident'], []).append(r)
def pavimentada(r):
    return (r['surface'] or '').upper()[:3] in ('ASP', 'CON', 'PEM', 'BIT', 'ASF') and int(num(r['length_ft'], 0)) >= 4900
excl = {a for a, r in aps.items() if a in EXCLUIDOS or 'EMBRAER' in r['name'].upper()}
sel = [a for a, r in aps.items() if a not in excl and (r['type'] in ('large_airport', 'medium_airport') or
       (r['type'] == 'small_airport' and (r['scheduled_service'] == 'yes' or any(pavimentada(p) for p in pistas.get(a, [])))))]

def pistas_de(a, r):
    out, lat, lon, elev = {}, float(r['latitude_deg']), float(r['longitude_deg']), num(r['elevation_ft'], 0)
    for p in pistas.get(a, []):
        le, he = p['le_ident'].strip(), p['he_ident'].strip()
        if not le or not he or le.startswith('H'): continue
        if p['le_latitude_deg'] and p['he_latitude_deg']:
            out[le] = [r5(float(p['le_latitude_deg'])), r5(float(p['le_longitude_deg'])), round(num(p['le_elevation_ft'], elev))]
            out[he] = [r5(float(p['he_latitude_deg'])), r5(float(p['he_longitude_deg'])), round(num(p['he_elevation_ft'], elev))]
            continue
        # Sem as cabeceiras: pista aproximada, centrada no ponto de referência, no rumo do número (magnético) ou
        # no rumo verdadeiro publicado. Marcada com "~" no nome da cabeceira oposta para o mapa saber.
        comp = num(p['length_ft'])
        if not comp: continue
        rumo = num(p['le_heading_degT'])
        if rumo is None:
            try: rumo = int(''.join(ch for ch in le if ch.isdigit())) * 10 + declinacao(cof, lat, lon, 0, ANO)
            except ValueError: continue
        meia = comp / 2 / 6076.1
        a1, o1 = destino(lat, lon, rumo + 180, meia); a2, o2 = destino(lat, lon, rumo, meia)
        out[le] = [r5(a1), r5(o1), round(elev)]; out[he] = [r5(a2), r5(o2), round(elev)]
    return out

aeroportos = []
for a in sorted(sel):
    r = aps[a]
    cod = (r['icao_code'] or r['gps_code'] or a).strip()
    if not (len(cod) == 4 and cod.isalpha()): continue  # sem indicador de localidade ICAO: fica de fora
    nome = (r['municipality'] or r['name']).strip()
    aeroportos.append([cod, nome, r5(float(r['latitude_deg'])), r5(float(r['longitude_deg'])), round(num(r['elevation_ft'], 0)), pistas_de(a, r)])

# ---------- Radiofaróis ----------
nav = [r for r in ler('navaids.csv') if r['iso_country'] == 'BR']
def excluida(r):
    if r['associated_airport'] in excl: return True
    return any(dist_nm(float(r['latitude_deg']), float(r['longitude_deg']), float(aps[e]['latitude_deg']), float(aps[e]['longitude_deg'])) < 3 for e in excl)
vor, ndb = [], []
for r in nav:
    if excluida(r): continue
    lat, lon = float(r['latitude_deg']), float(r['longitude_deg'])
    if r['type'] in ('VOR', 'VOR-DME', 'VORTAC'):
        decl = num(r['slaved_variation_deg'])
        if decl is None: decl = num(r['magnetic_variation_deg'])
        if decl is None: decl = declinacao(cof, lat, lon, 0, ANO)
        cls = 'H' if r['power'] == 'HIGH' else 'T'
        vor.append([r['ident'], r['name'].title(), round(float(r['frequency_khz']) / 1000, 2), r5(lat), r5(lon),
                    round(num(r['elevation_ft'], 0)), cls, round(decl, 3), r['type'] != 'VOR'])
    elif r['type'] == 'NDB':
        cls = {'HIGH': 'H', 'MEDIUM': 'M', 'LOW': 'L'}.get(r['power'], 'M')
        ndb.append([r['ident'], r['name'].title(), int(float(r['frequency_khz'])), r5(lat), r5(lon), cls])

# ---------- Relevo: grade de 0,1° (ETOPO1). Um byte por ponto: 0 = mar; v ≥ 1 → (v − 1) × 25 m ----------
pts = {}
for l in open(etopo, encoding='utf-8').read().splitlines()[2:]:
    la, lo, h = l.split(',')
    pts[(round(float(la) * 10), round(float(lo) * 10))] = float(h)
las = sorted({k[0] for k in pts}); los = sorted({k[1] for k in pts})
byts = bytearray()
for i in las:
    for j in los:
        h = pts[(i, j)]
        byts.append(0 if h <= 0 else min(255, 1 + round(h / 25)))
relevo = {'la0': las[0] / 10, 'lo0': los[0] / 10, 'passo': 0.1, 'nla': len(las), 'nlo': len(los),
          'b64': base64.b64encode(bytes(byts)).decode()}

# ---------- Declinação magnética: grade de 1° (WMM2025, ao nível do mar) ----------
dla, dlo = list(range(-35, 8)), list(range(-75, -26))
decl = {'la0': dla[0], 'lo0': dlo[0], 'passo': 1, 'nla': len(dla), 'nlo': len(dlo), 'ano': ANO,
        'v': [round(declinacao(cof, la, lo, 0, ANO), 2) for la in dla for lo in dlo]}

dados = {'gerado': datetime.date.today().isoformat(), 'aeroportos': aeroportos, 'vor': vor, 'ndb': ndb, 'relevo': relevo, 'decl': decl}
cab = '''// GERADO por ferramentas/gerar-navdb.py: não editar à mão. Base de navegação do Brasil (simplificada e didática).
// NÃO USAR PARA NAVEGAÇÃO REAL. Fontes públicas e gratuitas: OurAirports (domínio público; aeroportos, pistas, VOR,
// DME e NDB, não conferidos no AISWEB), ETOPO1 (NOAA, relevo em grade de 0,1°) e WMM2025 (NOAA/NGA, declinação).
// Regra 1 do CLAUDE.md: SBSJ, SBGP, SDBK e as estações ligadas a eles ficaram de fora.
'''
with open(saida, 'w', encoding='utf-8') as f:
    f.write(cab + 'Painel.navdbBrasil = ' + json.dumps(dados, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(f'{len(aeroportos)} aeroportos, {len(vor)} VOR, {len(ndb)} NDB, relevo {len(las)}×{len(los)}, '
      f'declinação {len(dla)}×{len(dlo)}; {os.path.getsize(saida) // 1024} KB; excluídos: {sorted(excl)}')
