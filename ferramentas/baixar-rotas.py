# Gera js/navdb-rotas.js: fixos (pontos de notificação/waypoints) e aerovias do Brasil, para o FMS.
#
# Uso: python ferramentas/baixar-rotas.py
#
# Fonte: serviço WFS público do DECEA (GeoAISWEB), https://geoaisweb.decea.mil.br/geoserver/ICA/ows
#  - ICA:waypoint_aisweb      → fixos com coordenadas e a emenda AIRAC em vigor;
#  - ICA:vw_aerovia_alta_v2   → segmentos das aerovias superiores;
#  - ICA:vw_aerovia_baixa_v2  → segmentos das aerovias inferiores.
# Dados públicos e gratuitos do serviço de informação aeronáutica brasileiro. Uso DIDÁTICO: não usar para navegação real.
# Só a biblioteca padrão do Python.
import json, os, sys, urllib.request, urllib.parse, datetime

WFS = 'https://geoaisweb.decea.mil.br/geoserver/ICA/ows'
saida = os.path.join(os.path.dirname(__file__), '..', 'js', 'navdb-rotas.js')

def baixar(camada):
    q = urllib.parse.urlencode({'service': 'WFS', 'version': '1.0.0', 'request': 'GetFeature', 'typeName': camada,
                                'outputFormat': 'application/json'})
    req = urllib.request.Request(f'{WFS}?{q}', headers={'User-Agent': 'simulador-painel-didatico'})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.load(r)['features']

r5 = lambda v: round(float(v), 5)

# ---------- Fixos ----------
fixos, emenda = {}, None
for f in baixar('ICA:waypoint_aisweb'):
    p = f['properties']
    ident = (p.get('ident') or '').strip().upper()
    if not ident or p.get('latitude') is None: continue
    fixos[ident] = [r5(p['latitude']), r5(p['longitude'])]
    emenda = emenda or p.get('emenda')
print(f'{len(fixos)} fixos (emenda {emenda})', file=sys.stderr)

# ---------- Aerovias ----------
# Cada segmento: [de, latDe, lonDe, para, latPara, lonPara, sentido (1 = os dois, 0 = só de→para), FL mínimo, FL máximo].
# As coordenadas vêm da geometria do próprio segmento (o mesmo identificador de VOR/NDB pode existir em lugares diferentes).
aerovias = {}
for camada, nivel in (('ICA:vw_aerovia_alta_v2', 'S'), ('ICA:vw_aerovia_baixa_v2', 'I')):
    for f in baixar(camada):
        p, g = f['properties'], f['geometry']
        nome = (p.get('text_designator') or '').strip().upper()
        if not nome or not g or not g.get('coordinates'): continue
        c = g['coordinates']
        if g['type'] == 'MultiLineString': c = [pt for linha in c for pt in linha]
        (lo1, la1), (lo2, la2) = c[0][:2], c[-1][:2]
        fl = lambda v, u: int(v) if v is not None and u == 'FL' else (round(v / 100) if v is not None else None)
        seg = [p['from_fix_ident'], r5(la1), r5(lo1), p['to_fix_ident'], r5(la2), r5(lo2),
               0 if p.get('direction') == 'FORWARD' else 1,
               fl(p.get('lower_limit'), p.get('uom_lower_limit')), fl(p.get('upper_limit'), p.get('uom_upper_limit'))]
        a = aerovias.setdefault(nome, {'n': nivel, 'seq': []})
        a['seq'].append((p.get('sequence') or 0, seg))
for a in aerovias.values():
    a['segs'] = [s for _, s in sorted(a.pop('seq'), key=lambda x: x[0])]
print(f'{len(aerovias)} aerovias, {sum(len(a["segs"]) for a in aerovias.values())} segmentos', file=sys.stderr)

hoje = datetime.date.today().isoformat()
with open(saida, 'w', encoding='utf-8', newline='\n') as o:
    o.write('// GERADO por ferramentas/baixar-rotas.py em ' + hoje + ' — não editar à mão.\n')
    o.write('// Fixos e aerovias do Brasil: serviço WFS público do DECEA (GeoAISWEB), emenda AIRAC ' + str(emenda) + '.\n')
    o.write('// Uso didático: não usar para navegação real.\n')
    o.write('window.Painel = window.Painel || {};\n')
    o.write('Painel.NAVDB_ROTAS = ')
    json.dump({'emenda': emenda, 'gerado': hoje, 'fixos': fixos, 'aerovias': aerovias}, o, ensure_ascii=False, separators=(',', ':'))
    o.write(';\n')
print('gravado', os.path.abspath(saida), file=sys.stderr)
