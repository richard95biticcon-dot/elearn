"""Merge raw/*.jsonl into ph_food.sqlite, menu_items.csv and restaurants.csv."""
import sys, json, csv, sqlite3, pathlib, collections

root = pathlib.Path(sys.argv[1])
ALIAS = {
    'Bk': 'Burger King', 'Cpk': 'California Pizza Kitchen', 'DQ': 'Dairy Queen', 'Dq Blizzard': 'Dairy Queen',
    'Mcdo': "McDonald's", 'Mcdonalds': "McDonald's", 'Mcdonalds Breakfast': "McDonald's", 'Mccafe': "McDonald's",
    'Jollibee Breakfast': 'Jollibee', 'KFC Breakfast': 'KFC', 'Shakeys': "Shakey's", '5 Guys': 'Five Guys',
    'Angels Pizza': "Angel's Pizza", 'Papa Johns': "Papa John's", 'Chooks To Go': 'Chooks-to-Go',
    'Ambers': 'Amber', 'Albertos': "Alberto's", 'Marios': "Mario's", 'Joeys': "Joey's", 'Dencious': "Dencio's",
    'Peri Peri': 'Peri-Peri Charcoal Chicken', 'Macao Imperial': 'Macao Imperial Tea', 'Coffee Bean': 'The Coffee Bean & Tea Leaf',
    'Kenny Rogers': 'Kenny Rogers Roasters', 'S & R Pizza': 'S&R New York Style Pizza', 'Ikea': 'IKEA Restaurant',
    'Wildflower': 'Wildflour', 'Dunkin Donuts': "Dunkin'", 'Savory Chicken': 'Classic Savory',
}
FAST = {"Jollibee", "McDonald's", "KFC", "Burger King", "Chowking", "Mang Inasal", "Greenwich", "Wendy's", "Popeyes", "Subway",
        "Tokyo Tokyo", "Yoshinoya", "Minute Burger", "Chooks-to-Go", "Angel's Pizza", "Domino's Pizza", "Pizza Hut", "Shakey's",
        "Yellow Cab", "Papa John's", "S&R New York Style Pizza", "Sbarro", "Army Navy", "Bonchon", "Kenny Rogers Roasters",
        "Mos Burger", "Five Guys", "Shake Shack", "Zark's Burgers", "Burger Beast", "Bacolod Chicken Inasal", "Tapa King",
        "Dimsum Break", "Chicking", "Kyochon", "Pepper Lunch", "Wingers", "Chicken Shack", "The Sandwich Guy", "Halal Guys",
        "Eggslut", "IKEA Restaurant", "Peri-Peri Charcoal Chicken", "Frankie's", "Lydia's Lechon"}
CAFE = {"Starbucks", "The Coffee Bean & Tea Leaf", "Tim Hortons", "Dunkin'", "Krispy Kreme", "Goldilocks", "Mary Grace", "Banapple",
        "PAUL", "A La Creme", "Auntie Anne's", "Dairy Queen", "Jamba Juice", "Chatime", "Happy Lemon", "Koi", "Macao Imperial Tea",
        "Quickly", "Pops", "Corner Cafe", "High Tea"}
UPSCALE = {"Outback Steakhouse", "Wildflour", "Putien", "Boiling Crab", "Red Crab", "CYMA", "Din Tai Fung", "Ippudo", "Cibo"}

def tier(name):
    return ('fast_food' if name in FAST else 'cafe_bakery_dessert' if name in CAFE
            else 'upscale_casual' if name in UPSCALE else 'casual_dining')

rows, seen = [], set()
for f in sorted((root / 'raw').glob('*.jsonl')):
    for line in f.read_text(encoding='utf-8').splitlines():
        r = json.loads(line)
        r['restaurant'] = ALIAS.get(r['restaurant'], r['restaurant'])
        key = (r['restaurant'].lower(), r['category'].lower(), r['item'].lower(), r['price_php'], r['source'])
        if key in seen or not r['item']:
            continue
        seen.add(key)
        r['tier'] = tier(r['restaurant'])
        rows.append(r)
rows.sort(key=lambda r: (r['restaurant'].lower(), r['source'], r['category'], r['item']))
cols = ['restaurant', 'tier', 'category', 'item', 'price_php', 'price_text', 'notes', 'price_as_of', 'source', 'source_url']
with open(root / 'menu_items.csv', 'w', newline='', encoding='utf-8') as o:
    w = csv.writer(o); w.writerow(cols); w.writerows([r.get(c, '') if r.get(c) is not None else '' for c in cols] for r in rows)
stats = collections.OrderedDict()
for r in rows:
    s = stats.setdefault(r['restaurant'], {'tier': r['tier'], 'n': 0, 'priced': [], 'src': set()})
    s['n'] += 1; s['src'].add(r['source'])
    if r['price_php'] is not None: s['priced'].append(r['price_php'])
with open(root / 'restaurants.csv', 'w', newline='', encoding='utf-8') as o:
    w = csv.writer(o); w.writerow(['restaurant', 'tier', 'items', 'items_with_price', 'min_price_php', 'max_price_php', 'sources'])
    for k, s in stats.items():
        p = s['priced']; w.writerow([k, s['tier'], s['n'], len(p), min(p) if p else '', max(p) if p else '', '; '.join(sorted(s['src']))])
db = root / 'ph_food.sqlite'
db.unlink(missing_ok=True)
con = sqlite3.connect(db)
con.execute('CREATE TABLE menu_items (id INTEGER PRIMARY KEY, restaurant TEXT, tier TEXT, category TEXT, item TEXT, price_php REAL, price_text TEXT, notes TEXT, price_as_of TEXT, source TEXT, source_url TEXT)')
con.executemany('INSERT INTO menu_items (restaurant, tier, category, item, price_php, price_text, notes, price_as_of, source, source_url) VALUES (?,?,?,?,?,?,?,?,?,?)', [[r.get(c) for c in cols] for r in rows])
con.execute('CREATE INDEX idx_restaurant ON menu_items(restaurant)'); con.execute('CREATE INDEX idx_item ON menu_items(item)')
con.execute('CREATE VIEW restaurants AS SELECT restaurant, tier, COUNT(*) AS items, COUNT(price_php) AS items_with_price, MIN(price_php) AS min_price_php, MAX(price_php) AS max_price_php FROM menu_items GROUP BY restaurant')
con.commit(); con.close()
t = collections.Counter(s['tier'] for s in stats.values())
print(len(rows), 'items;', len(stats), 'restaurants;', sum(r['price_php'] is not None for r in rows), 'with price;', dict(t))
print(dict(collections.Counter(r['source'] for r in rows)))
