"""Convert local official OSM API XML extracts to a small, attributed map database.
Usage: python3 scripts/import-alameda-osm.py --retrieved-on YYYY-MM-DD *.osm.gz
No network access. Raw extracts stay under ignored data/.
"""
import json, hashlib, gzip, argparse, datetime
import xml.etree.ElementTree as ET
from pathlib import Path
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--retrieved-on',required=True,type=datetime.date.fromisoformat)
parser.add_argument('files',nargs='+')
args=parser.parse_args()
nodes, ways, sources = {}, {}, []
for filename in args.files:
    raw=Path(filename).read_bytes(); raw=gzip.decompress(raw) if filename.endswith(".gz") else raw; root=ET.fromstring(raw)
    bounds=root.find('bounds').attrib
    sources.append({'url':'https://api.openstreetmap.org/api/0.6/map?bbox='+','.join(bounds[k] for k in ['minlon','minlat','maxlon','maxlat']), 'sha256':hashlib.sha256(raw).hexdigest()})
    for n in root.findall('node'): nodes[n.attrib['id']]=[float(n.attrib['lon']),float(n.attrib['lat'])]
    for w in root.findall('way'):
        tags={t.attrib['k']:t.attrib['v'] for t in w.findall('tag')}
        if tags.get('natural') in ['coastline','water'] or tags.get('highway') in ['primary','secondary','tertiary','residential','unclassified','living_street','pedestrian'] or tags.get('leisure')=='park':
            ways[w.attrib['id']]={'id':int(w.attrib['id']), 'nodes':[n.attrib['ref'] for n in w.findall('nd')], 'tags':tags}
for w in ways.values(): w['coordinates']=[nodes[n] for n in w['nodes']]
coasts={k:w for k,w in ways.items() if w['tags'].get('natural')=='coastline'}
rings=[]
while coasts:
    _,w=coasts.popitem(); ids=[w['id']]; chain=w['nodes'][:]
    while chain[0]!=chain[-1]:
        match=next(((k,v) for k,v in coasts.items() if chain[-1] in [v['nodes'][0],v['nodes'][-1]]),None)
        if not match: break
        k,v=match;del coasts[k];ids.append(v['id']);chain+=(v['nodes'] if v['nodes'][0]==chain[-1] else v['nodes'][::-1])[1:]
    if chain[0]==chain[-1]: rings.append(([nodes[n] for n in chain],ids))
def inside(ring,p):
    x,y=p;result=False
    for a,b in zip(ring,ring[1:]):
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]: result=not result
    return result
matches=[(ring,ids) for ring,ids in rings if inside(ring,[-122.275,37.77])]
if len(matches)!=1: raise ValueError('Expected one CLOSED Alameda coastline surrounding the island reference point; do not invent missing shoreline')
ring,ids=matches[0]
features=[{'type':'Feature','properties':{'kind':'shoreline','name':'Alameda Island','osmWayIds':sorted(ids)},'geometry':{'type':'Polygon','coordinates':[ring]}}]
for w in sorted(ways.values(),key=lambda w:w['id']):
    tags=w['tags'];coords=w['coordinates']
    if tags.get('natural')=='coastline' or not any(inside(ring,p) for p in coords): continue
    kind='street' if 'highway' in tags else 'water' if tags.get('natural')=='water' else 'park'
    closed=w['nodes'][0]==w['nodes'][-1]
    if kind!='street' and not closed: continue
    features.append({'type':'Feature','properties':{'kind':kind,'osmWayId':w['id'],'name':tags.get('name',''),'class':tags.get('highway','')},'geometry':{'type':'LineString' if kind=='street' else 'Polygon','coordinates':coords if kind=='street' else [coords]}})
collection={'type':'FeatureCollection','attribution':'© OpenStreetMap contributors','license':'https://opendatacommons.org/licenses/odbl/1-0/','retrievedOn':args.retrieved_on.isoformat(),'sources':sources,'description':'Alameda Island coastline and selected street, water and park ways. OSM coordinates retained; streets visually clipped to island. Not a routing dataset.','features':features}
out=Path('design/alameda-map/alameda-geography.geojson');out.write_text(json.dumps(collection,separators=(',',':'))+'\n')
print(json.dumps({'closedCoastlineWays':len(ids),'coastlineVertices':len(ring),'features':len(features),'bytes':out.stat().st_size}))
